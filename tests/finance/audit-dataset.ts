/**
 * Independent financial audit dataset (Phase 4).
 *
 * A small FICTIONAL portfolio, "Audit Test Holdings (fictional)", with one
 * property per asset class. Every expected figure below was computed by hand
 * and is written as a literal, with its derivation in a comment. The tests
 * compare the application's SQL views (scripts/verify-db.mjs) and its
 * TypeScript calculations (tests/finance/audit.test.ts) against these literals;
 * nothing here is computed by application code.
 *
 * Covered: NOI = operating revenue - operating expenses; contra revenue
 * (vacancy, loss to lease, concessions, bad debt) stored negative; a negative
 * expense (credit); a month with negative NOI; capital excluded from NOI; a
 * property-month with no actuals (missing data, not zero); physical occupancy
 * by units and by square feet; economic occupancy; rent per unit and per SF;
 * approved vs draft budgets; budget variance and favourability; portfolio and
 * asset-class aggregation; same-store year-over-year with an unmatched month.
 *
 * Plain data only (no imports), so Node can load it from the DB harness.
 */

export const AUDIT_ORG = { name: "Audit Test Holdings (fictional)", slug: "audit-test-holdings" };
export const WINDOW = ["2026-05-01", "2026-06-01"];
export const AS_OF_DATE = "2026-06-30";

export const PROPERTIES = [
  { key: "MF", code: "AUD-MF", name: "Audit Apartments (fictional)", assetClass: "multifamily" },
  { key: "RT", code: "AUD-RT", name: "Audit Plaza (fictional)", assetClass: "retail" },
  { key: "OF", code: "AUD-OF", name: "Audit Tower (fictional)", assetClass: "office" },
] as const;

/** GL postings by default chart account number. Several rows for one account and month are summed. */
export const POSTINGS: Array<{ property: "MF" | "RT" | "OF"; period: string; account: string; amount: string }> = [
  // Audit Apartments, May 2026
  { property: "MF", period: "2026-05-01", account: "4000", amount: "6000.00" },   // GPR
  { property: "MF", period: "2026-05-01", account: "4020", amount: "-1500.00" },  // vacancy (contra)
  { property: "MF", period: "2026-05-01", account: "4030", amount: "-100.00" },   // concessions (contra)
  { property: "MF", period: "2026-05-01", account: "4040", amount: "-50.25" },    // bad debt (contra)
  { property: "MF", period: "2026-05-01", account: "4300", amount: "210.10" },    // other income
  { property: "MF", period: "2026-05-01", account: "6100", amount: "800.00" },    // repairs
  { property: "MF", period: "2026-05-01", account: "6200", amount: "450.45" },    // utilities
  { property: "MF", period: "2026-05-01", account: "6400", amount: "300.00" },    // management fee
  { property: "MF", period: "2026-05-01", account: "7100", amount: "5000.00" },   // capex: below NOI
  // Audit Apartments, June 2026
  { property: "MF", period: "2026-06-01", account: "4000", amount: "6000.00" },
  { property: "MF", period: "2026-06-01", account: "4020", amount: "-1500.00" },
  { property: "MF", period: "2026-06-01", account: "4300", amount: "189.90" },
  { property: "MF", period: "2026-06-01", account: "6100", amount: "1200.00" },
  { property: "MF", period: "2026-06-01", account: "6100", amount: "-200.00" },   // vendor credit: negative expense
  { property: "MF", period: "2026-06-01", account: "6200", amount: "520.55" },
  { property: "MF", period: "2026-06-01", account: "6400", amount: "300.00" },
  // Audit Plaza, May 2026 (June has NO actuals: missing, not zero)
  { property: "RT", period: "2026-05-01", account: "4000", amount: "20000.00" },
  { property: "RT", period: "2026-05-01", account: "4020", amount: "-8000.00" },
  { property: "RT", period: "2026-05-01", account: "4100", amount: "3000.33" },   // recoveries
  { property: "RT", period: "2026-05-01", account: "4150", amount: "1000.00" },   // percentage rent
  { property: "RT", period: "2026-05-01", account: "6150", amount: "900.00" },
  { property: "RT", period: "2026-05-01", account: "6300", amount: "4000.00" },
  { property: "RT", period: "2026-05-01", account: "6350", amount: "1333.33" },
  { property: "RT", period: "2026-05-01", account: "7200", amount: "50000.00" },  // TI: below NOI
  // Audit Tower, May 2026
  { property: "OF", period: "2026-05-01", account: "4000", amount: "56250.00" },
  { property: "OF", period: "2026-05-01", account: "4100", amount: "5000.00" },
  { property: "OF", period: "2026-05-01", account: "6010", amount: "7500.00" },
  { property: "OF", period: "2026-05-01", account: "6200", amount: "6250.75" },
  { property: "OF", period: "2026-05-01", account: "6300", amount: "9000.00" },
  // Audit Tower, June 2026: a one-off leasing campaign makes NOI negative
  { property: "OF", period: "2026-06-01", account: "4000", amount: "56250.00" },
  { property: "OF", period: "2026-06-01", account: "4010", amount: "-1250.00" },  // loss to lease (contra)
  { property: "OF", period: "2026-06-01", account: "4100", amount: "5000.00" },
  { property: "OF", period: "2026-06-01", account: "6010", amount: "7500.00" },
  { property: "OF", period: "2026-06-01", account: "6200", amount: "7000.00" },
  { property: "OF", period: "2026-06-01", account: "6300", amount: "9000.00" },
  { property: "OF", period: "2026-06-01", account: "6600", amount: "70000.00" },
  // Prior year: Audit Apartments May and June 2025; Audit Tower June 2025 only
  { property: "MF", period: "2025-05-01", account: "4000", amount: "5800.00" },
  { property: "MF", period: "2025-05-01", account: "4020", amount: "-1160.00" },
  { property: "MF", period: "2025-05-01", account: "6100", amount: "700.00" },
  { property: "MF", period: "2025-06-01", account: "4000", amount: "5800.00" },
  { property: "MF", period: "2025-06-01", account: "4020", amount: "-580.00" },
  { property: "MF", period: "2025-06-01", account: "6100", amount: "650.00" },
  { property: "OF", period: "2025-06-01", account: "4000", amount: "50000.00" },
  { property: "OF", period: "2025-06-01", account: "6010", amount: "7000.00" },
];

/** FY2026 budget lines for Audit Apartments (approved) and Audit Plaza (left in draft). */
export const BUDGETS = [
  {
    property: "MF" as const, version: "FY2026 Approved", approve: true,
    lines: ["2026-05-01", "2026-06-01"].flatMap((period) => [
      { period, account: "4000", amount: "6100.00" },
      { period, account: "4020", amount: "-1220.00" },
      { period, account: "6100", amount: "900.00" },
      { period, account: "6200", amount: "500.00" },
      { period, account: "6400", amount: "300.00" },
    ]),
  },
  {
    property: "RT" as const, version: "FY2026 Draft", approve: false,
    lines: [{ period: "2026-05-01", account: "4000", amount: "99999.00" }],
  },
];

/**
 * Expected rows of v_property_monthly_financials (hand computed).
 * total_revenue = gpr + vacancy + adjustments + other; noi = total_revenue - opex.
 */
export const EXPECTED_MONTHLY: Record<string, {
  gpr: string; vacancy: string; adjustments: string; other: string; revenue: string; opex: string; noi: string; capital: string;
}> = {
  // 6000 - 1500 - (100 + 50.25) + 210.10 = 4559.85; opex 800 + 450.45 + 300 = 1550.45; NOI 3009.40
  "MF|2026-05-01": { gpr: "6000.00", vacancy: "-1500.00", adjustments: "-150.25", other: "210.10", revenue: "4559.85", opex: "1550.45", noi: "3009.40", capital: "5000.00" },
  // 6000 - 1500 + 189.90 = 4689.90; opex 1200 - 200 + 520.55 + 300 = 1820.55; NOI 2869.35
  "MF|2026-06-01": { gpr: "6000.00", vacancy: "-1500.00", adjustments: "0.00", other: "189.90", revenue: "4689.90", opex: "1820.55", noi: "2869.35", capital: "0.00" },
  // 20000 - 8000 + 3000.33 + 1000 = 16000.33; opex 900 + 4000 + 1333.33 = 6233.33; NOI 9767.00
  "RT|2026-05-01": { gpr: "20000.00", vacancy: "-8000.00", adjustments: "0.00", other: "4000.33", revenue: "16000.33", opex: "6233.33", noi: "9767.00", capital: "50000.00" },
  // 56250 + 5000 = 61250; opex 7500 + 6250.75 + 9000 = 22750.75; NOI 38499.25
  "OF|2026-05-01": { gpr: "56250.00", vacancy: "0.00", adjustments: "0.00", other: "5000.00", revenue: "61250.00", opex: "22750.75", noi: "38499.25", capital: "0.00" },
  // 56250 - 1250 + 5000 = 60000; opex 7500 + 7000 + 9000 + 70000 = 93500; NOI -33500.00
  "OF|2026-06-01": { gpr: "56250.00", vacancy: "0.00", adjustments: "-1250.00", other: "5000.00", revenue: "60000.00", opex: "93500.00", noi: "-33500.00", capital: "0.00" },
  // 5800 - 1160 = 4640; opex 700; NOI 3940
  "MF|2025-05-01": { gpr: "5800.00", vacancy: "-1160.00", adjustments: "0.00", other: "0.00", revenue: "4640.00", opex: "700.00", noi: "3940.00", capital: "0.00" },
  // 5800 - 580 = 5220; opex 650; NOI 4570
  "MF|2025-06-01": { gpr: "5800.00", vacancy: "-580.00", adjustments: "0.00", other: "0.00", revenue: "5220.00", opex: "650.00", noi: "4570.00", capital: "0.00" },
  // 50000; opex 7000; NOI 43000
  "OF|2025-06-01": { gpr: "50000.00", vacancy: "0.00", adjustments: "0.00", other: "0.00", revenue: "50000.00", opex: "7000.00", noi: "43000.00", capital: "0.00" },
};
/** Audit Plaza has no June 2026 actuals: the view must not return a row for it. */
export const MISSING_MONTHS = ["RT|2026-06-01"];

/** Expected v_property_monthly_budget rows (approved budget only; the draft is ignored). */
export const EXPECTED_MONTHLY_BUDGET: Record<string, { revenue: string; opex: string; noi: string }> = {
  // 6100 - 1220 = 4880; opex 900 + 500 + 300 = 1700; NOI 3180
  "MF|2026-05-01": { revenue: "4880.00", opex: "1700.00", noi: "3180.00" },
  "MF|2026-06-01": { revenue: "4880.00", opex: "1700.00", noi: "3180.00" },
};

/** Expected roll-ups over WINDOW (May-June 2026), in dollars. */
export const EXPECTED_TOTALS = {
  /** MF 2 + RT 1 + OF 2 property-months. */
  months: 5,
  // 6000 + 6000 + 20000 + 56250 + 56250
  grossPotentialRent: 144_500.0,
  // -1500 - 1500 - 8000
  vacancyLoss: -11_000.0,
  // -150.25 - 1250
  rentAdjustments: -1_400.25,
  // 144500 - 11000 - 1400.25
  rentalRevenue: 132_099.75,
  // 210.10 + 189.90 + 4000.33 + 5000 + 5000
  otherIncome: 14_400.33,
  // 4559.85 + 4689.90 + 16000.33 + 61250 + 60000
  totalRevenue: 146_500.08,
  // 1550.45 + 1820.55 + 6233.33 + 22750.75 + 93500
  operatingExpenses: 125_855.08,
  // 146500.08 - 125855.08 (= 3009.40 + 2869.35 + 9767 + 38499.25 - 33500)
  noi: 20_645.0,
  // 5000 + 50000, reported below NOI
  capital: 55_000.0,
  // 132099.75 / 144500 = 0.914185121107...
  economicOccupancy6dp: 0.914185,
};

export const EXPECTED_BY_ASSET_CLASS = {
  // revenue 4559.85 + 4689.90; opex 1550.45 + 1820.55; rental 12000 - 3000 - 150.25 = 8849.75; 8849.75 / 12000
  multifamily: { months: 2, totalRevenue: 9_249.75, operatingExpenses: 3_371.0, noi: 5_878.75, economicOccupancy6dp: 0.737479 },
  // one month only; rental 12000 / 20000
  retail: { months: 1, totalRevenue: 16_000.33, operatingExpenses: 6_233.33, noi: 9_767.0, economicOccupancy6dp: 0.6 },
  // rental 56250 + 55000 = 111250; GPR 112500; 111250 / 112500 = 0.98888...
  office: { months: 2, totalRevenue: 121_250.0, operatingExpenses: 116_250.75, noi: 4_999.25, economicOccupancy6dp: 0.988889 },
};

/**
 * Same-store year-over-year over WINDOW. Matched: MF May, MF June, OF June
 * (RT May and OF May have no prior-year month). Current matched revenue
 * 4559.85 + 4689.90 + 60000 = 69249.75; opex 1550.45 + 1820.55 + 93500 =
 * 96871.00; NOI -27621.25. Prior: revenue 4640 + 5220 + 50000 = 59860; opex
 * 700 + 650 + 7000 = 8350; NOI 51510.
 * NOI change (-27621.25 - 51510) / 51510 = -79131.25 / 51510 = -1.5362308...
 * (51510 x 1.536 = 79119.36; 11.89 / 51510 = 0.0002308); revenue change
 * 9389.75 / 59860 = 0.1568618...
 * (Comparing the full window's NOI 20645 with all prior rows, 51510, would
 * be wrong: it mixes property-months that have no counterpart.)
 */
export const EXPECTED_SAME_STORE = {
  matchedMonths: 3,
  currentMonths: 5,
  current: { totalRevenue: 69_249.75, operatingExpenses: 96_871.0, noi: -27_621.25 },
  prior: { totalRevenue: 59_860.0, operatingExpenses: 8_350.0, noi: 51_510.0 },
  noiChange6dp: -1.536231,
  revenueChange6dp: 0.156862,
};

/**
 * Budget vs actual (approved budgets only; MF May-June).
 * NOI 5878.75 - 6360 = -481.25 (unfavourable), -481.25 / 6360 = -0.0756682...
 * Opex 3371 - 3400 = -29.00 (favourable: below budget), -29 / 3400 = -0.0085294...
 * Revenue 9249.75 - 9760 = -510.25 (unfavourable).
 */
export const EXPECTED_BUDGET = {
  budgetedMonths: 2,
  actualMonths: 5,
  actual: { totalRevenue: 9_249.75, operatingExpenses: 3_371.0, noi: 5_878.75 },
  budget: { totalRevenue: 9_760.0, operatingExpenses: 3_400.0, noi: 6_360.0 },
  noiVariance: { amount: -481.25, pct6dp: -0.075668, favourable: false },
  opexVariance: { amount: -29.0, pct6dp: -0.008529, favourable: true },
  revenueVariance: { amount: -510.25, favourable: false },
};

/** Units and leases on AS_OF_DATE for physical occupancy and rent metrics. */
export const UNITS = [
  { id: "mf-1", propertyId: "MF", rentableSf: 900, marketRent: 1500, status: "occupied" },
  { id: "mf-2", propertyId: "MF", rentableSf: 900, marketRent: 1500, status: "occupied" },
  { id: "mf-3", propertyId: "MF", rentableSf: 900, marketRent: 1500, status: "occupied" },
  { id: "mf-4", propertyId: "MF", rentableSf: 900, marketRent: 1500, status: "vacant" },
  { id: "rt-1", propertyId: "RT", rentableSf: 6000, marketRent: null, status: "occupied" },
  { id: "rt-2", propertyId: "RT", rentableSf: 4000, marketRent: null, status: "vacant" },
  { id: "of-1", propertyId: "OF", rentableSf: 10000, marketRent: null, status: "occupied" },
  { id: "of-2", propertyId: "OF", rentableSf: 15000, marketRent: null, status: "occupied" },
];

const lease = (id: string, propertyId: string, unit: string, rent: number, startDate: string, endDate: string | null, status: "active" | "expired" = "active") => ({
  id, propertyId, tenantId: `t-${id}`, unitIds: [unit], status, startDate, endDate, moveOutDate: null,
  baseRentMonthly: rent, escalationPct: null, isRenewal: false, tiAllowance: null, leasingCommission: null,
});

export const LEASES = [
  lease("l-mf-1", "MF", "mf-1", 1450, "2026-01-01", "2026-12-31"),
  lease("l-mf-2", "MF", "mf-2", 1500, "2025-08-01", "2026-07-31"),
  lease("l-mf-3", "MF", "mf-3", 1525.5, "2026-03-01", "2027-02-28"),
  // Ended before the as-of date: mf-4 is vacant.
  lease("l-mf-4", "MF", "mf-4", 1400, "2025-01-01", "2025-12-31", "expired"),
  lease("l-rt-1", "RT", "rt-1", 12000, "2024-01-01", "2033-12-31"),
  lease("l-of-1", "OF", "of-1", 25000, "2023-07-01", "2030-06-30"),
  lease("l-of-2", "OF", "of-2", 31250, "2025-01-01", "2034-12-31"),
];

export const EXPECTED_OCCUPANCY = {
  // 3 of 4 units leased on 2026-06-30
  MF: { basis: "units", occupied: 3, total: 4, physical: 0.75, contractRentMonthly: 4475.5, avgRentPerUnit6dp: 1491.833333 },
  // 6000 of 10000 SF; annual rent per occupied SF 12000 * 12 / 6000 = 24.00
  RT: { basis: "sf", occupied: 6000, total: 10000, physical: 0.6, contractRentMonthly: 12000, rentPerSf: 24 },
  // 25000 of 25000 SF; (25000 + 31250) * 12 / 25000 = 27.00
  OF: { basis: "sf", occupied: 25000, total: 25000, physical: 1, contractRentMonthly: 56250, rentPerSf: 27 },
  // Portfolio: units and square feet are never mixed.
  portfolioUnits: { occupied: 3, total: 4, value: 0.75 },
  // (6000 + 25000) / (10000 + 25000) = 0.885714...
  portfolioSf: { occupied: 31000, total: 35000, value6dp: 0.885714 },
};
