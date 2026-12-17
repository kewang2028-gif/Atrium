import assert from "node:assert/strict";
import { test } from "node:test";
import {
  anniversariesElapsed, contractRentOn, expiringWithin, isCurrentLease, leaseCoversDate, remainingTermMonths, rolloverSchedule, walt,
  type WeightedLease,
} from "../../src/lib/finance/leases.ts";
import {
  collections, leasingActivity, leasingCosts, occupancyOn, physicalOccupancy, rentMetrics, salesPerSf, tenantConcentration,
  unitAvailability, vacancyExposure, type LeaseRecord, type UnitRecord,
} from "../../src/lib/finance/metrics.ts";
import { fiscalYearPeriods, periodRange, resolveWindow, toPeriod, ytdPeriods } from "../../src/lib/finance/periods.ts";

test("escalations step up on each lease anniversary", () => {
  const lease = { startDate: "2024-03-15", baseRentMonthly: 10_000, escalationPct: 3 };
  assert.equal(anniversariesElapsed("2024-03-15", "2025-03-14"), 0);
  assert.equal(anniversariesElapsed("2024-03-15", "2025-03-15"), 1);
  assert.equal(contractRentOn(lease, "2025-03-14"), 10_000);
  assert.equal(contractRentOn(lease, "2025-03-15"), 10_300);
  assert.equal(contractRentOn(lease, "2026-12-01"), 10_609);
  assert.equal(contractRentOn({ ...lease, escalationPct: null }, "2030-01-01"), 10_000);
});

test("lease coverage by status", () => {
  const base = { startDate: "2025-01-01", endDate: "2025-12-31", moveOutDate: null };
  assert.equal(leaseCoversDate({ ...base, status: "active" }, "2025-06-01"), true);
  assert.equal(leaseCoversDate({ ...base, status: "active" }, "2026-01-01"), false);
  assert.equal(leaseCoversDate({ ...base, status: "pending" }, "2025-06-01"), false);
  assert.equal(leaseCoversDate({ ...base, status: "month_to_month" }, "2027-01-01"), true);
  assert.equal(leaseCoversDate({ ...base, status: "expired", moveOutDate: "2025-10-31" }, "2025-11-15"), false);
  assert.equal(isCurrentLease({ ...base, status: "expired" }, "2025-06-01"), false);
});

const units: UnitRecord[] = [
  { id: "u1", propertyId: "p", rentableSf: 1000, marketRent: 2000, status: "occupied" },
  { id: "u2", propertyId: "p", rentableSf: 3000, marketRent: 5000, status: "occupied" },
  { id: "u3", propertyId: "p", rentableSf: 1000, marketRent: 2000, status: "vacant" },
  { id: "u4", propertyId: "p", rentableSf: 5000, marketRent: null, status: "down" },
];
const L = (id: string, unitIds: string[], o: Partial<LeaseRecord>): LeaseRecord => ({
  id, propertyId: "p", tenantId: `t-${id}`, unitIds, status: "active", startDate: "2024-01-01", endDate: "2027-12-31",
  moveOutDate: null, baseRentMonthly: 1000, escalationPct: null, isRenewal: false, tiAllowance: null, leasingCommission: null, ...o,
});
const leases: LeaseRecord[] = [
  L("a", ["u1"], { baseRentMonthly: 1900 }),
  L("b", ["u2"], { baseRentMonthly: 4800, endDate: "2027-03-31" }),
  L("old", ["u3"], { status: "expired", startDate: "2023-01-01", endDate: "2025-06-30", moveOutDate: "2025-06-30" }),
];

test("physical occupancy from leases, by units and by SF", () => {
  const s = occupancyOn(units, leases, "2026-12-15");
  assert.equal(s.occupiedUnits, 2);
  assert.equal(s.totalUnits, 4);
  assert.equal(physicalOccupancy(s, "multifamily"), 0.5);
  assert.equal(physicalOccupancy(s, "office"), 0.4);
  assert.equal(s.contractRentMonthly, 6700);
  // History: on 2025-01-01 the old lease still covered u3.
  assert.equal(occupancyOn(units, leases, "2025-01-01").occupiedUnits, 3);
});

test("rent metrics use contract rent of occupied space only", () => {
  const s = occupancyOn(units, leases, "2026-12-15");
  const m = rentMetrics(s, units);
  assert.equal(m.avgRentPerUnit, 3350);
  assert.equal(m.rentPerSf, (6700 * 12) / 4000);
  assert.equal(m.avgMarketRentPerUnit, 3000);
});

test("collections: contractual billed vs collected; overpayments not netted", () => {
  const c = collections([
    { leaseId: "a", period: "2026-11-01", billedAmount: 1000, collectedAmount: 1000 },
    { leaseId: "b", period: "2026-11-01", billedAmount: 2000, collectedAmount: 1500 },
    { leaseId: "c", period: "2026-11-01", billedAmount: 500, collectedAmount: 700 },
  ])!;
  assert.equal(c.billed, 3500);
  assert.equal(c.collected, 3200);
  assert.equal(c.outstanding, 500);
  assert.equal(c.delinquentLeases, 1);
  assert.equal(collections([]), null);
});

test("WALT weights remaining term by rent and ignores ended leases", () => {
  const w: WeightedLease[] = [
    { startDate: "2024-01-01", endDate: "2027-01-01", status: "active", baseRentMonthly: 1000, escalationPct: null, rentableSf: 1000 },
    { startDate: "2024-01-01", endDate: "2031-01-01", status: "active", baseRentMonthly: 3000, escalationPct: null, rentableSf: 1000 },
    { startDate: "2020-01-01", endDate: "2025-01-01", status: "expired", baseRentMonthly: 9000, escalationPct: null, rentableSf: 9000 },
  ];
  const result = walt(w, "2026-01-01")!;
  assert.ok(Math.abs(result - 4) < 0.01, `WALT ${result}`);
  assert.ok(Math.abs(walt(w, "2026-01-01", "sf")! - 3) < 0.01);
  assert.equal(walt([], "2026-01-01"), null);
  assert.equal(remainingTermMonths({ endDate: "2025-01-01", status: "active" }, "2026-01-01"), 0);
});

test("rollover buckets and expirations", () => {
  const w: WeightedLease[] = [
    { startDate: "2024-01-01", endDate: "2026-06-30", status: "active", baseRentMonthly: 1000, escalationPct: null, rentableSf: 500 },
    { startDate: "2024-01-01", endDate: "2028-02-28", status: "active", baseRentMonthly: 2000, escalationPct: null, rentableSf: 800 },
    { startDate: "2020-01-01", endDate: "2023-01-01", status: "month_to_month", baseRentMonthly: 300, escalationPct: null, rentableSf: 100 },
  ];
  const r = rolloverSchedule(w, "2026-01-15", 3);
  assert.equal(r.find((b) => b.label === "MTM")!.rentableSf, 100);
  assert.equal(r.find((b) => b.label === "2026")!.annualRent, 12000);
  assert.equal(r.find((b) => b.label === "2028")!.leases, 1);
  assert.equal(expiringWithin(w, "2026-01-15", 200).length, 1);
});

test("renewals, turnover, concentration, TI/LC and exposure", () => {
  const hist: LeaseRecord[] = [
    L("r1", ["u1"], { isRenewal: true, startDate: "2026-03-01" }),
    L("m1", ["u2"], { status: "expired", moveOutDate: "2026-05-31", endDate: "2026-05-31" }),
    L("m2", ["u3"], { status: "expired", moveOutDate: "2026-07-31", endDate: "2026-07-31" }),
  ];
  const act = leasingActivity(hist, 4, "2026-01-01", "2026-12-31");
  assert.equal(act.renewals, 1);
  assert.equal(act.moveOuts, 2);
  assert.equal(Math.round(act.renewalRate! * 1000), 333);
  assert.equal(act.turnoverRate, 0.5);

  const conc = tenantConcentration(leases, units, "2026-12-15");
  assert.equal(conc[0]!.tenantId, "t-b");
  assert.equal(Math.round(conc[0]!.share * 1000), Math.round((4800 / 6700) * 1000));

  const costs = leasingCosts([L("n", ["u2"], { startDate: "2026-02-01", tiAllowance: 30000, leasingCommission: null })], units, "2025-01-01", "2026-12-31");
  assert.equal(costs.tiPerSf, 10);
  assert.equal(costs.lcPerSf, null); // missing data stays missing
  assert.equal(costs.withLc, 0);

  const ex = vacancyExposure(units, leases, "2026-12-15");
  assert.equal(ex.vacantSf, 6000);
  assert.equal(ex.expiring12Sf, 3000);
  assert.equal(ex.exposure12, 0.9);
});

test("sales per SF only counts tenants reporting all 12 months", () => {
  const months = periodRange("2025-12-01", "2026-11-01");
  const full = months.map((p) => ({ leaseId: "a", period: p, grossSales: 1000 }));
  const partial = months.slice(0, 6).map((p) => ({ leaseId: "b", period: p, grossSales: 999_999 }));
  const r = salesPerSf([...full, ...partial], leases, units, "2026-11-01");
  assert.equal(r.reportingLeases, 1);
  assert.equal(r.salesPsf, 12);
  assert.equal(salesPerSf([], leases, units, "2026-11-01").salesPsf, null);
});

test("unit availability", () => {
  assert.equal(unitAvailability(units[2]!, null, "2026-12-15").available, true);
  assert.equal(unitAvailability(units[3]!, null, "2026-12-15").available, false);
  assert.equal(unitAvailability({ ...units[0]!, status: "notice" }, leases[0]!, "2026-12-15").availableOn, "2028-01-01"); // the day after the lease ends
});

test("periods: parsing, fiscal years, windows clamp to closed data", () => {
  assert.equal(toPeriod("2026-11"), "2026-11-01");
  assert.equal(toPeriod("2026-13-01"), null);
  assert.equal(ytdPeriods("2026-11-01").length, 11);
  assert.equal(fiscalYearPeriods(2027, 7)[0], "2026-07-01");
  const w = resolveWindow({ latestClosed: "2026-11-01", asOf: "2027-05-01" });
  assert.equal(w.to, "2026-11-01");
  assert.equal(w.periods.length, 12);
  assert.equal(w.priorPeriods[0], "2024-12-01");
});
