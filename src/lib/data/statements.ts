import "server-only";
import { buildStatement, type StatementLine } from "@/lib/finance/statements";
import { toPeriod } from "@/lib/finance/periods";
import { VARIANCE_THRESHOLDS } from "@/lib/statements/variance";
import type { AssetClass } from "@/types/domain";
import { loadCategories, loadCategoryActuals, loadCategoryBudget, loadProperties } from "./core";
import { getDb, must } from "./db";

export { VARIANCE_THRESHOLDS };

export interface StatementSummary {
  id: string;
  propertyId: string;
  propertyName: string;
  assetClass: AssetClass;
  statementType: string;
  periodStart: string;
  periodEnd: string;
  basis: "actual" | "budget";
  source: string;
  status: string;
  analysisStatus: string;
  fileName: string | null;
  uploadedBy: string | null;
  createdAt: string;
  postingTarget: string | null;
}

export const UPLOAD_STATUSES = ["pending", "processing", "processed", "failed", "approved", "discarded"] as const;

function first(params: Record<string, string | string[] | undefined>, key: string): string | undefined {
  const v = params[key];
  return Array.isArray(v) ? v[0] : v;
}

export async function getStatementCenter(params: Record<string, string | string[] | undefined>) {
  const { supabase, orgId, session } = await getDb();
  const perms = session.active.permissions;
  // Row Level Security returns no rows without this permission; say so rather than "none recorded".
  const canRead = perms.includes("statements.read");
  const canUpload = perms.includes("statements.write") && perms.includes("documents.write");
  const properties = await loadProperties();
  const filters = {
    property: first(params, "property") ?? "",
    status: first(params, "status") ?? "",
    month: first(params, "month") ?? "",
  };
  if (!canRead) {
    return { canRead, canUpload, properties, filters, uploads: [] as StatementSummary[], generated: [] as StatementSummary[], detail: null };
  }
  const prop = new Map(properties.map((p) => [p.id, p]));

  let q = supabase
    .from("operating_statements")
    .select("id, property_id, statement_type, period_start, period_end, basis, source, status, analysis_status, posting_target, uploaded_by, created_at, documents(file_name)")
    .eq("organization_id", orgId);
  if (filters.property && prop.has(filters.property)) q = q.eq("property_id", filters.property);
  const monthPeriod = toPeriod(filters.month);
  if (monthPeriod) q = q.lte("period_start", monthPeriod).gte("period_end", monthPeriod);
  const data = must("operating statements", await q.order("created_at", { ascending: false }).limit(300));
  const rows = data as Array<Record<string, unknown>>;

  const uploaderIds = [...new Set(rows.map((r) => r.uploaded_by).filter(Boolean) as string[])];
  const { data: profiles } = uploaderIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", uploaderIds)
    : { data: [] as Array<{ id: string; full_name: string | null }> };
  const names = new Map((profiles ?? []).map((p) => [String(p.id), String(p.full_name ?? "Unknown user")]));

  const all: StatementSummary[] = rows.map((s) => ({
    id: String(s.id), propertyId: String(s.property_id), propertyName: prop.get(String(s.property_id))?.name ?? "",
    assetClass: prop.get(String(s.property_id))?.assetClass ?? "multifamily", statementType: String(s.statement_type),
    periodStart: String(s.period_start), periodEnd: String(s.period_end), basis: (s.basis as "actual" | "budget") ?? "actual",
    source: String(s.source), status: String(s.status), analysisStatus: String(s.analysis_status),
    fileName: (s.documents as { file_name: string } | null)?.file_name ?? null,
    uploadedBy: s.uploaded_by ? names.get(String(s.uploaded_by)) ?? null : null,
    createdAt: String(s.created_at), postingTarget: (s.posting_target as string | null) ?? null,
  }));
  const uploads = all.filter((s) => s.source === "uploaded" && (!filters.status || s.status === filters.status));
  const generated = all.filter((s) => s.source === "generated").sort((a, b) => (a.periodEnd < b.periodEnd ? 1 : -1));

  // Statements generated from recorded actuals: actual vs approved budget.
  const requested = first(params, "statement");
  const selected = generated.find((s) => s.id === requested) ?? null;
  let detail: null | { statement: StatementSummary; lines: StatementLine[]; hasBudget: boolean; flagged: StatementLine[] } = null;
  if (selected) {
    const from = toPeriod(selected.periodStart)!;
    const to = toPeriod(selected.periodEnd)!;
    const [categories, actual, budget] = await Promise.all([
      loadCategories(),
      loadCategoryActuals(from, to, selected.propertyId),
      loadCategoryBudget(from, to, selected.propertyId),
    ]);
    const lines = buildStatement({
      categories,
      actual: actual.map((a) => ({ category: a.category, amount: a.amount })),
      budget: budget.length ? budget.map((b) => ({ category: b.category, amount: b.amount })) : null,
      prior: null,
    });
    const flagged = lines.filter((l) =>
      l.kind === "line" && l.variance && l.variance.favourable === false && l.variance.pct !== null &&
      Math.abs(l.variance.pct) >= VARIANCE_THRESHOLDS.pct && Math.abs(l.variance.amount) >= VARIANCE_THRESHOLDS.amount);
    detail = { statement: selected, lines, hasBudget: budget.length > 0, flagged };
  }
  return { canRead, canUpload, properties, filters, uploads, generated, detail };
}
