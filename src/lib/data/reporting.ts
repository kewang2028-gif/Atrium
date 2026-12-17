import "server-only";
import { consolidate, consolidateBy, dedupeMonthly, sameStoreComparison, type SameStoreComparison } from "@/lib/finance/aggregate";
import { fromCents, toCents } from "@/lib/finance/money";
import { occupancyOn, physicalOccupancy } from "@/lib/finance/metrics";
import {
  addMonths, fiscalYearOf, monthsBetween, periodRange, toPeriod, ytdPeriods, type Period,
} from "@/lib/finance/periods";
import { economicOccupancy, EMPTY_TOTALS, sumFinancials, type FinancialTotals, type MonthlyFinancials } from "@/lib/finance/statements";
import type { AssetClass } from "@/types/domain";
import {
  loadLatestClosedPeriod, loadLeases, loadMonthlyActuals, loadMonthlyBudget, loadOpenWorkOrders, loadPortfolios,
  loadProperties, loadUnits, type PortfolioRow, type PropertyRow,
} from "./core";
import { getDb, todayIso } from "./db";

// ---------------------------------------------------------------------------
// Filters (URL search params)
// ---------------------------------------------------------------------------

export type PeriodPreset = "t12" | "ytd" | "month" | "custom";
export const ASSET_CLASSES: AssetClass[] = ["multifamily", "retail", "office"];

export interface ReportFilters {
  portfolioId: string | null;
  propertyId: string | null;
  assetClass: AssetClass | null;
  preset: PeriodPreset;
  /** Last month of the window. */
  asOf: Period;
  from: Period;
  to: Period;
  periods: Period[];
  priorPeriods: Period[];
  /** Human label, e.g. "Trailing 12 months to Nov 2026". */
  label: string;
}

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const periodLabel = (p: Period) => `${MONTHS[Number(p.slice(5, 7)) - 1]} ${p.slice(0, 4)}`;

/**
 * Resolves filters against the data that exists: the window never extends
 * past the latest month with actuals, so totals are never padded with months
 * that have not closed.
 */
export function parseReportFilters(params: Params, latestClosed: Period, fiscalYearStartMonth: number): ReportFilters {
  const ac = one(params.class);
  const assetClass = ASSET_CLASSES.includes(ac as AssetClass) ? (ac as AssetClass) : null;
  const presetRaw = one(params.period);
  const preset: PeriodPreset = presetRaw === "ytd" || presetRaw === "month" || presetRaw === "custom" ? presetRaw : "t12";
  let asOf = toPeriod(one(params.asOf)) ?? latestClosed;
  if (asOf > latestClosed) asOf = latestClosed;

  let from: Period;
  let to: Period = asOf;
  let label: string;
  if (preset === "ytd") {
    from = ytdPeriods(asOf, fiscalYearStartMonth)[0]!;
    label = `FY${fiscalYearOf(asOf, fiscalYearStartMonth)} year to date, through ${periodLabel(asOf)}`;
  } else if (preset === "month") {
    from = asOf;
    label = periodLabel(asOf);
  } else if (preset === "custom") {
    to = toPeriod(one(params.to)) ?? asOf;
    if (to > latestClosed) to = latestClosed;
    from = toPeriod(one(params.from)) ?? addMonths(to, -11);
    if (from > to) from = to;
    if (monthsBetween(from, to) > 59) from = addMonths(to, -59);
    asOf = to;
    label = `${periodLabel(from)} to ${periodLabel(to)}`;
  } else {
    from = addMonths(asOf, -11);
    label = `Trailing 12 months to ${periodLabel(asOf)}`;
  }
  const periods = periodRange(from, to);
  return {
    portfolioId: one(params.portfolio),
    propertyId: one(params.property),
    assetClass,
    preset,
    asOf,
    from,
    to,
    periods,
    priorPeriods: periods.map((p) => addMonths(p, -12)),
    label,
  };
}

/** Properties matching the filters. Each property appears once. */
export function selectProperties(properties: PropertyRow[], f: Pick<ReportFilters, "portfolioId" | "propertyId" | "assetClass">): PropertyRow[] {
  return properties.filter((p) =>
    (!f.portfolioId || (f.portfolioId === "unassigned" ? p.portfolioId === null : p.portfolioId === f.portfolioId)) &&
    (!f.assetClass || p.assetClass === f.assetClass) &&
    (!f.propertyId || p.id === f.propertyId),
  );
}

// ---------------------------------------------------------------------------
// Property and portfolio performance
// ---------------------------------------------------------------------------

export interface Occupancy {
  /** Physical: occupied units / units (multifamily) or occupied SF / RSF (commercial). */
  physical: number | null;
  basis: "units" | "sf";
  occupied: number;
  total: number;
}

export interface BudgetComparison {
  /** Actuals restricted to the property-months that have an approved budget. */
  actual: FinancialTotals;
  budget: FinancialTotals;
  budgetedMonths: number;
  /** Property-months with actuals in the window. */
  actualMonths: number;
}

export interface PropertyPerformance {
  property: PropertyRow;
  actual: FinancialTotals;
  /** Same-store year-over-year comparison; null without matching prior-year months. */
  yoy: SameStoreComparison | null;
  budget: BudgetComparison | null;
  /** Trailing twelve months NOI to the as-of month; null without 12 months of actuals. */
  t12Noi: number | null;
  yieldOnValue: number | null;
  economicOccupancy: number | null;
  occupancy: Occupancy;
  openWorkOrders: number;
  emergencyWorkOrders: number;
}

export interface PerformanceData {
  filters: ReportFilters;
  latestClosed: Period | null;
  canViewFinancials: boolean;
  /** Physical occupancy comes from lease records; without lease access it is unknown (null), not zero. */
  canViewLeases: boolean;
  portfolios: PortfolioRow[];
  allProperties: PropertyRow[];
  selected: PropertyPerformance[];
  totals: FinancialTotals;
  /** Same-store year-over-year comparison of the selection; null without matching prior-year months. */
  yoy: SameStoreComparison | null;
  budget: BudgetComparison | null;
  /** Monthly series over the window, summed across selected properties. */
  monthly: Array<{ period: Period; actual: FinancialTotals; budgetNoi: number | null; budgetComplete: boolean }>;
  actualRows: MonthlyFinancials[];
  budgetRows: MonthlyFinancials[];
  today: string;
}

function compareToBudget(actualRows: MonthlyFinancials[], budgetRows: MonthlyFinancials[], ids: Set<string>, periods: Set<string>): BudgetComparison | null {
  const budget = dedupeMonthly(budgetRows.filter((r) => ids.has(r.propertyId) && periods.has(r.period))).rows;
  if (budget.length === 0) return null;
  const budgeted = new Set(budget.map((r) => `${r.propertyId}|${r.period}`));
  const actual = dedupeMonthly(actualRows.filter((r) => ids.has(r.propertyId) && periods.has(r.period))).rows;
  return {
    actual: sumFinancials(actual.filter((r) => budgeted.has(`${r.propertyId}|${r.period}`))),
    budget: sumFinancials(budget),
    budgetedMonths: budget.length,
    actualMonths: actual.length,
  };
}

/** Everything the Overview and Portfolio Management screens compute from. */
export async function getPerformance(params: Params): Promise<PerformanceData> {
  const { session } = await getDb();
  const canViewFinancials = session.active.permissions.includes("financials.read");
  const canViewLeases = session.active.permissions.includes("leasing.read");
  const [properties, portfolios, latestClosed] = await Promise.all([
    loadProperties(),
    loadPortfolios(),
    canViewFinancials ? loadLatestClosedPeriod() : Promise.resolve(null),
  ]);
  const today = await todayIso();
  const fallback = toPeriod(today)!;
  const filters = parseReportFilters(params, latestClosed ?? addMonths(fallback, -1), session.active.organization.fiscalYearStartMonth);
  const selectedProps = selectProperties(properties, filters);
  const ids = new Set(selectedProps.map((p) => p.id));

  const t12From = addMonths(filters.asOf, -11);
  const loadFrom = [filters.priorPeriods[0]!, t12From].sort()[0]!;
  const [actualRows, budgetRows, units, leases, workOrders] = await Promise.all([
    canViewFinancials && latestClosed ? loadMonthlyActuals(loadFrom, filters.to) : Promise.resolve([]),
    canViewFinancials && latestClosed ? loadMonthlyBudget(filters.from, filters.to) : Promise.resolve([]),
    loadUnits(),
    canViewLeases ? loadLeases(undefined, true) : Promise.resolve([]),
    session.active.permissions.includes("operations.read") ? loadOpenWorkOrders() : Promise.resolve([]),
  ]);

  const windowSet = new Set(filters.periods);
  const t12Set = new Set(periodRange(t12From, filters.asOf));

  const unitsBy = groupBy(units, (u) => u.propertyId);
  const leasesBy = groupBy(leases, (l) => l.propertyId);
  const woBy = groupBy(workOrders, (w) => w.propertyId);

  const selected: PropertyPerformance[] = selectedProps.map((property) => {
    const pid = new Set([property.id]);
    const rows = actualRows.filter((r) => r.propertyId === property.id);
    const actual = consolidate(rows, pid, windowSet);
    const t12Rows = dedupeMonthly(rows.filter((r) => t12Set.has(r.period))).rows;
    const t12Noi = t12Rows.length === 12 ? sumFinancials(t12Rows).noi : null;
    const snap = occupancyOn(unitsBy.get(property.id) ?? [], leasesBy.get(property.id) ?? [], today);
    const multifamily = property.assetClass === "multifamily";
    const wo = woBy.get(property.id) ?? [];
    return {
      property,
      actual,
      yoy: sameStoreComparison(rows, pid, windowSet),
      budget: compareToBudget(rows, budgetRows, pid, windowSet),
      t12Noi,
      yieldOnValue: t12Noi !== null && property.currentValuation ? t12Noi / property.currentValuation : null,
      economicOccupancy: economicOccupancy(actual),
      occupancy: {
        physical: canViewLeases ? physicalOccupancy(snap, property.assetClass) : null,
        basis: multifamily ? "units" : "sf",
        occupied: multifamily ? snap.occupiedUnits : snap.occupiedSf,
        total: multifamily ? snap.totalUnits : snap.rentableSf,
      },
      openWorkOrders: wo.length,
      emergencyWorkOrders: wo.filter((w) => w.priority === "emergency").length,
    };
  });

  const totals = consolidate(actualRows, ids, windowSet);
  const monthly = filters.periods.map((period) => {
    const a = actualRows.filter((r) => r.period === period && ids.has(r.propertyId));
    const b = budgetRows.filter((r) => r.period === period && ids.has(r.propertyId));
    const actual = sumFinancials(dedupeMonthly(a).rows);
    const withActual = new Set(a.map((r) => r.propertyId));
    const withBudget = new Set(b.map((r) => r.propertyId));
    const budgetComplete = withActual.size > 0 && [...withActual].every((id) => withBudget.has(id));
    return {
      period,
      actual,
      budgetNoi: budgetComplete ? fromCents(dedupeMonthly(b).rows.filter((r) => withActual.has(r.propertyId)).reduce((s, r) => s + toCents(r.noi), 0)) : null,
      budgetComplete,
    };
  });

  return {
    filters,
    latestClosed,
    canViewFinancials,
    canViewLeases,
    portfolios,
    allProperties: properties,
    selected,
    totals,
    yoy: sameStoreComparison(actualRows, ids, windowSet),
    budget: compareToBudget(actualRows, budgetRows, ids, windowSet),
    monthly,
    actualRows,
    budgetRows,
    today,
  };
}

export interface GroupSummary {
  key: string;
  label: string;
  propertyCount: number;
  value: number;
  valuedCount: number;
  actual: FinancialTotals;
  budget: BudgetComparison | null;
  economicOccupancy: number | null;
  /** Physical occupancy on a unit basis (multifamily members only). */
  unitOccupancy: { value: number | null; occupied: number; total: number };
  /** Physical occupancy on a square-foot basis (commercial members only). */
  sfOccupancy: { value: number | null; occupied: number; total: number };
}

/** Summaries per group (asset class or portfolio). Every property is in exactly one group. */
export function summarizeGroups(
  data: Pick<PerformanceData, "selected" | "actualRows" | "budgetRows" | "filters" | "canViewLeases">,
  groupOf: (p: PropertyRow) => { key: string; label: string },
): GroupSummary[] {
  const groups = new Map<string, { label: string; items: PropertyPerformance[] }>();
  for (const item of data.selected) {
    const g = groupOf(item.property);
    const entry = groups.get(g.key) ?? { label: g.label, items: [] };
    entry.items.push(item);
    groups.set(g.key, entry);
  }
  const windowSet = new Set(data.filters.periods);
  const groupMap = new Map(data.selected.map((s) => [s.property.id, groupOf(s.property).key]));
  const byGroup = consolidateBy(data.actualRows, groupMap, windowSet);
  return [...groups.entries()].map(([key, { label, items }]) => {
    const ids = new Set(items.map((i) => i.property.id));
    const actual = byGroup.get(key) ?? { ...EMPTY_TOTALS };
    const units = items.filter((i) => i.occupancy.basis === "units");
    const sf = items.filter((i) => i.occupancy.basis === "sf");
    const occ = (list: PropertyPerformance[]) => {
      const occupied = list.reduce((s, i) => s + i.occupancy.occupied, 0);
      const total = list.reduce((s, i) => s + i.occupancy.total, 0);
      return { value: total && data.canViewLeases ? occupied / total : null, occupied, total };
    };
    const valued = items.filter((i) => i.property.currentValuation !== null);
    return {
      key,
      label,
      propertyCount: items.length,
      value: fromCents(valued.reduce((s, i) => s + toCents(i.property.currentValuation), 0)),
      valuedCount: valued.length,
      actual,
      budget: compareToBudget(data.actualRows, data.budgetRows, ids, windowSet),
      economicOccupancy: economicOccupancy(actual),
      unitOccupancy: occ(units),
      sfOccupancy: occ(sf),
    };
  });
}

export function groupBy<T, K>(items: T[], key: (item: T) => K): Map<K, T[]> {
  const out = new Map<K, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = out.get(k);
    if (list) list.push(item);
    else out.set(k, [item]);
  }
  return out;
}
