/**
 * Operating statement model and NOI methodology.
 *
 *   Gross potential rent (GPR)       market rent on every unit or suite
 * + Vacancy loss                     (negative) market rent on vacant space
 * + Rent adjustments                 (negative) loss to lease, concessions, bad debt
 * = Rental revenue                   rent actually earned (contract basis)
 * + Other income                     recoveries, percentage rent, parking, other
 * = Operating revenue (EGI)
 * - Operating expenses
 * = Net operating income (NOI)       Operating revenue - Operating expenses
 *
 * Capital items (capex, tenant improvements, leasing commissions) and
 * non-operating items sit below NOI and never change it.
 *
 * Contra categories are stored negative in the general ledger, so every total
 * is a plain sum. Amounts arrive from SQL views that already aggregate with
 * exact numeric arithmetic; further sums here go through integer cents.
 */
import { changeRatio, fromCents, ratio, toCents } from "./money.ts";

export type Section = "revenue" | "operating_expense" | "capital" | "non_operating";
export type ReportGroup =
  | "gross_potential_rent" | "vacancy_loss" | "rent_adjustments" | "other_income"
  | "operating_expenses" | "capital" | "non_operating";

/** One row of v_property_monthly_financials / v_property_monthly_budget. */
export interface MonthlyFinancials {
  propertyId: string;
  period: string;
  grossPotentialRent: number;
  vacancyLoss: number;
  rentAdjustments: number;
  otherIncome: number;
  totalRevenue: number;
  operatingExpenses: number;
  noi: number;
  capital: number;
}

export interface FinancialTotals {
  grossPotentialRent: number;
  vacancyLoss: number;
  rentAdjustments: number;
  rentalRevenue: number;
  otherIncome: number;
  totalRevenue: number;
  operatingExpenses: number;
  noi: number;
  capital: number;
  /** Number of property-months that contributed. */
  months: number;
}

export const EMPTY_TOTALS: FinancialTotals = {
  grossPotentialRent: 0, vacancyLoss: 0, rentAdjustments: 0, rentalRevenue: 0, otherIncome: 0,
  totalRevenue: 0, operatingExpenses: 0, noi: 0, capital: 0, months: 0,
};

/** Exact totals over any set of monthly rows. */
export function sumFinancials(rows: Iterable<MonthlyFinancials>): FinancialTotals {
  let gpr = 0, vac = 0, adj = 0, oth = 0, rev = 0, opex = 0, noi = 0, cap = 0, months = 0;
  for (const r of rows) {
    gpr += toCents(r.grossPotentialRent);
    vac += toCents(r.vacancyLoss);
    adj += toCents(r.rentAdjustments);
    oth += toCents(r.otherIncome);
    rev += toCents(r.totalRevenue);
    opex += toCents(r.operatingExpenses);
    noi += toCents(r.noi);
    cap += toCents(r.capital);
    months++;
  }
  return {
    grossPotentialRent: fromCents(gpr), vacancyLoss: fromCents(vac), rentAdjustments: fromCents(adj),
    rentalRevenue: fromCents(gpr + vac + adj), otherIncome: fromCents(oth), totalRevenue: fromCents(rev),
    operatingExpenses: fromCents(opex), noi: fromCents(noi), capital: fromCents(cap), months,
  };
}

/** NOI recomputed from its parts; used to check the identity in tests and loaders. */
export function noiFromParts(t: Pick<FinancialTotals, "totalRevenue" | "operatingExpenses">): number {
  return fromCents(toCents(t.totalRevenue) - toCents(t.operatingExpenses));
}

/**
 * Economic occupancy: rental revenue earned as a share of gross potential
 * rent for the same period (after vacancy, loss to lease, concessions and bad
 * debt). Null when no GPR is recorded. Contrast with physical occupancy,
 * which counts occupied units or square feet on a date.
 */
export function economicOccupancy(t: Pick<FinancialTotals, "grossPotentialRent" | "rentalRevenue">): number | null {
  if (t.grossPotentialRent <= 0) return null;
  return ratio(t.rentalRevenue, t.grossPotentialRent);
}

export type VarianceKind = "revenue" | "expense";

export interface Variance {
  actual: number;
  budget: number;
  /** actual - budget */
  amount: number;
  /** amount / |budget|; null without a budget */
  pct: number | null;
  /** Revenue above budget or expense below budget. Null when equal or no budget. */
  favourable: boolean | null;
}

/**
 * Budget variance. The sign of `amount` is always actual minus budget;
 * favourability depends on the kind of line (NOI behaves like revenue).
 */
export function variance(actual: number, budget: number | null | undefined, kind: VarianceKind): Variance {
  if (budget === null || budget === undefined) {
    return { actual, budget: 0, amount: 0, pct: null, favourable: null };
  }
  const amount = fromCents(toCents(actual) - toCents(budget));
  const pct = changeRatio(actual, budget);
  const favourable = amount === 0 ? null : kind === "revenue" ? amount > 0 : amount < 0;
  return { actual, budget, amount, pct, favourable };
}

// ---------------------------------------------------------------------------
// Category-level statements (actual vs budget by standardized category)
// ---------------------------------------------------------------------------

export interface FinancialCategory {
  code: string;
  name: string;
  section: Section;
  reportGroup: ReportGroup;
  isContra: boolean;
  sortOrder: number;
}

export interface CategoryAmount {
  category: string;
  amount: number;
}

export interface StatementLine {
  key: string;
  label: string;
  kind: "line" | "subtotal" | "total" | "heading";
  /** Favourability rule for variance colouring. */
  varianceKind: VarianceKind;
  actual: number;
  budget: number | null;
  prior: number | null;
  variance: Variance | null;
  /** Year-over-year change vs prior: (actual - prior) / |prior| */
  priorChangePct: number | null;
}

function sumByCategory(rows: CategoryAmount[]): Map<string, number> {
  const cents = new Map<string, number>();
  for (const r of rows) cents.set(r.category, (cents.get(r.category) ?? 0) + toCents(r.amount));
  return cents;
}

/**
 * Builds an operating statement from category totals. Budget and prior-period
 * columns are optional: pass null when that data does not exist (the column
 * then shows as unavailable rather than zero).
 */
export function buildStatement(input: {
  categories: FinancialCategory[];
  actual: CategoryAmount[];
  budget: CategoryAmount[] | null;
  prior: CategoryAmount[] | null;
}): StatementLine[] {
  const a = sumByCategory(input.actual);
  const b = input.budget ? sumByCategory(input.budget) : null;
  const p = input.prior ? sumByCategory(input.prior) : null;
  const cats = [...input.categories].sort((x, y) => x.sortOrder - y.sortOrder);
  const present = (c: FinancialCategory) => a.has(c.code) || (b?.has(c.code) ?? false) || (p?.has(c.code) ?? false);

  const lines: StatementLine[] = [];
  const make = (key: string, label: string, kind: StatementLine["kind"], vk: VarianceKind, actualC: number, budgetC: number | null, priorC: number | null): StatementLine => {
    const actual = fromCents(actualC);
    const budget = budgetC === null ? null : fromCents(budgetC);
    const prior = priorC === null ? null : fromCents(priorC);
    return {
      key, label, kind, varianceKind: vk, actual, budget, prior,
      variance: budget === null ? null : variance(actual, budget, vk),
      priorChangePct: prior === null ? null : changeRatio(actual, prior),
    };
  };
  const total = (codes: string[], m: Map<string, number> | null) =>
    m === null ? null : codes.reduce((s, c) => s + (m.get(c) ?? 0), 0);

  const group = (filter: (c: FinancialCategory) => boolean) => cats.filter((c) => filter(c) && present(c)).map((c) => c.code);
  const emit = (codes: string[], vk: VarianceKind) => {
    for (const code of codes) {
      const c = cats.find((x) => x.code === code)!;
      lines.push(make(code, c.name, "line", vk, a.get(code) ?? 0, b ? b.get(code) ?? 0 : null, p ? p.get(code) ?? 0 : null));
    }
  };

  const rental = group((c) => c.section === "revenue" && c.reportGroup !== "other_income");
  const other = group((c) => c.reportGroup === "other_income");
  const opex = group((c) => c.section === "operating_expense");
  const capital = group((c) => c.section === "capital");
  const nonOp = group((c) => c.section === "non_operating");
  const revenueCodes = [...rental, ...other];

  lines.push(make("h-revenue", "Operating revenue", "heading", "revenue", 0, null, null));
  emit(rental, "revenue");
  lines.push(make("rental_revenue", "Rental revenue", "subtotal", "revenue", total(rental, a)!, total(rental, b), total(rental, p)));
  emit(other, "revenue");
  lines.push(make("total_revenue", "Total operating revenue", "subtotal", "revenue", total(revenueCodes, a)!, total(revenueCodes, b), total(revenueCodes, p)));
  lines.push(make("h-opex", "Operating expenses", "heading", "expense", 0, null, null));
  emit(opex, "expense");
  lines.push(make("total_opex", "Total operating expenses", "subtotal", "expense", total(opex, a)!, total(opex, b), total(opex, p)));
  const noiOf = (m: Map<string, number> | null) => (m === null ? null : total(revenueCodes, m)! - total(opex, m)!);
  lines.push(make("noi", "Net operating income", "total", "revenue", noiOf(a)!, noiOf(b), noiOf(p)));
  if (capital.length || nonOp.length) {
    lines.push(make("h-below", "Below NOI (not included in NOI)", "heading", "expense", 0, null, null));
    emit(capital, "expense");
    emit(nonOp, "expense");
  }
  return lines;
}
