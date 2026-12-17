/**
 * Financial accuracy audit: the application's TypeScript calculations against
 * the hand-computed literals in audit-dataset.ts. The SQL views are checked
 * against the same literals by scripts/verify-db.mjs (npm run db:verify), so
 * the chain GL postings -> monthly view rows -> portfolio figures is verified
 * end to end with independent numbers.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { consolidate, consolidateBy, sameStoreComparison } from "../../src/lib/finance/aggregate.ts";
import { scaleMoney, subtractMoney, sumMoney } from "../../src/lib/finance/money.ts";
import { occupancyOn, physicalOccupancy, rentMetrics, type LeaseRecord, type UnitRecord } from "../../src/lib/finance/metrics.ts";
import { economicOccupancy, noiFromParts, sumFinancials, variance, type MonthlyFinancials } from "../../src/lib/finance/statements.ts";
import {
  AS_OF_DATE, EXPECTED_BUDGET, EXPECTED_BY_ASSET_CLASS, EXPECTED_MONTHLY, EXPECTED_MONTHLY_BUDGET, EXPECTED_OCCUPANCY,
  EXPECTED_SAME_STORE, EXPECTED_TOTALS, LEASES, MISSING_MONTHS, POSTINGS, PROPERTIES, UNITS, WINDOW,
} from "./audit-dataset.ts";

const r6 = (n: number | null) => (n === null ? null : Math.round(n * 1e6) / 1e6);

/** The view rows exactly as the hand-computed literals state them. */
const viewRows: MonthlyFinancials[] = Object.entries(EXPECTED_MONTHLY).map(([key, v]) => {
  const [propertyId, period] = key.split("|") as [string, string];
  return {
    propertyId, period, grossPotentialRent: Number(v.gpr), vacancyLoss: Number(v.vacancy), rentAdjustments: Number(v.adjustments),
    otherIncome: Number(v.other), totalRevenue: Number(v.revenue), operatingExpenses: Number(v.opex), noi: Number(v.noi), capital: Number(v.capital),
  };
});
const budgetRows: MonthlyFinancials[] = Object.entries(EXPECTED_MONTHLY_BUDGET).map(([key, v]) => {
  const [propertyId, period] = key.split("|") as [string, string];
  return {
    propertyId, period, grossPotentialRent: 0, vacancyLoss: 0, rentAdjustments: 0, otherIncome: 0,
    totalRevenue: Number(v.revenue), operatingExpenses: Number(v.opex), noi: Number(v.noi), capital: 0,
  };
});
const ids = PROPERTIES.map((p) => p.key);

test("audit dataset: hand-computed monthly rows are internally consistent", () => {
  for (const [key, v] of Object.entries(EXPECTED_MONTHLY)) {
    assert.equal(sumMoney([v.gpr, v.vacancy, v.adjustments, v.other]), Number(v.revenue), `${key} revenue`);
    assert.equal(subtractMoney(v.revenue, v.opex), Number(v.noi), `${key} NOI identity`);
  }
  // Every posting belongs to a property-month that has an expected row, and no posting exists for the missing month.
  for (const p of POSTINGS) assert.ok(EXPECTED_MONTHLY[`${p.property}|${p.period}`], `${p.property}|${p.period}`);
  for (const m of MISSING_MONTHS) assert.equal(EXPECTED_MONTHLY[m], undefined);
});

test("audit: portfolio totals over the window, capital below NOI, missing month not zero-filled", () => {
  const t = consolidate(viewRows, ids, WINDOW);
  assert.equal(t.months, EXPECTED_TOTALS.months);
  assert.equal(t.grossPotentialRent, EXPECTED_TOTALS.grossPotentialRent);
  assert.equal(t.vacancyLoss, EXPECTED_TOTALS.vacancyLoss);
  assert.equal(t.rentAdjustments, EXPECTED_TOTALS.rentAdjustments);
  assert.equal(t.rentalRevenue, EXPECTED_TOTALS.rentalRevenue);
  assert.equal(t.otherIncome, EXPECTED_TOTALS.otherIncome);
  assert.equal(t.totalRevenue, EXPECTED_TOTALS.totalRevenue);
  assert.equal(t.operatingExpenses, EXPECTED_TOTALS.operatingExpenses);
  assert.equal(t.noi, EXPECTED_TOTALS.noi);
  assert.equal(noiFromParts(t), EXPECTED_TOTALS.noi);
  assert.equal(t.capital, EXPECTED_TOTALS.capital);
  assert.equal(r6(economicOccupancy(t)), EXPECTED_TOTALS.economicOccupancy6dp);
});

test("audit: asset-class comparison adds up to the portfolio and keeps negative NOI", () => {
  const groupOf = new Map(PROPERTIES.map((p) => [p.key as string, p.assetClass as string]));
  const by = consolidateBy(viewRows, groupOf, WINDOW);
  for (const [cls, exp] of Object.entries(EXPECTED_BY_ASSET_CLASS)) {
    const g = by.get(cls)!;
    assert.equal(g.months, exp.months, `${cls} months`);
    assert.equal(g.totalRevenue, exp.totalRevenue, `${cls} revenue`);
    assert.equal(g.operatingExpenses, exp.operatingExpenses, `${cls} opex`);
    assert.equal(g.noi, exp.noi, `${cls} NOI`);
    assert.equal(r6(economicOccupancy(g)), exp.economicOccupancy6dp, `${cls} economic occupancy`);
  }
  const sum = sumMoney([...by.values()].map((g) => g.noi));
  assert.equal(sum, EXPECTED_TOTALS.noi);
  // June office NOI is negative and is carried as such, not floored.
  assert.equal(consolidate(viewRows, ["OF"], ["2026-06-01"]).noi, -33_500);
});

test("audit: same-store year-over-year compares only matched property-months", () => {
  const ss = sameStoreComparison(viewRows, ids, WINDOW)!;
  assert.equal(ss.matchedMonths, EXPECTED_SAME_STORE.matchedMonths);
  assert.equal(ss.currentMonths, EXPECTED_SAME_STORE.currentMonths);
  assert.equal(ss.current.totalRevenue, EXPECTED_SAME_STORE.current.totalRevenue);
  assert.equal(ss.current.operatingExpenses, EXPECTED_SAME_STORE.current.operatingExpenses);
  assert.equal(ss.current.noi, EXPECTED_SAME_STORE.current.noi);
  assert.equal(ss.prior.totalRevenue, EXPECTED_SAME_STORE.prior.totalRevenue);
  assert.equal(ss.prior.operatingExpenses, EXPECTED_SAME_STORE.prior.operatingExpenses);
  assert.equal(ss.prior.noi, EXPECTED_SAME_STORE.prior.noi);
  assert.equal(r6(variance(ss.current.noi, ss.prior.noi, "revenue").pct), EXPECTED_SAME_STORE.noiChange6dp);
  assert.equal(r6(variance(ss.current.totalRevenue, ss.prior.totalRevenue, "revenue").pct), EXPECTED_SAME_STORE.revenueChange6dp);
  // Retail has no prior-year month at all: no comparison rather than a 100% change.
  assert.equal(sameStoreComparison(viewRows, ["RT"], WINDOW), null);
});

test("audit: budget vs actual uses approved, budgeted property-months only", () => {
  const budgeted = new Set(budgetRows.map((r) => `${r.propertyId}|${r.period}`));
  const actualWindow = viewRows.filter((r) => WINDOW.includes(r.period));
  const actual = sumFinancials(actualWindow.filter((r) => budgeted.has(`${r.propertyId}|${r.period}`)));
  const budget = sumFinancials(budgetRows);
  assert.equal(budgetRows.length, EXPECTED_BUDGET.budgetedMonths);
  assert.equal(actualWindow.length, EXPECTED_BUDGET.actualMonths);
  assert.deepEqual(
    { totalRevenue: actual.totalRevenue, operatingExpenses: actual.operatingExpenses, noi: actual.noi },
    EXPECTED_BUDGET.actual,
  );
  assert.deepEqual(
    { totalRevenue: budget.totalRevenue, operatingExpenses: budget.operatingExpenses, noi: budget.noi },
    EXPECTED_BUDGET.budget,
  );
  const noi = variance(actual.noi, budget.noi, "revenue");
  assert.equal(noi.amount, EXPECTED_BUDGET.noiVariance.amount);
  assert.equal(r6(noi.pct), EXPECTED_BUDGET.noiVariance.pct6dp);
  assert.equal(noi.favourable, EXPECTED_BUDGET.noiVariance.favourable);
  const opex = variance(actual.operatingExpenses, budget.operatingExpenses, "expense");
  assert.equal(opex.amount, EXPECTED_BUDGET.opexVariance.amount);
  assert.equal(r6(opex.pct), EXPECTED_BUDGET.opexVariance.pct6dp);
  assert.equal(opex.favourable, EXPECTED_BUDGET.opexVariance.favourable);
  const rev = variance(actual.totalRevenue, budget.totalRevenue, "revenue");
  assert.equal(rev.amount, EXPECTED_BUDGET.revenueVariance.amount);
  assert.equal(rev.favourable, EXPECTED_BUDGET.revenueVariance.favourable);
  // No budget: no variance figure, never a variance against zero.
  assert.equal(variance(9_767, null, "revenue").pct, null);
  assert.equal(variance(9_767, null, "revenue").favourable, null);
});

test("audit: physical occupancy by units and SF, rent per unit and per SF", () => {
  const units = UNITS as UnitRecord[];
  const leases = LEASES as LeaseRecord[];
  for (const p of PROPERTIES) {
    const exp = EXPECTED_OCCUPANCY[p.key];
    const u = units.filter((x) => x.propertyId === p.key);
    const snap = occupancyOn(u, leases.filter((l) => l.propertyId === p.key), AS_OF_DATE);
    assert.equal(physicalOccupancy(snap, p.assetClass), exp.physical, `${p.key} occupancy`);
    assert.equal(exp.basis === "units" ? snap.occupiedUnits : snap.occupiedSf, exp.occupied, `${p.key} occupied`);
    assert.equal(exp.basis === "units" ? snap.totalUnits : snap.rentableSf, exp.total, `${p.key} total`);
    assert.equal(snap.contractRentMonthly, exp.contractRentMonthly, `${p.key} contract rent`);
    const rm = rentMetrics(snap, u);
    if ("rentPerSf" in exp) assert.equal(rm.rentPerSf, exp.rentPerSf, `${p.key} rent per SF`);
    if ("avgRentPerUnit6dp" in exp) assert.equal(r6(rm.avgRentPerUnit), exp.avgRentPerUnit6dp, `${p.key} rent per unit`);
  }
  // Portfolio occupancy keeps units and square feet separate (as the Overview does).
  const snaps = PROPERTIES.map((p) => ({ p, s: occupancyOn(units.filter((x) => x.propertyId === p.key), leases, AS_OF_DATE) }));
  const mf = snaps.filter((x) => x.p.assetClass === "multifamily");
  const com = snaps.filter((x) => x.p.assetClass !== "multifamily");
  const unitsOcc = mf.reduce((a, x) => a + x.s.occupiedUnits, 0);
  const unitsTotal = mf.reduce((a, x) => a + x.s.totalUnits, 0);
  assert.deepEqual({ occupied: unitsOcc, total: unitsTotal, value: unitsOcc / unitsTotal }, EXPECTED_OCCUPANCY.portfolioUnits);
  const sfOcc = com.reduce((a, x) => a + x.s.occupiedSf, 0);
  const sfTotal = com.reduce((a, x) => a + x.s.rentableSf, 0);
  assert.equal(sfOcc, EXPECTED_OCCUPANCY.portfolioSf.occupied);
  assert.equal(sfTotal, EXPECTED_OCCUPANCY.portfolioSf.total);
  assert.equal(r6(sfOcc / sfTotal), EXPECTED_OCCUPANCY.portfolioSf.value6dp);
  // No units: occupancy is unknown (null), not 0%.
  assert.equal(occupancyOn([], [], AS_OF_DATE).unitOccupancy, null);
  assert.equal(occupancyOn([], [], AS_OF_DATE).sfOccupancy, null);
});

test("audit: rounding to cents is half away from zero for positive and negative amounts", () => {
  // Budget roll-forward: 1333.33 x 1.03 = 1373.3299 -> 1373.33
  assert.equal(scaleMoney("1333.33", 1.03), 1373.33);
  // 0.01 x 0.5 = 0.5 cent -> 1 cent; -0.01 x 0.5 = -0.5 cent -> -1 cent
  assert.equal(scaleMoney("0.01", 0.5), 0.01);
  assert.equal(scaleMoney("-0.01", 0.5), -0.01);
  // -1250.005 does not occur (numeric(14,2) storage); sums stay exact in cents.
  assert.equal(sumMoney(["0.10", "0.20", "-0.30"]), 0);
});
