/**
 * Portfolio aggregation.
 *
 * Portfolio-level figures are always built from property-level rows, and each
 * (property, period) pair is counted exactly once. A property belongs to at
 * most one portfolio (properties.portfolio_id), and this module additionally
 * de-duplicates its inputs, so a property selected through more than one
 * filter path (e.g. "portfolio A" and "property X in A") is never double
 * counted. Duplicate rows with conflicting values are reported, not summed.
 */
import { EMPTY_TOTALS, sumFinancials, type FinancialTotals, type MonthlyFinancials } from "./statements.ts";
import { toCents } from "./money.ts";
import { addMonths } from "./periods.ts";

export interface DedupeResult<T> {
  rows: T[];
  /** Keys that appeared more than once. */
  duplicates: string[];
  /** Keys that appeared more than once with different amounts. */
  conflicts: string[];
}

/** Keeps the first row per (propertyId, period); reports duplicates. */
export function dedupeMonthly(rows: MonthlyFinancials[]): DedupeResult<MonthlyFinancials> {
  const seen = new Map<string, MonthlyFinancials>();
  const duplicates = new Set<string>();
  const conflicts = new Set<string>();
  for (const r of rows) {
    const key = `${r.propertyId}|${r.period}`;
    const prev = seen.get(key);
    if (!prev) { seen.set(key, r); continue; }
    duplicates.add(key);
    if (toCents(prev.noi) !== toCents(r.noi) || toCents(prev.totalRevenue) !== toCents(r.totalRevenue)) conflicts.add(key);
  }
  return { rows: [...seen.values()], duplicates: [...duplicates], conflicts: [...conflicts] };
}

/** Unique property ids, order preserved. */
export function uniqueIds(ids: Iterable<string>): string[] {
  return [...new Set(ids)];
}

/**
 * Consolidated totals for a set of properties over a set of periods. Rows for
 * other properties or periods are ignored; duplicates count once.
 */
export function consolidate(rows: MonthlyFinancials[], propertyIds: Iterable<string>, periods: Iterable<string>): FinancialTotals {
  const ids = new Set(propertyIds);
  const ps = new Set(periods);
  if (ids.size === 0 || ps.size === 0) return { ...EMPTY_TOTALS };
  const { rows: unique } = dedupeMonthly(rows.filter((r) => ids.has(r.propertyId) && ps.has(r.period)));
  return sumFinancials(unique);
}

/** Totals per group key (e.g. asset class or portfolio). Each property belongs to one group. */
export function consolidateBy(
  rows: MonthlyFinancials[],
  groupOf: Map<string, string>,
  periods: Iterable<string>,
): Map<string, FinancialTotals> {
  const ps = new Set(periods);
  const { rows: unique } = dedupeMonthly(rows.filter((r) => ps.has(r.period) && groupOf.has(r.propertyId)));
  const buckets = new Map<string, MonthlyFinancials[]>();
  for (const r of unique) {
    const g = groupOf.get(r.propertyId)!;
    const list = buckets.get(g) ?? [];
    list.push(r);
    buckets.set(g, list);
  }
  return new Map([...buckets.entries()].map(([g, list]) => [g, sumFinancials(list)]));
}

export interface SameStoreComparison {
  /** Current-window totals over the matched property-months only. */
  current: FinancialTotals;
  /** The same properties' totals for the matching months a year earlier. */
  prior: FinancialTotals;
  /** Property-months that have actuals in both periods. */
  matchedMonths: number;
  /** Property-months with actuals in the current window. */
  currentMonths: number;
}

/**
 * Like-for-like ("same-store") year-over-year comparison: a property-month
 * counts only when the same property also has actuals 12 months earlier, so
 * acquisitions, dispositions and data gaps never show up as growth or decline.
 * Null when no property-month can be matched.
 */
export function sameStoreComparison(
  rows: MonthlyFinancials[],
  propertyIds: Iterable<string>,
  periods: Iterable<string>,
): SameStoreComparison | null {
  const ids = new Set(propertyIds);
  const ps = new Set(periods);
  const { rows: unique } = dedupeMonthly(rows.filter((r) => ids.has(r.propertyId)));
  const byKey = new Map(unique.map((r) => [`${r.propertyId}|${r.period}`, r]));
  const current: MonthlyFinancials[] = [];
  const prior: MonthlyFinancials[] = [];
  let currentMonths = 0;
  for (const r of unique) {
    if (!ps.has(r.period)) continue;
    currentMonths++;
    const match = byKey.get(`${r.propertyId}|${addMonths(r.period, -12)}`);
    if (!match) continue;
    current.push(r);
    prior.push(match);
  }
  if (current.length === 0) return null;
  return { current: sumFinancials(current), prior: sumFinancials(prior), matchedMonths: current.length, currentMonths };
}

/** Monthly series summed across properties (each property-period once). */
export function monthlySeries(rows: MonthlyFinancials[], propertyIds: Iterable<string>, periods: string[]) {
  const ids = new Set(propertyIds);
  const { rows: unique } = dedupeMonthly(rows.filter((r) => ids.has(r.propertyId)));
  return periods.map((period) => ({ period, ...sumFinancials(unique.filter((r) => r.period === period)) }));
}
