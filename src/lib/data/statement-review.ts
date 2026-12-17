import "server-only";
import type { PermissionCode } from "@/lib/auth/permissions";
import { buildFacts, type CommentaryFacts, type CommentaryVerification } from "@/lib/statements/commentary-facts";
import type { AccountInfo, CategoryInfo, PeriodAmount } from "@/lib/statements/normalize";
import { ExtractionMetaSchema, type Commentary, type ExtractionMeta, type RowType, type StatementSection } from "@/lib/statements/schema";
import { validateStatement, monthsInPeriod, type ReviewLine, type ValidationResult } from "@/lib/statements/validation";
import {
  buildVariance, comparisonOptions, comparisonWindow, missingMonths, previousWindows, statementCategoryAmounts,
  VARIANCE_THRESHOLDS, windowLabel, type ComparisonKind, type ComparisonWindow, type HistoryPoint, type VarianceResult,
} from "@/lib/statements/variance";
import { fromCents, toCents } from "@/lib/finance/money";
import { addMonths, toPeriod } from "@/lib/finance/periods";
import type { AssetClass } from "@/types/domain";
import { loadCategories, loadCategoryActuals, loadCategoryBudget, loadGlAccounts, loadProperties } from "./core";
import { getDb, must, num, numOrNull } from "./db";

export interface StatementHeader {
  id: string;
  propertyId: string;
  propertyName: string;
  propertyCode: string;
  propertyAssetClass: AssetClass;
  assetClass: string | null;
  statementType: string;
  periodStart: string;
  periodEnd: string;
  basis: "actual" | "budget";
  source: string;
  status: string;
  analysisStatus: string;
  document: { id: string; fileName: string; mimeType: string; sizeBytes: number; checksum: string | null } | null;
  uploadedBy: string | null;
  createdAt: string;
  extractionModel: string | null;
  extractionStartedAt: string | null;
  extractedAt: string | null;
  extractionError: string | null;
  meta: ExtractionMeta | null;
  analysisModel: string | null;
  analysisError: string | null;
  analyzedAt: string | null;
  analysisReviewedBy: string | null;
  analysisReviewedAt: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  postingTarget: string | null;
  postedBudgetId: string | null;
  replacedRecordCount: number;
}

export interface LineRow extends ReviewLine {
  sourceLabel: string | null;
  sourceAccountCode: string | null;
  sourceLocation: string | null;
  budgetAmount: number | null;
  priorAmount: number | null;
  suggestedCategory: string | null;
  suggestedGlAccountId: string | null;
  mappingConfidence: number | null;
  mappingSource: string | null;
  mappingReason: string | null;
  amountEdited: boolean;
  reviewedBy: string | null;
  reviewedAt: string | null;
}

export interface ConflictRow {
  glAccountId: string;
  accountLabel: string;
  period: string;
  existingAmount: number;
  existingCount: number;
  sources: string[];
  /** The statement's amount for this account-month; null when the account is not on the statement. */
  newAmount: number | null;
}

export interface StoredAnalysis {
  version: 1;
  generatedAt: string;
  model: string;
  comparison: ComparisonWindow | null;
  facts: CommentaryFacts;
  commentary: Commentary;
  verification: CommentaryVerification;
  usage: { input_tokens: number; output_tokens: number } | null;
}

export interface ComparisonState {
  options: Array<{ kind: ComparisonKind; label: string }>;
  selected: ComparisonKind;
  window: ComparisonWindow | null;
  unavailable: string | null;
  customFrom: string | null;
}

export interface StatementReview {
  header: StatementHeader;
  lines: LineRow[];
  categories: CategoryInfo[];
  accounts: AccountInfo[];
  validation: ValidationResult;
  conflicts: ConflictRow[] | null;
  conflictsHidden: boolean;
  comparison: ComparisonState;
  variance: VarianceResult;
  omitted: { count: number; total: number };
  history: HistoryPoint[];
  facts: CommentaryFacts;
  analysis: StoredAnalysis | null;
  analysisStale: boolean;
  can: Record<"write" | "analyze" | "financialsWrite" | "budgetsWrite" | "documentsRead" | "documentsWrite" | "financialsRead", boolean>;
}

const STATEMENT_COLUMNS =
  "id, property_id, statement_type, period_start, period_end, basis, asset_class, source, status, analysis_status, analysis_summary, analyzed_at, analysis_model, analysis_error, analysis_reviewed_by, analysis_reviewed_at, extraction_model, extraction_started_at, extracted_at, extraction_error, extraction_meta, approved_by, approved_at, posting_target, posted_budget_id, replaced_record_count, uploaded_by, created_at, document_id, documents(id, file_name, mime_type, size_bytes, checksum_sha256)";

const LINE_COLUMNS =
  "id, line_order, line_label, source_label, source_account_code, source_amount, source_location, section, row_type, actual_amount, budget_amount, prior_period_amount, period_amounts, suggested_category, suggested_gl_account_id, gl_account_id, category, mapping_confidence, mapping_source, mapping_status, mapping_reason, amount_edited, notes, reviewed_by, reviewed_at";

function parseMeta(v: unknown): ExtractionMeta | null {
  if (!v) return null;
  const r = ExtractionMetaSchema.safeParse(v);
  return r.success ? r.data : null;
}

function parsePeriodAmounts(v: unknown): PeriodAmount[] | null {
  if (!Array.isArray(v)) return null;
  return v.map((e: { period?: unknown; amount?: unknown }) => ({ period: String(e.period), amount: num(e.amount) }));
}

export function mapLine(r: Record<string, unknown>, names: Map<string, string>): LineRow {
  return {
    id: String(r.id),
    lineOrder: num(r.line_order),
    label: String(r.line_label),
    sourceLabel: (r.source_label as string | null) ?? null,
    sourceAccountCode: (r.source_account_code as string | null) ?? null,
    sourceAmount: numOrNull(r.source_amount),
    sourceLocation: (r.source_location as string | null) ?? null,
    section: r.section as StatementSection,
    rowType: r.row_type as RowType,
    actualAmount: numOrNull(r.actual_amount),
    budgetAmount: numOrNull(r.budget_amount),
    priorAmount: numOrNull(r.prior_period_amount),
    periodAmounts: parsePeriodAmounts(r.period_amounts),
    suggestedCategory: (r.suggested_category as string | null) ?? null,
    suggestedGlAccountId: (r.suggested_gl_account_id as string | null) ?? null,
    glAccountId: (r.gl_account_id as string | null) ?? null,
    category: (r.category as string | null) ?? null,
    mappingConfidence: numOrNull(r.mapping_confidence),
    mappingSource: (r.mapping_source as string | null) ?? null,
    mappingStatus: r.mapping_status as LineRow["mappingStatus"],
    mappingReason: (r.mapping_reason as string | null) ?? null,
    amountEdited: Boolean(r.amount_edited),
    notes: (r.notes as string | null) ?? null,
    reviewedBy: r.reviewed_by ? names.get(String(r.reviewed_by)) ?? "Unknown user" : null,
    reviewedAt: (r.reviewed_at as string | null) ?? null,
  };
}

async function profileNames(ids: Array<string | null | undefined>): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((x): x is string => !!x))];
  if (!unique.length) return new Map();
  const { supabase } = await getDb();
  const { data } = await supabase.from("profiles").select("id, full_name, email").in("id", unique);
  return new Map((data ?? []).map((p: Record<string, unknown>) => [String(p.id), String(p.full_name ?? p.email ?? "Unknown user")]));
}

/** Loads the statement, its lines and the reference data used by validation. */
export async function loadStatementBase(id: string) {
  const { supabase, orgId } = await getDb();
  const res = await supabase.from("operating_statements").select(STATEMENT_COLUMNS).eq("organization_id", orgId).eq("id", id).maybeSingle();
  if (res.error) throw new Error(`Could not load the statement: ${res.error.message}`);
  if (!res.data) return null;
  const s = res.data as Record<string, unknown>;
  const [properties, categoriesRaw, glAccounts, linesRaw, overlappingRaw] = await Promise.all([
    loadProperties(),
    loadCategories(),
    loadGlAccounts().catch(() => []), // roles without financials.read see no accounts
    supabase.from("operating_statement_lines").select(LINE_COLUMNS).eq("statement_id", id).order("line_order").limit(2000),
    supabase.from("operating_statements")
      .select("id, status, documents(file_name)")
      .eq("organization_id", orgId).eq("property_id", String(s.property_id)).eq("source", "uploaded")
      .eq("statement_type", String(s.statement_type)).eq("period_start", String(s.period_start)).eq("period_end", String(s.period_end))
      .eq("basis", String(s.basis)).neq("id", id).neq("status", "discarded"),
  ]);
  const property = properties.find((p) => p.id === String(s.property_id));
  if (!property) return null;
  const lineRows = must("statement lines", linesRaw) as Array<Record<string, unknown>>;
  const names = await profileNames([
    s.uploaded_by as string, s.approved_by as string, s.analysis_reviewed_by as string,
    ...lineRows.map((l) => l.reviewed_by as string),
  ]);
  const doc = s.documents as Record<string, unknown> | null;
  const header: StatementHeader = {
    id: String(s.id),
    propertyId: property.id,
    propertyName: property.name,
    propertyCode: property.code,
    propertyAssetClass: property.assetClass,
    assetClass: (s.asset_class as string | null) ?? null,
    statementType: String(s.statement_type),
    periodStart: String(s.period_start),
    periodEnd: String(s.period_end),
    basis: (s.basis as "actual" | "budget") ?? "actual",
    source: String(s.source),
    status: String(s.status),
    analysisStatus: String(s.analysis_status),
    document: doc ? {
      id: String(doc.id), fileName: String(doc.file_name), mimeType: String(doc.mime_type),
      sizeBytes: num(doc.size_bytes), checksum: (doc.checksum_sha256 as string | null) ?? null,
    } : null,
    uploadedBy: s.uploaded_by ? names.get(String(s.uploaded_by)) ?? "Unknown user" : null,
    createdAt: String(s.created_at),
    extractionModel: (s.extraction_model as string | null) ?? null,
    extractionStartedAt: (s.extraction_started_at as string | null) ?? null,
    extractedAt: (s.extracted_at as string | null) ?? null,
    extractionError: (s.extraction_error as string | null) ?? null,
    meta: parseMeta(s.extraction_meta),
    analysisModel: (s.analysis_model as string | null) ?? null,
    analysisError: (s.analysis_error as string | null) ?? null,
    analyzedAt: (s.analyzed_at as string | null) ?? null,
    analysisReviewedBy: s.analysis_reviewed_by ? names.get(String(s.analysis_reviewed_by)) ?? "Unknown user" : null,
    analysisReviewedAt: (s.analysis_reviewed_at as string | null) ?? null,
    approvedBy: s.approved_by ? names.get(String(s.approved_by)) ?? "Unknown user" : null,
    approvedAt: (s.approved_at as string | null) ?? null,
    postingTarget: (s.posting_target as string | null) ?? null,
    postedBudgetId: (s.posted_budget_id as string | null) ?? null,
    replacedRecordCount: num(s.replaced_record_count),
  };
  const categories: CategoryInfo[] = categoriesRaw.map((c) => ({ code: c.code, name: c.name, section: c.section, isContra: c.isContra }));
  const accounts: AccountInfo[] = glAccounts.map((a) => ({
    id: a.id, accountNumber: a.accountNumber, name: a.name, category: a.category, assetClass: a.assetClass, isActive: a.isActive,
  }));
  const lines = lineRows.map((l) => mapLine(l, names));
  const overlapping = ((overlappingRaw.data ?? []) as Array<Record<string, unknown>>).map((o) => ({
    id: String(o.id), status: String(o.status), fileName: (o.documents as { file_name: string } | null)?.file_name ?? null,
  }));
  const validation = validateStatement({
    statement: {
      statementType: header.statementType, periodStart: header.periodStart, periodEnd: header.periodEnd, basis: header.basis,
      assetClass: header.assetClass, propertyAssetClass: header.propertyAssetClass, propertyName: header.propertyName, propertyCode: header.propertyCode,
    },
    meta: header.meta,
    lines,
    categories,
    overlapping,
  });
  return { header, lines, categories, categoriesRaw, accounts, validation, analysisSummary: s.analysis_summary };
}

function parseAnalysis(v: unknown): StoredAnalysis | null {
  if (!v || typeof v !== "object") return null;
  const a = v as Partial<StoredAnalysis>;
  return a.version === 1 && a.commentary && a.facts && a.verification ? (a as StoredAnalysis) : null;
}

/** Comparison figures by category, or the reason they cannot be used. */
export async function loadComparison(
  header: Pick<StatementHeader, "propertyId" | "periodStart" | "periodEnd">,
  kind: ComparisonKind,
  customFrom: string | null,
  has: (p: PermissionCode) => boolean,
): Promise<{ window: ComparisonWindow | null; amounts: Array<{ category: string; amount: number }> | null; unavailable: string | null }> {
  const window = comparisonWindow(kind, header.periodStart, header.periodEnd, customFrom);
  if (!window) return { window: null, amounts: null, unavailable: "Choose the first month of the comparison period." };
  const isBudget = kind === "budget";
  if (isBudget ? !has("budgets.read") : !has("financials.read")) {
    return { window, amounts: null, unavailable: `Your role cannot view ${isBudget ? "budgets" : "recorded actuals"}, so this comparison is not available.` };
  }
  const rows = isBudget
    ? await loadCategoryBudget(window.from, window.to, header.propertyId)
    : await loadCategoryActuals(window.from, window.to, header.propertyId);
  const missing = missingMonths(window.from, window.to, rows.map((r) => r.period));
  if (missing.length) {
    const what = isBudget ? "an approved budget" : "recorded actuals";
    return {
      window, amounts: null,
      unavailable: missing.length === monthsInPeriod(window.from, window.to)
        ? `${isBudget ? "No approved budget covers" : "No recorded actuals exist for"} ${window.label.replace("Approved budget, ", "")}.`
        : `${windowLabel(missing[0]!, missing[missing.length - 1]!)}: ${missing.length} month(s) without ${what}, so the comparison would be incomplete.`,
    };
  }
  const cents = new Map<string, number>();
  for (const r of rows) cents.set(r.category, (cents.get(r.category) ?? 0) + toCents(r.amount));
  return { window, amounts: [...cents].map(([category, c]) => ({ category, amount: fromCents(c) })), unavailable: null };
}

async function loadHistory(header: StatementHeader, current: { revenue: number; opex: number; noi: number }, canRead: boolean): Promise<HistoryPoint[]> {
  const months = monthsInPeriod(header.periodStart, header.periodEnd);
  const count = months === 1 ? 6 : months === 3 ? 4 : 3;
  const windows = previousWindows(header.periodStart, header.periodEnd, count);
  const points: HistoryPoint[] = [];
  if (canRead && windows.length) {
    const { supabase, orgId } = await getDb();
    const { data } = await supabase.from("v_property_monthly_financials")
      .select("period, total_revenue, operating_expenses, noi")
      .eq("organization_id", orgId).eq("property_id", header.propertyId)
      .gte("period", windows[0]!.from).lte("period", windows[windows.length - 1]!.to).order("period");
    const rows = (data ?? []) as Array<Record<string, unknown>>;
    for (const w of windows) {
      const inWindow = rows.filter((r) => String(r.period) >= w.from && String(r.period) <= w.to);
      const complete = missingMonths(w.from, w.to, inWindow.map((r) => String(r.period))).length === 0;
      const sum = (k: string) => fromCents(inWindow.reduce((s, r) => s + toCents(num(r[k])), 0));
      points.push({ label: w.label, from: w.from, to: w.to, revenue: complete ? sum("total_revenue") : null, opex: complete ? sum("operating_expenses") : null, noi: complete ? sum("noi") : null, isCurrent: false });
    }
  }
  const from = toPeriod(header.periodStart)!;
  points.push({
    label: "This statement", from, to: addMonths(from, months - 1),
    revenue: current.revenue, opex: current.opex, noi: current.noi, isCurrent: true,
  });
  return points;
}

export async function loadStatementReview(id: string, params: Record<string, string | string[] | undefined>): Promise<StatementReview | null> {
  const { supabase, session } = await getDb();
  const perms = new Set(session.active.permissions);
  const has = (p: PermissionCode) => perms.has(p);
  if (!has("statements.read")) return null;
  const base = await loadStatementBase(id);
  if (!base) return null;
  const { header, lines, categories, categoriesRaw, accounts, validation } = base;

  // Conflicts with existing ledger records (needs financials.read to see them).
  let conflicts: ConflictRow[] | null = null;
  const conflictsHidden = !has("financials.read");
  if (header.status === "processed" && header.basis === "actual" && !conflictsHidden) {
    const { data, error } = await supabase.rpc("statement_conflicts", { p_statement: id });
    if (!error) {
      const acct = new Map(accounts.map((a) => [a.id, `${a.accountNumber} ${a.name}`]));
      conflicts = ((data ?? []) as Array<Record<string, unknown>>).map((c) => ({
        glAccountId: String(c.gl_account_id), accountLabel: acct.get(String(c.gl_account_id)) ?? "Unknown account",
        period: String(c.period), existingAmount: num(c.existing_amount), existingCount: num(c.existing_count),
        sources: (c.sources as string[]) ?? [], newAmount: numOrNull(c.new_amount),
      }));
    }
  }

  // Comparison
  const first = (k: string) => (Array.isArray(params[k]) ? params[k]![0] : params[k]) as string | undefined;
  const options = comparisonOptions(header.periodStart, header.periodEnd);
  const requested = first("compare") as ComparisonKind | undefined;
  const selected: ComparisonKind = options.some((o) => o.kind === requested) ? requested! : "prior_period";
  const customFrom = first("from") ? toPeriod(first("from")!) : null;
  const cmp = await loadComparison(header, selected, customFrom, has);

  const { amounts: current, omitted } = statementCategoryAmounts(lines);
  const variance = buildVariance({ categories: categoriesRaw, current, comparison: cmp.amounts });
  const totals = { revenue: variance.summary[0]!.current, opex: variance.summary[1]!.current, noi: variance.summary[2]!.current };
  const history = await loadHistory(header, totals, has("financials.read"));

  const facts = buildFacts({
    assetClass: header.propertyAssetClass,
    statement: {
      type: header.statementType, basis: header.basis,
      period: windowLabel(toPeriod(header.periodStart)!, toPeriod(header.periodEnd)!), start: header.periodStart, end: header.periodEnd,
    },
    comparison: cmp.amounts ? cmp.window : null,
    comparisonUnavailable: cmp.unavailable,
    variance,
    categorySections: new Map(categories.map((c) => [c.code, c.section])),
    lines,
    validationNotes: validation.issues.filter((i) => i.severity !== "info").map((i) => i.message),
    omitted,
    thresholds: VARIANCE_THRESHOLDS,
  });

  const analysis = parseAnalysis(base.analysisSummary);
  const sameFacts = (a: CommentaryFacts, b: CommentaryFacts) => JSON.stringify(a.facts) === JSON.stringify(b.facts) && JSON.stringify(a.comparison) === JSON.stringify(b.comparison);
  let analysisStale = false;
  if (analysis) {
    // Recompute the facts for the comparison the commentary used; if the
    // figures have changed since (mapping edits, re-extraction), say so.
    if (analysis.comparison && (analysis.comparison.kind !== selected || analysis.comparison.from !== cmp.window?.from)) {
      const other = await loadComparison(header, analysis.comparison.kind, analysis.comparison.from, has);
      const v2 = buildVariance({ categories: categoriesRaw, current, comparison: other.amounts });
      const f2 = buildFacts({ ...factsInput(), comparison: other.amounts ? other.window : null, comparisonUnavailable: other.unavailable, variance: v2 });
      analysisStale = !sameFacts(f2, analysis.facts);
    } else {
      analysisStale = !sameFacts(facts, analysis.facts);
    }
  }
  function factsInput() {
    return {
      assetClass: header.propertyAssetClass,
      statement: facts.statement,
      categorySections: new Map(categories.map((c) => [c.code, c.section])),
      lines,
      validationNotes: facts.validation_notes,
      omitted,
      thresholds: VARIANCE_THRESHOLDS,
    };
  }

  return {
    header, lines, categories, accounts, validation, conflicts, conflictsHidden,
    comparison: { options, selected, window: cmp.window, unavailable: cmp.unavailable, customFrom },
    variance, omitted, history, facts, analysis, analysisStale,
    can: {
      write: has("statements.write"), analyze: has("statements.analyze"), financialsWrite: has("financials.write"),
      budgetsWrite: has("budgets.write"), documentsRead: has("documents.read"), documentsWrite: has("documents.write"),
      financialsRead: has("financials.read"),
    },
  };
}
