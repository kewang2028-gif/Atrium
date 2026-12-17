import assert from "node:assert/strict";
import { test } from "node:test";
import { consolidate, consolidateBy, dedupeMonthly, monthlySeries } from "../../src/lib/finance/aggregate.ts";
import {
  buildStatement, economicOccupancy, noiFromParts, sumFinancials, variance, type FinancialCategory, type MonthlyFinancials,
} from "../../src/lib/finance/statements.ts";

const row = (propertyId: string, period: string, gpr: number, vac: number, adj: number, other: number, opex: number, capital = 0): MonthlyFinancials => {
  const totalRevenue = Math.round((gpr + vac + adj + other) * 100) / 100;
  return {
    propertyId, period, grossPotentialRent: gpr, vacancyLoss: vac, rentAdjustments: adj, otherIncome: other,
    totalRevenue, operatingExpenses: opex, noi: Math.round((totalRevenue - opex) * 100) / 100, capital,
  };
};

test("NOI = operating revenue - operating expenses; capital excluded", () => {
  const t = sumFinancials([row("a", "2026-01-01", 100_000, -5_000, -1_000.5, 4_000.25, 40_000.1, 25_000)]);
  assert.equal(t.totalRevenue, 97_999.75);
  assert.equal(t.rentalRevenue, 93_999.5);
  assert.equal(t.operatingExpenses, 40_000.1);
  assert.equal(t.noi, 57_999.65);
  assert.equal(noiFromParts(t), t.noi);
  assert.equal(t.capital, 25_000);
});

test("economic occupancy = rental revenue / GPR, null without GPR", () => {
  const t = sumFinancials([row("a", "2026-01-01", 200_000, -10_000, -6_000, 0, 0)]);
  assert.equal(economicOccupancy(t), 0.92);
  assert.equal(economicOccupancy(sumFinancials([row("a", "2026-01-01", 0, 0, 0, 500, 0)])), null);
});

test("variance sign is actual - budget; favourability depends on line type", () => {
  const rev = variance(110, 100, "revenue");
  assert.equal(rev.amount, 10);
  assert.equal(rev.favourable, true);
  assert.equal(Math.round(rev.pct! * 1000) / 1000, 0.1);
  const exp = variance(110, 100, "expense");
  assert.equal(exp.amount, 10);
  assert.equal(exp.favourable, false);
  const none = variance(110, null, "revenue");
  assert.equal(none.pct, null);
  assert.equal(none.favourable, null);
  assert.equal(variance(0, 0, "revenue").pct, null);
});

test("consolidation counts each property-month once", () => {
  const a1 = row("a", "2026-01-01", 1000, 0, 0, 0, 400);
  const b1 = row("b", "2026-01-01", 2000, 0, 0, 0, 500);
  const dup = { ...a1 };
  const rows = [a1, b1, dup];
  const { duplicates, conflicts } = dedupeMonthly(rows);
  assert.deepEqual(duplicates, ["a|2026-01-01"]);
  assert.deepEqual(conflicts, []);
  // A property reachable through two filter paths is still counted once.
  const total = consolidate(rows, ["a", "b", "a"], ["2026-01-01"]);
  assert.equal(total.noi, 2100);
  assert.equal(total.months, 2);
});

test("conflicting duplicates are reported", () => {
  const a = row("a", "2026-01-01", 1000, 0, 0, 0, 400);
  const b = { ...a, noi: 1 };
  assert.deepEqual(dedupeMonthly([a, b]).conflicts, ["a|2026-01-01"]);
});

test("group totals add up to the consolidated total", () => {
  const rows = [
    row("a", "2026-01-01", 1000.1, 0, 0, 0, 400),
    row("b", "2026-01-01", 2000.2, 0, 0, 0, 500),
    row("c", "2026-01-01", 3000.3, 0, 0, 0, 600),
    row("c", "2026-02-01", 3000.3, 0, 0, 0, 600),
  ];
  const groups = consolidateBy(rows, new Map([["a", "mf"], ["b", "mf"], ["c", "office"]]), ["2026-01-01", "2026-02-01"]);
  const sum = [...groups.values()].reduce((s, g) => Math.round((s + g.noi) * 100) / 100, 0);
  assert.equal(sum, consolidate(rows, ["a", "b", "c"], ["2026-01-01", "2026-02-01"]).noi);
  assert.equal(groups.get("mf")!.noi, 2100.3);
});

test("monthly series includes empty months as zero with months=0", () => {
  const s = monthlySeries([row("a", "2026-01-01", 10, 0, 0, 0, 4)], ["a"], ["2026-01-01", "2026-02-01"]);
  assert.equal(s[0]!.noi, 6);
  assert.equal(s[1]!.months, 0);
});

const CATS: FinancialCategory[] = [
  { code: "gross_potential_rent", name: "GPR", section: "revenue", reportGroup: "gross_potential_rent", isContra: false, sortOrder: 10 },
  { code: "vacancy_loss", name: "Vacancy", section: "revenue", reportGroup: "vacancy_loss", isContra: true, sortOrder: 30 },
  { code: "other_income", name: "Other", section: "revenue", reportGroup: "other_income", isContra: false, sortOrder: 90 },
  { code: "utilities", name: "Utilities", section: "operating_expense", reportGroup: "operating_expenses", isContra: false, sortOrder: 130 },
  { code: "capital_expenditures", name: "Capex", section: "capital", reportGroup: "capital", isContra: false, sortOrder: 200 },
];

test("statement subtotals, NOI and below-the-line capital", () => {
  const lines = buildStatement({
    categories: CATS,
    actual: [
      { category: "gross_potential_rent", amount: 1000 }, { category: "vacancy_loss", amount: -50 },
      { category: "other_income", amount: 20 }, { category: "utilities", amount: 300 }, { category: "capital_expenditures", amount: 999 },
    ],
    budget: [{ category: "gross_potential_rent", amount: 1000 }, { category: "vacancy_loss", amount: -40 }, { category: "utilities", amount: 250 }],
    prior: null,
  });
  const get = (k: string) => lines.find((l) => l.key === k)!;
  assert.equal(get("rental_revenue").actual, 950);
  assert.equal(get("total_revenue").actual, 970);
  assert.equal(get("total_opex").actual, 300);
  assert.equal(get("noi").actual, 670);
  assert.equal(get("noi").budget, 710);
  assert.equal(get("noi").variance!.favourable, false);
  assert.equal(get("utilities").variance!.favourable, false);
  assert.equal(get("other_income").budget, 0); // budget exists for the statement, line not budgeted
  assert.equal(get("noi").prior, null); // no prior data -> unavailable, not zero
  assert.equal(get("capital_expenditures").actual, 999);
});
