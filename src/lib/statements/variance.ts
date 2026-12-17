/**
 * Variance analysis for an uploaded statement against a comparison period or
 * the approved budget. Pure and decimal-safe.
 *
 * Sign conventions: variance amount is always current minus comparison.
 * Favourable means revenue (and NOI) above the comparison, or expenses below
 * it. Contra revenue is stored negative, so a larger vacancy loss is a more
 * negative number and correctly reads as unfavourable revenue.
 */
import { fromCents, toCents } from "../finance/money.ts";
import { addMonths, toPeriod } from "../finance/periods.ts";
import { buildStatement, type CategoryAmount, type FinancialCategory, type StatementLine } from "../finance/statements.ts";
import { monthsInPeriod } from "./validation.ts";

/** House thresholds for "significant" movements (also used by the rule-based check). */
export const VARIANCE_THRESHOLDS = { pct: 0.1, amount: 5000 };

export type ComparisonKind = "prior_period" | "prior_year" | "budget" | "custom";

export interface ComparisonWindow {
  kind: ComparisonKind;
  from: string; // first month, YYYY-MM-01
  to: string; // last month, YYYY-MM-01
  label: string;
}

const PERIOD_NOUN: Record<number, string> = { 1: "month", 3: "quarter", 12: "year" };

function monthName(p: string): string {
  return new Date(`${p.slice(0, 7)}-01T12:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

export function windowLabel(from: string, to: string): string {
  return from === to ? monthName(from) : `${monthName(from)} – ${monthName(to)}`;
}

/** Comparison choices that make sense for the statement's length. */
export function comparisonOptions(periodStart: string, periodEnd: string): Array<{ kind: ComparisonKind; label: string }> {
  const months = monthsInPeriod(periodStart, periodEnd);
  const noun = PERIOD_NOUN[months] ?? `${months}-month period`;
  const opts: Array<{ kind: ComparisonKind; label: string }> = [{ kind: "prior_period", label: `Prior ${noun}` }];
  if (months < 12) opts.push({ kind: "prior_year", label: `Same ${noun} last year` });
  opts.push({ kind: "budget", label: "Approved budget" }, { kind: "custom", label: "Choose a period" });
  return opts;
}

export function comparisonWindow(kind: ComparisonKind, periodStart: string, periodEnd: string, customFrom?: string | null): ComparisonWindow | null {
  const start = toPeriod(periodStart)!;
  const months = monthsInPeriod(periodStart, periodEnd);
  let from: string;
  switch (kind) {
    case "prior_period": from = addMonths(start, -months); break;
    case "prior_year": from = addMonths(start, -12); break;
    case "budget": from = start; break;
    case "custom": {
      const c = toPeriod(customFrom ?? null);
      if (!c) return null;
      from = c;
      break;
    }
  }
  const to = addMonths(from, months - 1);
  const label = kind === "budget" ? `Approved budget, ${windowLabel(from, to)}` : windowLabel(from, to);
  return { kind, from, to, label };
}

export interface VarianceSummaryRow {
  key: "total_revenue" | "total_opex" | "noi";
  label: string;
  current: number;
  comparison: number | null;
  amount: number | null;
  pct: number | null;
  favourable: boolean | null;
}

export interface VarianceResult {
  lines: StatementLine[];
  summary: VarianceSummaryRow[];
  margins: {
    noiMarginCurrent: number | null;
    noiMarginComparison: number | null;
    /** Change in percentage points (e.g. -0.021 = -2.1 pp). */
    noiMarginChange: number | null;
    expenseRatioCurrent: number | null;
    expenseRatioComparison: number | null;
  };
  significant: StatementLine[];
  hasComparison: boolean;
}

export function isSignificant(l: StatementLine): boolean {
  return l.kind === "line" && !!l.variance && l.variance.pct !== null &&
    Math.abs(l.variance.pct) >= VARIANCE_THRESHOLDS.pct && Math.abs(l.variance.amount) >= VARIANCE_THRESHOLDS.amount;
}

function safeRatio(n: number, d: number): number | null {
  return d === 0 ? null : n / d;
}

export function buildVariance(input: {
  categories: FinancialCategory[];
  current: CategoryAmount[];
  comparison: CategoryAmount[] | null;
}): VarianceResult {
  const lines = buildStatement({ categories: input.categories, actual: input.current, budget: input.comparison, prior: null });
  const get = (key: string) => lines.find((l) => l.key === key)!;
  const summary = (["total_revenue", "total_opex", "noi"] as const).map((key): VarianceSummaryRow => {
    const l = get(key);
    return {
      key, label: l.label, current: l.actual, comparison: l.budget,
      amount: l.variance ? l.variance.amount : null, pct: l.variance?.pct ?? null, favourable: l.variance?.favourable ?? null,
    };
  });
  const [rev, opex, noi] = summary;
  const mCur = safeRatio(noi!.current, rev!.current);
  const mCmp = noi!.comparison !== null && rev!.comparison !== null ? safeRatio(noi!.comparison, rev!.comparison) : null;
  return {
    lines,
    summary,
    margins: {
      noiMarginCurrent: mCur,
      noiMarginComparison: mCmp,
      noiMarginChange: mCur !== null && mCmp !== null ? mCur - mCmp : null,
      expenseRatioCurrent: safeRatio(opex!.current, rev!.current),
      expenseRatioComparison: opex!.comparison !== null && rev!.comparison !== null ? safeRatio(opex!.comparison, rev!.comparison) : null,
    },
    significant: lines.filter(isSignificant).sort((a, b) => Math.abs(b.variance!.amount) - Math.abs(a.variance!.amount)),
    hasComparison: input.comparison !== null,
  };
}

/** Category totals of the statement's mapped lines (excluded rows and unmapped lines left out). */
export function statementCategoryAmounts(lines: Array<{ rowType: string; mappingStatus: string; category: string | null; actualAmount: number | null }>): {
  amounts: CategoryAmount[];
  omitted: { count: number; total: number };
} {
  const cents = new Map<string, number>();
  let omittedCount = 0, omittedTotal = 0;
  for (const l of lines) {
    if (l.rowType !== "line" || l.mappingStatus === "excluded" || l.actualAmount === null) continue;
    if (!l.category) { omittedCount++; omittedTotal += toCents(l.actualAmount); continue; }
    cents.set(l.category, (cents.get(l.category) ?? 0) + toCents(l.actualAmount));
  }
  return {
    amounts: [...cents].map(([category, c]) => ({ category, amount: fromCents(c) })),
    omitted: { count: omittedCount, total: fromCents(omittedTotal) },
  };
}

/** Months in [from, to] missing from `present`. */
export function missingMonths(from: string, to: string, present: Iterable<string>): string[] {
  const have = new Set([...present].map((p) => p.slice(0, 7)));
  const out: string[] = [];
  for (let p = from; p <= to; p = addMonths(p, 1)) if (!have.has(p.slice(0, 7))) out.push(p);
  return out;
}

export interface HistoryPoint {
  label: string;
  from: string;
  to: string;
  revenue: number | null;
  opex: number | null;
  noi: number | null;
  isCurrent: boolean;
}

/** Previous periods of the same length, oldest first, ending just before the statement. */
export function previousWindows(periodStart: string, periodEnd: string, count: number): Array<{ from: string; to: string; label: string }> {
  const months = monthsInPeriod(periodStart, periodEnd);
  const start = toPeriod(periodStart)!;
  const out: Array<{ from: string; to: string; label: string }> = [];
  for (let i = count; i >= 1; i--) {
    const from = addMonths(start, -months * i);
    const to = addMonths(from, months - 1);
    out.push({ from, to, label: months === 1 ? monthName(from) : months === 12 ? `FY ${from.slice(0, 4)}` : windowLabel(from, to) });
  }
  return out;
}
