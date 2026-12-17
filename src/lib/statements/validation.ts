/**
 * Validation of an extracted statement before approval. Pure and
 * deterministic (no AI): the same lines always give the same result.
 *
 *   error    blocks approval until fixed
 *   warning  shown prominently; approval requires the user to acknowledge it
 *   info     context only
 */
import { fromCents, toCents } from "../finance/money.ts";
import { normalizeLabel, scaleAmount, type CategoryInfo, type PeriodAmount } from "./normalize.ts";
import type { ExtractionMeta, RowType, StatementSection } from "./schema.ts";

export type Severity = "error" | "warning" | "info";

export interface ValidationIssue {
  severity: Severity;
  code: string;
  message: string;
  lineIds?: string[];
}

export interface ReviewLine {
  id: string;
  lineOrder: number;
  label: string;
  section: StatementSection;
  rowType: RowType;
  sourceAmount: number | null;
  actualAmount: number | null;
  periodAmounts: PeriodAmount[] | null;
  category: string | null;
  glAccountId: string | null;
  mappingStatus: "suggested" | "needs_review" | "approved" | "excluded";
  notes: string | null;
}

export interface ReconciliationRow {
  key: "revenue" | "operating_expenses" | "noi";
  label: string;
  computed: number;
  reported: number | null;
  difference: number | null;
  tolerance: number;
  matches: boolean | null;
}

export interface ValidationResult {
  issues: ValidationIssue[];
  reconciliation: ReconciliationRow[];
  totals: { revenue: number; operatingExpenses: number; noi: number; belowNoi: number; excludedLines: number; unmappedLines: number };
  counts: { errors: number; warnings: number; infos: number };
  canApprove: boolean;
  checkedAt: string;
}

export interface ValidationInput {
  statement: {
    statementType: string;
    periodStart: string;
    periodEnd: string;
    basis: "actual" | "budget";
    assetClass: string | null;
    propertyAssetClass: string;
    propertyName: string;
    propertyCode: string;
  };
  meta: ExtractionMeta | null;
  lines: ReviewLine[];
  categories: CategoryInfo[];
  /** Other uploaded statements for the same property, period and basis. */
  overlapping?: Array<{ id: string; status: string; fileName: string | null }>;
  now?: Date;
}

const TYPE_MONTHS: Record<string, number> = { monthly: 1, quarterly: 3, annual: 12 };

export function monthsInPeriod(start: string, end: string): number {
  return (Number(end.slice(0, 4)) - Number(start.slice(0, 4))) * 12 + (Number(end.slice(5, 7)) - Number(start.slice(5, 7))) + 1;
}

/** Rounding tolerance for comparing a sum of n printed lines with a printed total. */
export function roundingTolerance(lineCount: number): number {
  return Math.max(1, Math.min(lineCount, 200) * 0.5);
}

const ATYPICAL: Record<string, string[]> = {
  percentage_rent: ["retail"],
  turnover: ["multifamily"],
};

function monthLabel(iso: string): string {
  const d = new Date(`${iso.slice(0, 7)}-01T12:00:00Z`);
  return d.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

function periodLabel(start: string, end: string): string {
  return start.slice(0, 7) === end.slice(0, 7) ? monthLabel(start) : `${monthLabel(start)} – ${monthLabel(end)}`;
}

function tokens(s: string): Set<string> {
  return new Set(normalizeLabel(s).split(" ").filter((t) => t.length > 2 && !["the", "and", "apartments", "center", "plaza", "tower", "llc", "property"].includes(t)));
}

/** Section a line counts in: its mapped category when set, else where the document put it. */
export function effectiveSection(line: Pick<ReviewLine, "category" | "section">, cat: Map<string, CategoryInfo>): string {
  if (line.category) return cat.get(line.category)?.section ?? line.section;
  return line.section;
}

export function validateStatement(input: ValidationInput): ValidationResult {
  const { statement: s, meta, lines, categories } = input;
  const cat = new Map(categories.map((c) => [c.code, c]));
  const issues: ValidationIssue[] = [];
  const add = (severity: Severity, code: string, message: string, lineIds?: string[]) => issues.push({ severity, code, message, lineIds });

  const items = lines.filter((l) => l.rowType === "line");
  const posted = items.filter((l) => l.mappingStatus !== "excluded");

  // ---- Extraction-level checks -------------------------------------------
  if (!meta) {
    add("error", "not_extracted", "The statement has not been extracted yet.");
  } else {
    if (meta.input.truncated) add("error", "input_truncated", "The file was too long to send in full, so some rows may be missing. Split the file and upload the parts.");
    if (meta.input.redactions > 0) add("info", "redacted", `${meta.input.redactions} contact detail(s) (e-mail, phone or ID numbers) were removed before the file was sent for extraction.`);
    for (const w of meta.warnings) add("warning", "extraction_warning", `Extraction note: ${w}`);

    // Reporting period stated in the document
    const ds = meta.document.period_start, de = meta.document.period_end;
    if (!ds || !de) {
      add("warning", "period_not_stated", `The document does not state its reporting period clearly${meta.document.period_stated ? ` ("${meta.document.period_stated}")` : ""}. Confirm it covers ${periodLabel(s.periodStart, s.periodEnd)}.`);
    } else if (ds.slice(0, 7) !== s.periodStart.slice(0, 7) || de.slice(0, 7) !== s.periodEnd.slice(0, 7)) {
      add("error", "period_mismatch", `The document covers ${periodLabel(ds, de)}, but the statement was uploaded as ${periodLabel(s.periodStart, s.periodEnd)}. Correct the reporting period or upload the right file.`);
    }

    // Actual vs budget
    const stated = meta.document.basis_stated;
    if ((stated === "actual" || stated === "budget") && stated !== s.basis) {
      add("error", "basis_mismatch", `The document's primary column is ${stated}, but the statement was uploaded as ${s.basis}.`);
    }

    // Property named in the document
    const named = meta.document.property_name_stated;
    if (named) {
      const a = tokens(named), b = new Set([...tokens(s.propertyName), ...tokens(s.propertyCode)]);
      const overlap = [...a].some((t) => b.has(t));
      if (!overlap) add("warning", "property_mismatch", `The document names "${named}", which does not look like ${s.propertyName}. Confirm the right property was selected.`);
    }
  }

  // ---- Statement identification ------------------------------------------
  const months = monthsInPeriod(s.periodStart, s.periodEnd);
  const expectedMonths = TYPE_MONTHS[s.statementType];
  if (expectedMonths && months !== expectedMonths) {
    add("error", "type_period_mismatch", `A ${s.statementType} statement covers ${expectedMonths} month(s), but the period has ${months}.`);
  }
  if (s.assetClass && s.assetClass !== s.propertyAssetClass) {
    add("warning", "asset_class_mismatch", `The statement was identified as ${s.assetClass}, but ${s.propertyName} is recorded as ${s.propertyAssetClass}.`);
  }
  for (const o of input.overlapping ?? []) {
    add(o.status === "approved" ? "error" : "info", "overlapping_statement",
      o.status === "approved"
        ? `An approved statement for this property, period and basis already exists${o.fileName ? ` (${o.fileName})` : ""}. Only one can be approved; discard this one or the earlier upload must be handled first.`
        : `Another upload for this property and period is ${o.status}${o.fileName ? ` (${o.fileName})` : ""}.`);
  }

  // ---- Line checks --------------------------------------------------------
  if (meta && items.length === 0) add("error", "no_lines", "No account rows were extracted.");

  const missing = posted.filter((l) => l.actualAmount === null);
  if (missing.length) add("error", "missing_values", `${missing.length} line(s) have no amount. Enter the amount or exclude the line with a reason.`, missing.map((l) => l.id));

  const open = items.filter((l) => l.mappingStatus === "needs_review");
  if (open.length) add("error", "needs_review", `${open.length} line(s) are flagged for review. Confirm or change each mapping.`, open.map((l) => l.id));
  const suggested = items.filter((l) => l.mappingStatus === "suggested");
  if (suggested.length) add("error", "unapproved_suggestions", `${suggested.length} suggested mapping(s) have not been approved yet.`, suggested.map((l) => l.id));
  const unmapped = posted.filter((l) => !l.glAccountId && l.mappingStatus !== "needs_review");
  if (unmapped.length) add("error", "unmapped", `${unmapped.length} line(s) have no GL account.`, unmapped.map((l) => l.id));

  const excluded = items.filter((l) => l.mappingStatus === "excluded");
  if (excluded.length) {
    const total = fromCents(excluded.reduce((sum, l) => sum + toCents(l.actualAmount), 0));
    add("info", "excluded_lines", `${excluded.length} account line(s) totalling ${fmt(total)} are excluded from posting by a reviewer (reasons are recorded on each line).`, excluded.map((l) => l.id));
  }

  // Duplicates: the same account label more than once.
  const byLabel = new Map<string, ReviewLine[]>();
  for (const l of items) {
    const k = normalizeLabel(l.label);
    if (k) byLabel.set(k, [...(byLabel.get(k) ?? []), l]);
  }
  for (const group of byLabel.values()) {
    if (group.length < 2) continue;
    const sameAmount = new Set(group.map((l) => toCents(l.sourceAmount))).size === 1;
    add("warning", "duplicate_line",
      `"${group[0]!.label}" appears ${group.length} times${sameAmount ? " with the same amount; it may have been extracted twice" : " with different amounts"}. Confirm each row is a separate item.`,
      group.map((l) => l.id));
  }

  for (const l of posted) {
    const c = l.category ? cat.get(l.category) : null;
    if (c && l.section !== "unknown" && l.section !== "other" && c.section !== l.section) {
      add("warning", "section_mismatch", `"${l.label}" is listed under ${words(l.section)} in the document but mapped to ${c.name} (${words(c.section)}).`, [l.id]);
    }
    if (c && l.actualAmount !== null) {
      if (c.section === "revenue" && !c.isContra && l.actualAmount < 0) add("warning", "negative_revenue", `"${l.label}" is negative revenue (${fmt(l.actualAmount)}). Confirm it is a refund or reversal.`, [l.id]);
      if (c.section !== "revenue" && l.actualAmount < 0) add("warning", "negative_expense", `"${l.label}" is a negative expense (${fmt(l.actualAmount)}), i.e. a credit. Confirm the sign.`, [l.id]);
    }
    const typical = c ? ATYPICAL[c.code] : undefined;
    if (typical && !typical.includes(s.propertyAssetClass)) {
      add("info", "atypical_category", `"${l.label}" is mapped to ${c!.name}, which is unusual for a ${s.propertyAssetClass} property.`, [l.id]);
    }
  }

  // Multi-month statements: posting needs a complete monthly breakdown.
  if (months > 1 && posted.length) {
    const incomplete = posted.filter((l) => {
      if (!l.periodAmounts || l.periodAmounts.length !== months) return true;
      const sum = l.periodAmounts.reduce((acc, p) => acc + toCents(p.amount), 0);
      return sum !== toCents(l.actualAmount);
    });
    if (incomplete.length) {
      add("warning", "no_monthly_breakdown",
        `${incomplete.length} line(s) have no complete monthly breakdown that adds up to the period total. On approval the figures are kept with the statement but not posted month by month${s.basis === "actual" ? " to the ledger" : " to a draft budget"}, because splitting a total would invent data.`,
        incomplete.slice(0, 50).map((l) => l.id));
    }
  }
  if (s.basis === "budget" && months !== 12) {
    add("info", "budget_partial_year", "Budget uploads become a draft budget only for a full fiscal year with monthly amounts; this one will be kept with the statement for comparison.");
  }

  // ---- Totals and reconciliation -----------------------------------------
  let rev = 0, opex = 0, below = 0, revN = 0, opexN = 0;
  for (const l of posted) {
    if (l.actualAmount === null) continue;
    const sec = effectiveSection(l, cat);
    if (sec === "revenue") { rev += toCents(l.actualAmount); revN++; }
    else if (sec === "operating_expense") { opex += toCents(l.actualAmount); opexN++; }
    else if (sec === "capital" || sec === "non_operating") below += toCents(l.actualAmount);
  }
  const noi = rev - opex;

  const reconciliation: ReconciliationRow[] = [];
  if (meta) {
    const units = meta.document.units;
    const t = meta.reported_totals;
    const reportedRev = t.total_revenue === null ? null : scaleAmount(t.total_revenue, units);
    const reportedOpexRaw = t.total_operating_expenses === null ? null : scaleAmount(t.total_operating_expenses, units);
    const reportedOpex = reportedOpexRaw === null ? null : meta.document.expense_sign === "negative" ? -reportedOpexRaw : reportedOpexRaw;
    const reportedNoi = t.net_operating_income === null ? null : scaleAmount(t.net_operating_income, units);
    const row = (key: ReconciliationRow["key"], label: string, computedC: number, reported: number | null, n: number): ReconciliationRow => {
      const tolerance = roundingTolerance(n);
      const difference = reported === null ? null : fromCents(computedC - toCents(reported));
      return { key, label, computed: fromCents(computedC), reported, difference, tolerance, matches: difference === null ? null : Math.abs(difference) <= tolerance };
    };
    reconciliation.push(
      row("revenue", "Total operating revenue", rev, reportedRev, revN),
      row("operating_expenses", "Total operating expenses", opex, reportedOpex, opexN),
      row("noi", "Net operating income", noi, reportedNoi, revN + opexN),
    );
    const anyReported = reconciliation.some((r) => r.reported !== null);
    if (!anyReported) {
      add("warning", "no_reported_totals", "The document prints no revenue, expense or NOI totals, so the extracted lines cannot be cross-checked against it. Review every line against the file.");
    }
    for (const r of reconciliation) {
      if (r.matches === false) {
        add("warning", `reconcile_${r.key}`, `${r.label}: the mapped lines add up to ${fmt(r.computed)}, but the document reports ${fmt(r.reported!)} (difference ${fmt(r.difference!)}). A line may be missing, duplicated, mis-signed or mapped to the wrong section.`);
      }
    }
    // The document's own arithmetic.
    if (reportedRev !== null && reportedOpex !== null && reportedNoi !== null) {
      const docDiff = fromCents(toCents(reportedRev) - toCents(reportedOpex) - toCents(reportedNoi));
      if (Math.abs(docDiff) > 1) {
        add("warning", "document_noi_inconsistent", `In the document, revenue minus operating expenses (${fmt(fromCents(toCents(reportedRev) - toCents(reportedOpex)))}) does not equal its reported NOI (${fmt(reportedNoi)}). Its NOI may include items this system keeps below NOI.`);
      }
    }
  }

  const counts = {
    errors: issues.filter((i) => i.severity === "error").length,
    warnings: issues.filter((i) => i.severity === "warning").length,
    infos: issues.filter((i) => i.severity === "info").length,
  };
  return {
    issues,
    reconciliation,
    totals: {
      revenue: fromCents(rev), operatingExpenses: fromCents(opex), noi: fromCents(noi), belowNoi: fromCents(below),
      excludedLines: excluded.length, unmappedLines: unmapped.length,
    },
    counts,
    canApprove: counts.errors === 0,
    checkedAt: (input.now ?? new Date()).toISOString(),
  };
}

function words(section: string): string {
  return section.replace("_", " ");
}

function fmt(v: number): string {
  const s = Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return v < 0 ? `-$${s}` : `$${s}`;
}
