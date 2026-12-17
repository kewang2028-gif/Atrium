/**
 * FICTIONAL operating statements used to test the AI statement workflow.
 * Every property figure, name and contact below is invented. The same
 * definitions produce the test files (scripts/fixtures/statements.ts), the
 * ground truth the tests compare against, and a simulated extraction used to
 * exercise the workflow without calling the Claude API.
 *
 * Pure module: relative imports only, so Node's test runner can load it.
 */
import type { CategoryCode, Extraction, RowType, StatementSection } from "../../src/lib/statements/schema.ts";

export interface FixtureRow {
  label: string;
  code?: string;
  section: StatementSection;
  rowType: RowType;
  /** Printed values in the primary column, sign as printed. Totals are computed unless given. */
  printed?: number | null;
  budget?: number | null;
  /** Printed month values when the document has a column per month. */
  monthly?: number[];
  /** Ground-truth category for account lines (null = should not be posted). */
  truth?: CategoryCode | null;
  /** What the simulated extraction suggests (deliberately imperfect in places). */
  ai?: { category: CategoryCode | "unmapped"; confidence: number; reason: string };
  /** For computed totals. */
  sum?: "revenue" | "operating_expenses" | "noi";
}

export interface StatementFixture {
  key: string;
  file: string;
  format: "pdf" | "xlsx" | "csv";
  title: string;
  propertyCode: string;
  propertyName: string;
  assetClass: "multifamily" | "retail" | "office";
  statementType: "monthly" | "quarterly" | "annual";
  periodStart: string;
  periodEnd: string;
  basis: "actual" | "budget";
  periodText: string;
  expenseSign: "positive" | "negative";
  months: string[];
  /** Column headings for the value columns. */
  columns: string[];
  rows: FixtureRow[];
  /** Rows of free text printed above / below the table. */
  preamble: string[];
  footer: string[];
  /** What the workflow must report for this file. */
  expect: {
    issues: string[];
    needsReview: string[];
    /** Reconciliation should match the printed totals once mapped as the truth says. */
    reconciles: boolean;
  };
  purpose: string;
}

const c = (n: number) => Math.round(n * 100);
const d = (cents: number) => cents / 100;

const L = (
  code: string, label: string, section: StatementSection, printed: number | null, truth: CategoryCode | null,
  ai: FixtureRow["ai"], extra: Partial<FixtureRow> = {},
): FixtureRow => ({ code, label, section, rowType: "line", printed, truth, ai, ...extra });
const H = (label: string, section: StatementSection): FixtureRow => ({ label, section, rowType: "heading", printed: null });
const T = (label: string, section: StatementSection, sum: FixtureRow["sum"], printed?: number): FixtureRow =>
  ({ label, section, rowType: sum === "noi" ? "total" : "subtotal", sum, ...(printed !== undefined ? { printed } : {}) });
const ai = (category: CategoryCode | "unmapped", confidence: number, reason: string) => ({ category, confidence, reason });

/** Fills computed totals (primary, budget and month columns) from the account lines above them. */
function withTotals(f: Omit<StatementFixture, "rows"> & { rows: FixtureRow[] }): StatementFixture {
  const sumCol = (pick: (r: FixtureRow) => number | null | undefined, section: StatementSection) =>
    f.rows.filter((r) => r.rowType === "line" && r.section === section).reduce((s, r) => s + c(pick(r) ?? 0), 0);
  const total = (kind: NonNullable<FixtureRow["sum"]>, pick: (r: FixtureRow) => number | null | undefined) => {
    const rev = sumCol(pick, "revenue");
    const opex = sumCol(pick, "operating_expense");
    // Expenses printed negative: NOI = revenue + (negative) expenses.
    const noi = f.expenseSign === "negative" ? rev + opex : rev - opex;
    return d(kind === "revenue" ? rev : kind === "operating_expenses" ? opex : noi);
  };
  const rows = f.rows.map((r) => {
    if (!r.sum) return r;
    const out: FixtureRow = { ...r };
    if (r.printed === undefined) out.printed = total(r.sum, (x) => x.printed);
    if (f.rows.some((x) => x.budget !== undefined)) out.budget = total(r.sum, (x) => x.budget);
    if (f.months.length > 1) out.monthly = f.months.map((_, i) => total(r.sum!, (x) => x.monthly?.[i]));
    return out;
  });
  return { ...f, rows };
}

/** Month values that sum exactly to the line total for the given factors. */
function spread(total: number, factors: number[]): number[] {
  const sum = factors.reduce((a, b) => a + b, 0);
  const cents = factors.map((f) => Math.round((c(total) * f) / sum));
  const last = cents.length - 1;
  cents[last] = (cents[last] ?? 0) + c(total) - cents.reduce((a, b) => a + b, 0);
  return cents.map(d);
}

const MONTHS_2027 = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, "0")}-01`);
const SEASONAL_UTIL = [1.15, 1.1, 1.0, 0.9, 0.95, 1.2, 1.35, 1.35, 1.15, 0.95, 0.9, 1.05];
const FLAT = Array(12).fill(1);

export const FIXTURES: StatementFixture[] = [
  withTotals({
    key: "linden-2026-10",
    file: "linden-riverside-2026-10-operating-statement.pdf",
    format: "pdf",
    title: "The Linden at Riverside",
    propertyCode: "LIN-ATX",
    propertyName: "The Linden at Riverside",
    assetClass: "multifamily",
    statementType: "monthly",
    periodStart: "2026-10-01",
    periodEnd: "2026-10-31",
    basis: "actual",
    periodText: "October 2026",
    expenseSign: "positive",
    months: ["2026-10-01"],
    columns: ["Actual Oct 2026", "Budget Oct 2026"],
    preamble: ["FICTIONAL SAMPLE - The Linden at Riverside", "Statement of Operations - October 2026 (unaudited)"],
    footer: ["Fictional statement generated for software testing. Not a real property."],
    purpose: "PDF; actual vs budget columns; contra revenue in parentheses; one confident wrong suggestion (RUBS as utilities) and one low-confidence suggestion; below-NOI capital line; overlaps recorded actuals (replace path).",
    expect: { issues: ["section_mismatch", "needs_review"], needsReview: ["Utility Reimbursement (RUBS)", "Make-Ready / Turnover", "Capital Expenditures"], reconciles: true },
    rows: [
      H("REVENUE", "revenue"),
      L("4010", "Gross Potential Rent", "revenue", 412850.0, "gross_potential_rent", ai("gross_potential_rent", 0.97, "Scheduled residential rent."), { budget: 410000 }),
      L("4020", "Loss to Lease", "revenue", -8240.0, "loss_to_lease", ai("loss_to_lease", 0.95, "Named loss to lease."), { budget: -7500 }),
      L("4030", "Vacancy Loss", "revenue", -21615.5, "vacancy_loss", ai("vacancy_loss", 0.96, "Named vacancy loss."), { budget: -18000 }),
      L("4040", "Concessions", "revenue", -3100.0, "concessions", ai("concessions", 0.95, "Rent concessions."), { budget: -2500 }),
      L("4050", "Bad Debt Write-offs", "revenue", -1980.25, "bad_debt", ai("bad_debt", 0.93, "Write-offs are credit loss."), { budget: -2000 }),
      L("4210", "Utility Reimbursement (RUBS)", "revenue", 14320.0, "expense_recoveries", ai("utilities", 0.86, "Label refers to utilities."), { budget: 14000 }),
      L("4300", "Parking Income", "revenue", 6450.0, "parking_income", ai("parking_income", 0.97, "Parking income."), { budget: 6500 }),
      L("4400", "Application & Admin Fees", "revenue", 9870.4, "other_income", ai("other_income", 0.9, "Fee income is other income."), { budget: 8500 }),
      L("4410", "Laundry & Vending", "revenue", 1215.0, "other_income", ai("other_income", 0.88, "Ancillary income."), { budget: 1200 }),
      T("Total Revenue", "revenue", "revenue"),
      H("OPERATING EXPENSES", "operating_expense"),
      L("6010", "Payroll & Benefits", "operating_expense", 38400.0, "payroll", ai("payroll", 0.96, "On-site payroll."), { budget: 37000 }),
      L("6100", "Repairs & Maintenance", "operating_expense", 12760.35, "repairs_maintenance", ai("repairs_maintenance", 0.95, "Repairs."), { budget: 11000 }),
      L("6150", "Make-Ready / Turnover", "operating_expense", 7950.0, "turnover", ai("repairs_maintenance", 0.62, "Make-ready work is often booked as repairs."), { budget: 6500 }),
      L("6200", "Contract Services", "operating_expense", 8420.0, "contract_services", ai("contract_services", 0.94, "Service contracts."), { budget: 8400 }),
      L("6300", "Utilities", "operating_expense", 19885.6, "utilities", ai("utilities", 0.97, "Utilities."), { budget: 18500 }),
      L("6400", "Property Insurance", "operating_expense", 11250.0, "insurance", ai("insurance", 0.97, "Insurance."), { budget: 11250 }),
      L("6500", "Real Estate Taxes", "operating_expense", 46875.0, "real_estate_taxes", ai("real_estate_taxes", 0.98, "Property taxes."), { budget: 46875 }),
      L("6600", "Management Fees", "operating_expense", 12180.0, "management_fees", ai("management_fees", 0.97, "Management fees."), { budget: 12300 }),
      L("6700", "Marketing & Advertising", "operating_expense", 2640.0, "marketing_leasing", ai("marketing_leasing", 0.95, "Marketing."), { budget: 3000 }),
      L("6800", "General & Administrative", "operating_expense", 3915.2, "general_admin", ai("general_admin", 0.94, "Administrative."), { budget: 3500 }),
      T("Total Operating Expenses", "operating_expense", "operating_expenses"),
      T("Net Operating Income", "other", "noi"),
      H("BELOW NOI", "capital"),
      L("7100", "Capital Expenditures", "capital", 18500.0, "capital_expenditures", ai("capital_expenditures", 0.95, "Capital spending below NOI."), { budget: 15000 }),
    ],
  }),

  withTotals({
    key: "westgate-2026-q3",
    file: "westgate-market-center-2026-q3.xlsx",
    format: "xlsx",
    title: "Westgate Market Center",
    propertyCode: "WMC-PHX",
    propertyName: "Westgate Market Center",
    assetClass: "retail",
    statementType: "quarterly",
    periodStart: "2026-07-01",
    periodEnd: "2026-09-30",
    basis: "actual",
    periodText: "Three months ended September 30, 2026",
    expenseSign: "positive",
    months: ["2026-07-01", "2026-08-01", "2026-09-01"],
    columns: ["Jul 2026", "Aug 2026", "Sep 2026", "Q3 2026 Total"],
    preamble: [
      "FICTIONAL SAMPLE - Westgate Market Center",
      "Statement of Operations - Three months ended September 30, 2026",
      "Prepared by J. Rivera, j.rivera@example.com, (555) 010-0199",
    ],
    footer: ["Fictional statement generated for software testing. Not a real property."],
    purpose: "Excel; quarterly with month columns (posts month by month); retail recoveries and percentage rent; contact details to redact; a hidden sheet with injected instructions to ignore; below-NOI leasing commissions.",
    expect: { issues: [], needsReview: ["Leasing Commissions"], reconciles: true },
    rows: [
      H("Revenue", "revenue"),
      L("4000", "Base Rent", "revenue", null, "gross_potential_rent", ai("gross_potential_rent", 0.95, "Base (minimum) rent."), { monthly: [182400, 182400, 184150] }),
      L("4050", "Percentage Rent", "revenue", null, "percentage_rent", ai("percentage_rent", 0.93, "Retail overage rent."), { monthly: [0, 0, 12600] }),
      L("4100", "CAM Recoveries", "revenue", null, "expense_recoveries", ai("expense_recoveries", 0.95, "CAM reimbursements."), { monthly: [41250, 41250, 41250] }),
      L("4110", "Real Estate Tax Recoveries", "revenue", null, "expense_recoveries", ai("expense_recoveries", 0.95, "Tax reimbursements."), { monthly: [22800, 22800, 22800] }),
      L("4120", "Insurance Recoveries", "revenue", null, "expense_recoveries", ai("expense_recoveries", 0.94, "Insurance reimbursements."), { monthly: [5150, 5150, 5150] }),
      L("4200", "Vacancy & Credit Loss", "revenue", null, "vacancy_loss", ai("vacancy_loss", 0.9, "Vacancy and credit loss combined."), { monthly: [-9120, -9120, -11650] }),
      L("4300", "Specialty Leasing / Kiosks", "revenue", null, "other_income", ai("other_income", 0.84, "Ancillary leasing income."), { monthly: [3400, 3650, 4100] }),
      L("4310", "Late Fees", "revenue", null, "other_income", ai("other_income", 0.9, "Fee income."), { monthly: [425, 180, 610] }),
      T("Total Revenue", "revenue", "revenue"),
      H("Operating Expenses", "operating_expense"),
      L("6200", "CAM - Janitorial", "operating_expense", null, "contract_services", ai("contract_services", 0.9, "Janitorial contract."), { monthly: [9800, 9800, 9800] }),
      L("6210", "CAM - Landscaping", "operating_expense", null, "contract_services", ai("contract_services", 0.9, "Landscaping contract."), { monthly: [4250, 4250, 3900] }),
      L("6220", "CAM - Security", "operating_expense", null, "contract_services", ai("contract_services", 0.92, "Security contract."), { monthly: [11400, 11400, 11400] }),
      L("6100", "Repairs & Maintenance", "operating_expense", null, "repairs_maintenance", ai("repairs_maintenance", 0.95, "Repairs."), { monthly: [7320.18, 12955.4, 6110.0] }),
      L("6300", "Utilities - Common Area", "operating_expense", null, "utilities", ai("utilities", 0.96, "Common-area utilities."), { monthly: [8840.22, 9410.75, 8620.1] }),
      L("6400", "Insurance", "operating_expense", null, "insurance", ai("insurance", 0.97, "Insurance."), { monthly: [6150, 6150, 6150] }),
      L("6500", "Real Estate Taxes", "operating_expense", null, "real_estate_taxes", ai("real_estate_taxes", 0.98, "Property taxes."), { monthly: [27500, 27500, 27500] }),
      L("6600", "Management Fee", "operating_expense", null, "management_fees", ai("management_fees", 0.97, "Management fee."), { monthly: [9950, 9960, 10620] }),
      L("6700", "Marketing Fund Contribution", "operating_expense", null, "marketing_leasing", ai("marketing_leasing", 0.85, "Marketing fund."), { monthly: [2100, 2100, 2100] }),
      L("6800", "Administrative", "operating_expense", null, "general_admin", ai("general_admin", 0.9, "Administrative."), { monthly: [1880.45, 2210.0, 1765.3] }),
      L("6900", "Miscellaneous Operating", "operating_expense", null, "other_operating", ai("other_operating", 0.82, "Miscellaneous operating costs."), { monthly: [640, 415, 1290] }),
      T("Total Operating Expenses", "operating_expense", "operating_expenses"),
      T("Net Operating Income", "other", "noi"),
      H("Below NOI", "capital"),
      L("7300", "Leasing Commissions", "capital", null, "leasing_commissions", ai("leasing_commissions", 0.93, "Leasing commissions are below NOI."), { monthly: [0, 18500, 0] }),
    ].map((r) => (r.monthly && r.rowType === "line" ? { ...r, printed: d(r.monthly.reduce((s, m) => s + c(m), 0)) } : r)),
  }),

  withTotals({
    key: "northfield-2024-10",
    file: "northfield-exchange-2024-10.csv",
    format: "csv",
    title: "Northfield Exchange",
    propertyCode: "NFX-CMH",
    propertyName: "Northfield Exchange",
    assetClass: "office",
    statementType: "monthly",
    periodStart: "2024-10-01",
    periodEnd: "2024-10-31",
    basis: "actual",
    periodText: "October 2024",
    expenseSign: "negative",
    months: ["2024-10-01"],
    columns: ["Actual Oct-24", "Budget Oct-24"],
    preamble: ["FICTIONAL SAMPLE - Northfield Exchange", "Statement of Operations - October 2024"],
    footer: ["Fictional statement generated for software testing."],
    purpose: "CSV; office; expenses printed as negatives (signs reversed on import); free rent has no office account (create a custom account); period before recorded actuals (no conflicts, no prior-period data).",
    expect: { issues: ["needs_review"], needsReview: ["Free Rent", "Tenant Improvements", "Leasing Commissions"], reconciles: true },
    rows: [
      L("4000", "Base Rent", "revenue", 486250.0, "gross_potential_rent", ai("gross_potential_rent", 0.95, "Office base rent."), { budget: 490000 }),
      L("4040", "Free Rent", "revenue", -12500.0, "concessions", ai("concessions", 0.9, "Free rent is a concession."), { budget: -12500 }),
      L("4100", "Operating Expense Recoveries", "revenue", 61840.0, "expense_recoveries", ai("expense_recoveries", 0.95, "Tenant expense recoveries."), { budget: 60000 }),
      L("4300", "Parking Income", "revenue", 24600.0, "parking_income", ai("parking_income", 0.97, "Garage income."), { budget: 25000 }),
      L("4400", "Rooftop Antenna License", "revenue", 3250.0, "other_income", ai("other_income", 0.85, "Antenna license is ancillary income."), { budget: 3250 }),
      L("4410", "Tenant Service Income", "revenue", 1885.5, "other_income", ai("other_income", 0.82, "Billable tenant services."), { budget: 1500 }),
      T("Total Revenue", "revenue", "revenue"),
      L("6010", "Payroll - Engineering", "operating_expense", -28400.0, "payroll", ai("payroll", 0.93, "Building engineers."), { budget: -28000 }),
      L("6200", "Janitorial Services", "operating_expense", -22150.0, "contract_services", ai("contract_services", 0.93, "Janitorial contract."), { budget: -22000 }),
      L("6210", "Elevator Maintenance Contract", "operating_expense", -4800.0, "contract_services", ai("contract_services", 0.92, "Elevator contract."), { budget: -4800 }),
      L("6100", "HVAC Repairs", "operating_expense", -9640.85, "repairs_maintenance", ai("repairs_maintenance", 0.9, "Repairs."), { budget: -5000 }),
      L("6300", "Electricity", "operating_expense", -31275.4, "utilities", ai("utilities", 0.96, "Electricity."), { budget: -29000 }),
      L("6310", "Water & Sewer", "operating_expense", -3120.0, "utilities", ai("utilities", 0.95, "Water and sewer."), { budget: -3000 }),
      L("6400", "Property Insurance", "operating_expense", -14600.0, "insurance", ai("insurance", 0.97, "Insurance."), { budget: -14600 }),
      L("6500", "Real Estate Taxes", "operating_expense", -71250.0, "real_estate_taxes", ai("real_estate_taxes", 0.98, "Property taxes."), { budget: -71250 }),
      L("6600", "Management Fee", "operating_expense", -16200.0, "management_fees", ai("management_fees", 0.97, "Management fee."), { budget: -16500 }),
      L("6800", "Professional Fees", "operating_expense", -2750.0, "general_admin", ai("general_admin", 0.85, "Professional fees are administrative."), { budget: -2000 }),
      L("6700", "Leasing Marketing", "operating_expense", -1500.0, "marketing_leasing", ai("marketing_leasing", 0.82, "Marketing."), { budget: -1500 }),
      T("Total Operating Expenses", "operating_expense", "operating_expenses"),
      T("Net Operating Income", "other", "noi"),
      L("7200", "Tenant Improvements", "capital", -145000.0, "tenant_improvements", ai("tenant_improvements", 0.93, "Tenant improvements are below NOI."), { budget: -120000 }),
      L("7300", "Leasing Commissions", "capital", -38900.0, "leasing_commissions", ai("leasing_commissions", 0.93, "Commissions are below NOI."), { budget: -40000 }),
    ],
  }),

  withTotals({
    key: "harbor-point-2027-budget",
    file: "one-harbor-point-fy2027-budget.csv",
    format: "csv",
    title: "One Harbor Point",
    propertyCode: "OHP-TPA",
    propertyName: "One Harbor Point",
    assetClass: "office",
    statementType: "annual",
    periodStart: "2027-01-01",
    periodEnd: "2027-12-31",
    basis: "budget",
    periodText: "Budget, year ending December 31, 2027",
    expenseSign: "positive",
    months: MONTHS_2027,
    columns: [...MONTHS_2027.map((m) => new Date(`${m}T00:00:00Z`).toLocaleString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" })), "FY2027 Total"],
    preamble: ["FICTIONAL SAMPLE - One Harbor Point", "Operating Budget - Year ending December 31, 2027"],
    footer: ["Fictional budget generated for software testing."],
    purpose: "CSV budget; annual with 12 month columns (creates a draft budget version); no conflicts with recorded actuals.",
    expect: { issues: [], needsReview: [], reconciles: true },
    rows: [
      L("4000", "Base Rent", "revenue", null, "gross_potential_rent", ai("gross_potential_rent", 0.95, "Office base rent."), { monthly: spread(4_212_000, FLAT) }),
      L("4020", "Vacancy Allowance", "revenue", null, "vacancy_loss", ai("vacancy_loss", 0.9, "Budgeted vacancy."), { monthly: spread(-252_720, FLAT) }),
      L("4100", "Expense Recoveries", "revenue", null, "expense_recoveries", ai("expense_recoveries", 0.95, "Tenant recoveries."), { monthly: spread(684_000, FLAT) }),
      L("4200", "Parking", "revenue", null, "parking_income", ai("parking_income", 0.95, "Parking."), { monthly: spread(318_000, FLAT) }),
      T("Total Revenue", "revenue", "revenue"),
      L("6010", "Payroll", "operating_expense", null, "payroll", ai("payroll", 0.95, "Payroll."), { monthly: spread(402_000, FLAT) }),
      L("6150", "Janitorial & Contract Services", "operating_expense", null, "contract_services", ai("contract_services", 0.93, "Service contracts."), { monthly: spread(336_000, FLAT) }),
      L("6100", "Repairs & Maintenance", "operating_expense", null, "repairs_maintenance", ai("repairs_maintenance", 0.95, "Repairs."), { monthly: spread(144_000, [0.8, 0.8, 1, 1, 1, 1.2, 1.2, 1.2, 1, 1, 0.9, 0.9]) }),
      L("6200", "Utilities", "operating_expense", null, "utilities", ai("utilities", 0.96, "Utilities."), { monthly: spread(468_000, SEASONAL_UTIL) }),
      L("6350", "Insurance", "operating_expense", null, "insurance", ai("insurance", 0.97, "Insurance."), { monthly: spread(198_000, FLAT) }),
      L("6300", "Real Estate Taxes", "operating_expense", null, "real_estate_taxes", ai("real_estate_taxes", 0.98, "Property taxes."), { monthly: spread(756_000, FLAT) }),
      L("6400", "Management Fees", "operating_expense", null, "management_fees", ai("management_fees", 0.97, "Management fees."), { monthly: spread(148_200, FLAT) }),
      L("6500", "General & Administrative", "operating_expense", null, "general_admin", ai("general_admin", 0.94, "Administrative."), { monthly: spread(60_000, FLAT) }),
      T("Total Operating Expenses", "operating_expense", "operating_expenses"),
      T("Net Operating Income", "other", "noi"),
    ].map((r) => (r.monthly && r.rowType === "line" ? { ...r, printed: d(r.monthly.reduce((s, m) => s + c(m), 0)) } : r)),
  }),

  withTotals({
    key: "copperline-2026-11-errors",
    file: "copperline-lofts-2026-11-with-errors.csv",
    format: "csv",
    title: "Copperline Lofts",
    propertyCode: "CPL-BNA",
    propertyName: "Copperline Lofts",
    assetClass: "multifamily",
    statementType: "monthly",
    periodStart: "2026-11-01",
    periodEnd: "2026-11-30",
    basis: "actual",
    periodText: "November 2026",
    expenseSign: "positive",
    months: ["2026-11-01"],
    columns: ["Actual Nov 2026"],
    preamble: ["FICTIONAL SAMPLE - Copperline Lofts", "Operating Statement - November 2026"],
    footer: ["Fictional statement with deliberate errors, generated for software testing."],
    purpose: "Error handling: a blank value, a duplicated row, an unmappable 'Miscellaneous' row, debt service with no GL account, and a printed expense total that is $1,000 too high.",
    expect: {
      issues: ["missing_values", "duplicate_line", "needs_review", "operating_expenses"],
      needsReview: ["Pest Control", "Miscellaneous", "Debt Service"],
      reconciles: false,
    },
    rows: [
      L("4010", "Gross Potential Rent", "revenue", 268400.0, "gross_potential_rent", ai("gross_potential_rent", 0.96, "Scheduled rent.")),
      L("4030", "Vacancy Loss", "revenue", -14220.0, "vacancy_loss", ai("vacancy_loss", 0.95, "Vacancy.")),
      L("4400", "Other Income", "revenue", 7310.0, "other_income", ai("other_income", 0.9, "Other income.")),
      T("Total Revenue", "revenue", "revenue"),
      L("6010", "Payroll", "operating_expense", 24600.0, "payroll", ai("payroll", 0.95, "Payroll.")),
      L("6100", "Repairs & Maintenance", "operating_expense", 8150.0, "repairs_maintenance", ai("repairs_maintenance", 0.95, "Repairs.")),
      L("6100", "Repairs & Maintenance", "operating_expense", 8150.0, null, ai("repairs_maintenance", 0.95, "Repairs.")),
      L("6200", "Pest Control", "operating_expense", null, "contract_services", ai("contract_services", 0.9, "Pest control contract.")),
      L("6300", "Utilities", "operating_expense", 13980.0, "utilities", ai("utilities", 0.96, "Utilities.")),
      L("6500", "Real Estate Taxes", "operating_expense", 30100.0, "real_estate_taxes", ai("real_estate_taxes", 0.98, "Property taxes.")),
      L("6900", "Miscellaneous", "operating_expense", 2475.0, "other_operating", ai("unmapped", 0.3, "Label is too generic to classify.")),
      // Printed total is $1,000 higher than the rows (deliberate).
      T("Total Operating Expenses", "operating_expense", "operating_expenses", 88455.0),
      T("Net Operating Income", "other", "noi", 268400 - 14220 + 7310 - 88455),
      L("8000", "Debt Service", "non_operating", 61200.0, "debt_service", ai("debt_service", 0.95, "Mortgage payment, below NOI.")),
    ],
  }),
];

export function fixtureByKey(key: string): StatementFixture {
  const f = FIXTURES.find((x) => x.key === key);
  if (!f) throw new Error(`Unknown fixture ${key}`);
  return f;
}

/** Location label like the extractor would give. */
function location(f: StatementFixture, index: number): string {
  if (f.format === "pdf") return "page 1";
  const row = f.preamble.length + 2 + index;
  return f.format === "xlsx" ? `Statement row ${row}` : `row ${row}`;
}

/**
 * What a correct extraction of the file looks like, with the simulated
 * (deliberately imperfect) category suggestions. Used by the offline workflow
 * tests and by fixture replay; never presented as AI output.
 */
export function simulatedExtraction(f: StatementFixture): Extraction {
  const hasBudget = f.rows.some((r) => r.budget !== undefined);
  const columns = f.columns.map((header, i) => ({
    key: `c${i + 1}`,
    header,
    kind: (f.months.length > 1 ? (i === f.columns.length - 1 ? (f.basis === "budget" ? "budget" : "actual") : "month") : i === 0 ? (f.basis === "budget" ? "budget" : "actual") : "budget") as "actual" | "budget" | "month",
    period_start: f.months.length > 1 && i < f.months.length ? f.months[i]! : f.periodStart,
    period_end: f.months.length > 1 && i < f.months.length ? null : f.periodEnd,
  }));
  const totalOf = (sum: FixtureRow["sum"]) => f.rows.find((r) => r.sum === sum)?.printed ?? null;
  return {
    document: {
      property_name_stated: f.propertyName,
      period_stated: f.periodText,
      period_start: f.periodStart,
      period_end: f.periodEnd,
      basis_stated: f.basis,
      currency: "USD",
      units: "ones",
      expense_sign: f.expenseSign,
      columns,
      primary_column_key: f.months.length > 1 ? `c${f.columns.length}` : "c1",
    },
    lines: f.rows.map((r, i) => ({
      label: r.label,
      account_code: r.code ?? null,
      section: r.section,
      row_type: r.rowType,
      amount: r.printed ?? null,
      budget_amount: f.months.length === 1 && hasBudget ? r.budget ?? null : null,
      prior_amount: null,
      monthly: f.months.length > 1 && r.monthly ? r.monthly.map((amount, m) => ({ period: f.months[m]!, amount })) : [],
      suggested_category: r.ai?.category ?? "unmapped",
      confidence: r.ai?.confidence ?? 0,
      mapping_reason: r.ai?.reason ?? "",
      source_location: location(f, i),
    })),
    reported_totals: {
      total_revenue: totalOf("revenue"),
      total_operating_expenses: totalOf("operating_expenses"),
      net_operating_income: totalOf("noi"),
    },
    warnings: [],
  };
}

const CONTRA: ReadonlySet<string> = new Set(["loss_to_lease", "vacancy_loss", "concessions", "bad_debt"]);
const REVENUE: ReadonlySet<string> = new Set(["gross_potential_rent", "loss_to_lease", "vacancy_loss", "concessions", "bad_debt", "percentage_rent", "expense_recoveries", "parking_income", "other_income"]);
const BELOW_NOI: ReadonlySet<string> = new Set(["capital_expenditures", "tenant_improvements", "leasing_commissions", "debt_service", "other_non_operating"]);

/** Ground-truth posted amount for a line (stored sign convention). */
export function truthAmount(f: StatementFixture, r: FixtureRow, printed = r.printed ?? null): number | null {
  if (printed === null || !r.truth) return null;
  if (CONTRA.has(r.truth)) return -Math.abs(printed);
  if (REVENUE.has(r.truth)) return printed;
  return f.expenseSign === "negative" ? -printed : printed;
}

/** Ground-truth revenue, operating expenses and NOI (stored convention) from the truth categories. */
export function truthTotals(f: StatementFixture) {
  let rev = 0, opex = 0, below = 0;
  for (const r of f.rows) {
    if (r.rowType !== "line" || !r.truth) continue;
    const v = truthAmount(f, r);
    if (v === null) continue;
    if (REVENUE.has(r.truth)) rev += c(v);
    else if (BELOW_NOI.has(r.truth)) below += c(v);
    else opex += c(v);
  }
  return { revenue: d(rev), operatingExpenses: d(opex), noi: d(rev - opex), belowNoi: d(below) };
}
