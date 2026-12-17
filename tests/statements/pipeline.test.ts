/**
 * The statement pipeline on the FICTIONAL fixtures: extraction -> mapping ->
 * validation -> variance -> commentary checks. No AI is called; the extraction
 * is the simulated one from tests/fixtures (identical to what fixture replay
 * stores), and every expected figure comes from the fixture's ground truth.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import * as XLSX from "xlsx";
import { getSampleDataset } from "../../scripts/sample-data/generate.ts";
import type { FinancialCategory } from "../../src/lib/finance/statements.ts";
import { verifyCommentary, buildFacts } from "../../src/lib/statements/commentary-facts.ts";
import { csvToText, redactContactDetails, sniffMatches, spreadsheetToText } from "../../src/lib/statements/file-text.ts";
import { normalizeSign, prepareLines, renormalizeLine, sanitizeExtraction, type AccountInfo, type CategoryInfo, type PreparedLine } from "../../src/lib/statements/normalize.ts";
import { ExtractionSchema, type Commentary, type ExtractionMeta } from "../../src/lib/statements/schema.ts";
import { validateStatement, type ReviewLine } from "../../src/lib/statements/validation.ts";
import { buildVariance, comparisonWindow, statementCategoryAmounts, VARIANCE_THRESHOLDS } from "../../src/lib/statements/variance.ts";
import { FIXTURES, fixtureByKey, simulatedExtraction, truthAmount, truthTotals, type StatementFixture } from "../fixtures/statement-fixtures.ts";

const FIXTURE_DIR = path.join(import.meta.dirname, "..", "fixtures", "statements");

// Same rows as the financial_categories migrations.
const CATEGORY_ROWS: Array<[string, string, FinancialCategory["section"], FinancialCategory["reportGroup"], boolean]> = [
  ["gross_potential_rent", "Gross potential rent", "revenue", "gross_potential_rent", false],
  ["loss_to_lease", "Loss to lease", "revenue", "rent_adjustments", true],
  ["vacancy_loss", "Vacancy loss", "revenue", "vacancy_loss", true],
  ["concessions", "Concessions", "revenue", "rent_adjustments", true],
  ["bad_debt", "Bad debt", "revenue", "rent_adjustments", true],
  ["percentage_rent", "Percentage rent", "revenue", "other_income", false],
  ["expense_recoveries", "Expense recoveries", "revenue", "other_income", false],
  ["parking_income", "Parking income", "revenue", "other_income", false],
  ["other_income", "Other income", "revenue", "other_income", false],
  ["payroll", "Payroll and benefits", "operating_expense", "operating_expenses", false],
  ["repairs_maintenance", "Repairs and maintenance", "operating_expense", "operating_expenses", false],
  ["contract_services", "Contract services", "operating_expense", "operating_expenses", false],
  ["utilities", "Utilities", "operating_expense", "operating_expenses", false],
  ["real_estate_taxes", "Real estate taxes", "operating_expense", "operating_expenses", false],
  ["insurance", "Insurance", "operating_expense", "operating_expenses", false],
  ["management_fees", "Management fees", "operating_expense", "operating_expenses", false],
  ["general_admin", "General and administrative", "operating_expense", "operating_expenses", false],
  ["marketing_leasing", "Marketing and leasing", "operating_expense", "operating_expenses", false],
  ["turnover", "Turnover and make-ready", "operating_expense", "operating_expenses", false],
  ["other_operating", "Other operating expenses", "operating_expense", "operating_expenses", false],
  ["capital_expenditures", "Capital expenditures", "capital", "capital", false],
  ["tenant_improvements", "Tenant improvements", "capital", "capital", false],
  ["leasing_commissions", "Leasing commissions", "capital", "capital", false],
  ["debt_service", "Debt service", "non_operating", "non_operating", false],
  ["other_non_operating", "Other non-operating", "non_operating", "non_operating", false],
];
const FIN_CATEGORIES: FinancialCategory[] = CATEGORY_ROWS.map(([code, name, section, reportGroup, isContra], i) => ({ code, name, section, reportGroup, isContra, sortOrder: (i + 1) * 10 }));
const CATEGORIES: CategoryInfo[] = FIN_CATEGORIES.map(({ code, name, section, isContra }) => ({ code, name, section, isContra }));
const CAT = new Map(CATEGORIES.map((c) => [c.code, c]));

// The fictional sample organization's chart of accounts.
const ACCOUNTS: AccountInfo[] = getSampleDataset().tables.find((t) => t.table === "gl_accounts")!.rows.map((a) => ({
  id: String(a.id), accountNumber: String(a.account_number), name: String(a.name), category: String(a.category),
  assetClass: (a.asset_class as string | null) ?? null, isActive: true,
}));

const c = (n: number) => Math.round(n * 100);

function prepare(f: StatementFixture, accounts = ACCOUNTS): PreparedLine[] {
  const extraction = ExtractionSchema.parse(simulatedExtraction(f));
  return prepareLines({ extraction, categories: CATEGORIES, accounts, rules: [], assetClass: f.assetClass });
}

function metaFor(f: StatementFixture, redactions = 0): ExtractionMeta {
  const x = simulatedExtraction(f);
  return {
    document: x.document, reported_totals: x.reported_totals, warnings: [],
    input: { kind: f.format === "pdf" ? "pdf" : f.format === "xlsx" ? "spreadsheet" : "csv", characters: null, redactions, truncated: false },
    usage: null,
  };
}

function toReview(lines: PreparedLine[]): ReviewLine[] {
  return lines.map((l) => ({
    id: `L${l.line_order}`, lineOrder: l.line_order, label: l.line_label, section: l.section, rowType: l.row_type,
    sourceAmount: l.source_amount, actualAmount: l.actual_amount, periodAmounts: l.period_amounts, category: l.category,
    glAccountId: l.gl_account_id, mappingStatus: l.mapping_status, notes: l.notes,
  }));
}

/** What a careful reviewer does: map every account line to its ground-truth category and approve it. */
function reviewAsTruth(f: StatementFixture, lines: PreparedLine[]): ReviewLine[] {
  return toReview(lines).map((l, i) => {
    const row = f.rows[i]!;
    if (l.rowType !== "line") return l;
    if (!row.truth) return { ...l, mappingStatus: "excluded" as const, notes: "Duplicate or not an operating account." };
    const category = CAT.get(row.truth)!;
    const amounts = renormalizeLine({ sourceAmount: lines[i]!.source_amount, periodAmounts: lines[i]!.period_amounts, section: l.section, category, units: "ones", expenseSign: f.expenseSign });
    const account = ACCOUNTS.find((a) => a.category === row.truth) ?? { id: `custom-${row.truth}` };
    return { ...l, category: row.truth, glAccountId: account.id, mappingStatus: "approved" as const, actualAmount: amounts.actual ?? l.actualAmount, periodAmounts: amounts.periodAmounts };
  });
}

function validate(f: StatementFixture, lines: ReviewLine[]) {
  return validateStatement({
    statement: {
      statementType: f.statementType, periodStart: f.periodStart, periodEnd: f.periodEnd, basis: f.basis,
      assetClass: f.assetClass, propertyAssetClass: f.assetClass, propertyName: f.propertyName, propertyCode: f.propertyCode,
    },
    meta: metaFor(f), lines, categories: CATEGORIES,
  });
}

// ---------------------------------------------------------------------------
// Fixture files on disk match the definitions (regenerate with npm run fixtures:statements)
// ---------------------------------------------------------------------------

test("fixture files exist and pass the signature check for their extension", async () => {
  for (const f of FIXTURES) {
    const bytes = new Uint8Array(await readFile(path.join(FIXTURE_DIR, f.file)));
    assert.ok(sniffMatches(f.format, bytes), `${f.file} signature`);
  }
  const pdf = new Uint8Array(await readFile(path.join(FIXTURE_DIR, fixtureByKey("linden-2026-10").file)));
  assert.equal(sniffMatches("xlsx", pdf), false, "a PDF renamed to .xlsx is rejected");
  assert.equal(sniffMatches("csv", new Uint8Array([0x41, 0x00, 0x42])), false, "binary data renamed to .csv is rejected");
});

test("every fixture's printed totals are internally consistent (except the deliberate error)", () => {
  for (const f of FIXTURES) {
    const t = truthTotals(f);
    const printedOpex = f.rows.find((r) => r.sum === "operating_expenses")!.printed!;
    const opexMatches = c(Math.abs(printedOpex)) === c(t.operatingExpenses);
    if (f.key === "copperline-2026-11-errors") {
      // The duplicate row is not part of the truth, and the printed total is $1,000 too high on top of it.
      assert.equal(c(printedOpex) - c(t.operatingExpenses), c(8150 + 1000), "copperline error is the duplicate plus $1,000");
    } else {
      assert.ok(opexMatches, `${f.key} opex ${printedOpex} vs ${t.operatingExpenses}`);
      assert.equal(c(f.rows.find((r) => r.sum === "revenue")!.printed!), c(t.revenue), `${f.key} revenue`);
    }
  }
});

// ---------------------------------------------------------------------------
// File reading and personal-data removal
// ---------------------------------------------------------------------------

test("CSV text keeps every value verbatim with row numbers", async () => {
  const f = fixtureByKey("northfield-2024-10");
  const out = csvToText(new Uint8Array(await readFile(path.join(FIXTURE_DIR, f.file))));
  assert.match(out.text, /^R1: /);
  assert.match(out.text, /Electricity/);
  assert.match(out.text, /31275\.4|31,275\.40/);
  assert.equal(out.truncated, false);
});

test("XLSX text includes the hidden sheet, labelled, and redacts contact details", async () => {
  const f = fixtureByKey("westgate-2026-q3");
  const out = spreadsheetToText(new Uint8Array(await readFile(path.join(FIXTURE_DIR, f.file))));
  assert.match(out.text, /\(hidden sheet\)/, "hidden sheets are marked so the model can treat them as untrusted");
  assert.doesNotMatch(out.text, /j\.rivera@example\.com/);
  assert.doesNotMatch(out.text, /010-0199/);
  assert.ok(out.redactions >= 2, `redactions ${out.redactions}`);
  assert.match(out.text, /182400/, "numbers are raw cell values, not display-formatted");
});

test("redaction removes e-mails, phone numbers and SSNs but never financial figures", () => {
  const r = redactContactDetails("Call (555) 010-0199 or a.b@example.com; SSN 123-45-6789. Rent 1,234,567.89; 2026-10-31; acct 4010-100");
  assert.equal(r.count, 3);
  assert.match(r.text, /1,234,567\.89/);
  assert.match(r.text, /2026-10-31/);
  assert.match(r.text, /4010-100/);
});

// ---------------------------------------------------------------------------
// Mapping and normalization
// ---------------------------------------------------------------------------

test("every extracted row is kept with its original label and printed value", () => {
  for (const f of FIXTURES) {
    const lines = prepare(f);
    assert.equal(lines.length, f.rows.length, `${f.key}: nothing dropped`);
    lines.forEach((l, i) => {
      assert.equal(l.source_label, f.rows[i]!.label);
      assert.equal(l.source_amount, f.rows[i]!.printed ?? null);
      if (l.row_type !== "line") assert.equal(l.mapping_status, "excluded", "totals and headings are never posted");
    });
  }
});

test("uncertain, wrong-section, below-NOI and unmappable lines are flagged for review", () => {
  for (const f of FIXTURES) {
    const lines = prepare(f);
    const flagged = lines.filter((l) => l.row_type === "line" && l.mapping_status === "needs_review").map((l) => l.source_label);
    for (const label of f.expect.needsReview) assert.ok(flagged.includes(label), `${f.key}: "${label}" flagged (flagged: ${flagged.join(", ")})`);
  }
  const linden = prepare(fixtureByKey("linden-2026-10"));
  const rubs = linden.find((l) => l.source_label.startsWith("Utility Reimbursement"))!;
  assert.equal(rubs.mapping_status, "needs_review", "confident AI suggestion in the wrong section is not trusted");
  assert.match(rubs.mapping_reason!, /revenue/);
  const makeReady = linden.find((l) => l.source_label.startsWith("Make-Ready"))!;
  assert.match(makeReady.mapping_reason!, /Low confidence \(62%\)/);
});

test("ledger signs: contra revenue negative, expenses printed negative become positive", () => {
  const north = fixtureByKey("northfield-2024-10");
  const lines = prepare(north);
  const by = (label: string) => lines.find((l) => l.source_label === label)!;
  assert.equal(by("Electricity").actual_amount, 31275.4);
  assert.match(by("Electricity").notes!, /Sign reversed/);
  assert.equal(by("Free Rent").actual_amount, -12500);
  assert.equal(by("Base Rent").actual_amount, 486250);
  assert.equal(by("Tenant Improvements").actual_amount, 145000);
  assert.equal(normalizeSign(500, { category: CAT.get("vacancy_loss")!, section: "revenue", expenseSign: "positive" }), -500, "vacancy printed positive is stored negative");
});

test("quarterly lines keep exact month amounts that add up to the quarter", () => {
  const f = fixtureByKey("westgate-2026-q3");
  for (const [i, l] of prepare(f).entries()) {
    if (l.row_type !== "line") continue;
    assert.equal(l.period_amounts?.length, 3, `${l.source_label} months`);
    const sum = l.period_amounts!.reduce((s, p) => s + c(p.amount), 0);
    assert.equal(sum, c(l.actual_amount!), `${l.source_label} months add to total`);
    assert.deepEqual(l.period_amounts!.map((p) => p.source), f.rows[i]!.monthly, "printed month values preserved");
  }
});

test("a category with no account for the asset class is not silently mapped elsewhere", () => {
  const lines = prepare(fixtureByKey("northfield-2024-10"));
  const free = lines.find((l) => l.source_label === "Free Rent")!;
  assert.equal(free.gl_account_id, null);
  assert.equal(free.category, "concessions", "the AI category is kept for the reviewer");
  assert.equal(free.mapping_status, "needs_review");
});

test("a saved mapping preference wins over the AI suggestion", () => {
  const f = fixtureByKey("linden-2026-10");
  const recoveries = ACCOUNTS.find((a) => a.category === "expense_recoveries")!;
  const extraction = ExtractionSchema.parse(simulatedExtraction(f));
  const lines = prepareLines({
    extraction, categories: CATEGORIES, accounts: ACCOUNTS, assetClass: "multifamily",
    rules: [{ normalizedLabel: "utility reimbursement rubs", assetClass: "multifamily", glAccountId: recoveries.id }],
  });
  const rubs = lines.find((l) => l.source_label.startsWith("Utility Reimbursement"))!;
  assert.equal(rubs.gl_account_id, recoveries.id);
  assert.equal(rubs.mapping_source, "preference");
  assert.equal(rubs.mapping_status, "suggested", "still needs a reviewer's approval");
});

test("invalid dates and amounts from the model are cleared and reported, never guessed", () => {
  const x = simulatedExtraction(fixtureByKey("linden-2026-10"));
  x.document.period_end = "2026-02-31";
  x.lines[1]!.amount = Number.POSITIVE_INFINITY;
  x.lines[2]!.confidence = 7;
  const { extraction, warnings } = sanitizeExtraction(x);
  assert.equal(extraction.document.period_end, null);
  assert.equal(extraction.lines[1]!.amount, null);
  assert.equal(extraction.lines[2]!.confidence, 1);
  assert.equal(warnings.length, 2);
});

// ---------------------------------------------------------------------------
// Validation and reconciliation
// ---------------------------------------------------------------------------

test("unreviewed extraction cannot be approved", () => {
  for (const f of FIXTURES) {
    const v = validate(f, toReview(prepare(f)));
    if (f.expect.needsReview.length) assert.equal(v.canApprove, false, `${f.key} blocks approval`);
  }
});

test("wrong mappings show up as reconciliation differences; correct ones reconcile to the cent", () => {
  const f = fixtureByKey("linden-2026-10");
  const raw = validate(f, toReview(prepare(f)));
  const rev = raw.reconciliation.find((r) => r.key === "revenue")!;
  assert.equal(rev.matches, false);
  assert.equal(rev.difference, -14320, "RUBS moved out of revenue");
  assert.ok(raw.issues.some((i) => i.code === "section_mismatch"));

  for (const fx of FIXTURES) {
    const reviewed = validate(fx, reviewAsTruth(fx, prepare(fx)));
    const t = truthTotals(fx);
    assert.equal(c(reviewed.totals.revenue), c(t.revenue), `${fx.key} revenue`);
    assert.equal(c(reviewed.totals.operatingExpenses), c(t.operatingExpenses), `${fx.key} opex`);
    assert.equal(c(reviewed.totals.noi), c(t.revenue) - c(t.operatingExpenses), `${fx.key} NOI = revenue - operating expenses`);
    assert.equal(c(reviewed.totals.belowNoi), c(t.belowNoi), `${fx.key} below NOI kept out of NOI`);
    const allMatch = reviewed.reconciliation.every((r) => r.matches !== false);
    assert.equal(allMatch, fx.expect.reconciles, `${fx.key} reconciles: ${JSON.stringify(reviewed.reconciliation)}`);
  }
});

test("copperline: blank value, duplicate row and wrong printed total are reported", () => {
  const f = fixtureByKey("copperline-2026-11-errors");
  const raw = validate(f, toReview(prepare(f)));
  const codes = raw.issues.map((i) => i.code);
  for (const code of ["missing_values", "duplicate_line", "needs_review"]) assert.ok(codes.includes(code), `${code} in ${codes.join(", ")}`);
  assert.match(raw.issues.find((i) => i.code === "duplicate_line")!.message, /same amount/);

  // After review (duplicate excluded with a reason, blank still blank): the printed total is still $1,000 off.
  const reviewed = reviewAsTruth(f, prepare(f));
  const v = validate(f, reviewed);
  assert.ok(v.issues.some((i) => i.code === "missing_values"), "a missing amount is never filled in");
  const opex = v.reconciliation.find((r) => r.key === "operating_expenses")!;
  assert.equal(opex.matches, false);
  assert.equal(opex.difference, -(8150 + 1000), "difference names the excluded duplicate plus the $1,000 error");
  assert.ok(v.issues.some((i) => i.code === "reconcile_operating_expenses"));
});

test("multi-month posting requires complete months; a partial breakdown is reported", () => {
  const f = fixtureByKey("westgate-2026-q3");
  const reviewed = reviewAsTruth(f, prepare(f));
  assert.ok(!validate(f, reviewed).issues.some((i) => i.code === "no_monthly_breakdown"));
  const broken = reviewed.map((l) => (l.label === "Base Rent" ? { ...l, periodAmounts: l.periodAmounts!.slice(0, 2) } : l));
  assert.ok(validate(f, broken).issues.some((i) => i.code === "no_monthly_breakdown"));
});

test("period, basis and property mismatches are caught", () => {
  const f = fixtureByKey("northfield-2024-10");
  const v = validateStatement({
    statement: { statementType: "monthly", periodStart: "2024-11-01", periodEnd: "2024-11-30", basis: "budget", assetClass: "office", propertyAssetClass: "office", propertyName: "Copperline Lofts", propertyCode: "CPL-BNA" },
    meta: metaFor(f), lines: reviewAsTruth(f, prepare(f)), categories: CATEGORIES,
  });
  const codes = v.issues.map((i) => i.code);
  assert.ok(codes.includes("period_mismatch"));
  assert.ok(codes.includes("basis_mismatch"));
  assert.ok(codes.includes("property_mismatch"));
  assert.equal(v.canApprove, false);
});

// ---------------------------------------------------------------------------
// Variance
// ---------------------------------------------------------------------------

test("budget variance uses the right sign conventions", () => {
  const f = fixtureByKey("linden-2026-10");
  const reviewed = reviewAsTruth(f, prepare(f));
  const current = statementCategoryAmounts(reviewed.map((l) => ({ rowType: l.rowType, mappingStatus: l.mappingStatus, category: l.category, actualAmount: l.actualAmount }))).amounts;
  const budgetCents = new Map<string, number>();
  f.rows.forEach((r) => {
    if (r.rowType === "line" && r.truth && r.budget !== undefined && r.budget !== null) {
      budgetCents.set(r.truth, (budgetCents.get(r.truth) ?? 0) + c(truthAmount(f, r, r.budget)!));
    }
  });
  const budget = [...budgetCents].map(([category, v]) => ({ category, amount: v / 100 }));
  const v = buildVariance({ categories: FIN_CATEGORIES, current, comparison: budget });

  const line = (key: string) => v.lines.find((l) => l.key === key)!;
  assert.equal(c(line("utilities").variance!.amount), c(19885.6) - c(18500));
  assert.equal(line("utilities").variance!.favourable, false, "expense above budget is unfavourable");
  assert.equal(c(line("vacancy_loss").variance!.amount), c(-21615.5) - c(-18000));
  assert.equal(line("vacancy_loss").variance!.favourable, false, "larger vacancy loss is unfavourable revenue");
  assert.equal(line("marketing_leasing").variance!.favourable, true, "expense below budget is favourable");
  const noi = v.summary.find((s) => s.key === "noi")!;
  const t = truthTotals(f);
  assert.equal(c(noi.current), c(t.noi));
  assert.equal(c(noi.amount!), c(noi.current) - c(noi.comparison!));
  assert.equal(noi.favourable, noi.amount! > 0);
  for (const s of v.significant) {
    assert.ok(Math.abs(s.variance!.pct!) >= VARIANCE_THRESHOLDS.pct && Math.abs(s.variance!.amount) >= VARIANCE_THRESHOLDS.amount);
  }
});

test("no comparison data means no variance, not a zero comparison", () => {
  const v = buildVariance({ categories: FIN_CATEGORIES, current: [{ category: "gross_potential_rent", amount: 100 }], comparison: null });
  assert.equal(v.hasComparison, false);
  assert.ok(v.summary.every((s) => s.comparison === null && s.amount === null && s.favourable === null));
});

test("comparison windows", () => {
  assert.deepEqual(comparisonWindow("prior_period", "2026-07-01", "2026-09-30"), { kind: "prior_period", from: "2026-04-01", to: "2026-06-01", label: "Apr 2026 – Jun 2026" });
  assert.equal(comparisonWindow("prior_year", "2026-10-01", "2026-10-31")!.from, "2025-10-01");
  assert.equal(comparisonWindow("budget", "2026-10-01", "2026-10-31")!.from, "2026-10-01");
  assert.equal(comparisonWindow("custom", "2026-10-01", "2026-10-31", null), null);
});

// ---------------------------------------------------------------------------
// Commentary verification: AI text must match the computed figures
// ---------------------------------------------------------------------------

function lindenFacts() {
  const f = fixtureByKey("linden-2026-10");
  const reviewed = reviewAsTruth(f, prepare(f));
  const current = statementCategoryAmounts(reviewed.map((l) => ({ rowType: l.rowType, mappingStatus: l.mappingStatus, category: l.category, actualAmount: l.actualAmount }))).amounts;
  const prior = current.map((a) => ({ ...a, amount: a.category === "utilities" ? 15000 : a.amount }));
  const variance = buildVariance({ categories: FIN_CATEGORIES, current, comparison: prior });
  return buildFacts({
    assetClass: "multifamily",
    statement: { type: "monthly", basis: "actual", period: "Oct 2026", start: "2026-10-01", end: "2026-10-31" },
    comparison: comparisonWindow("prior_period", "2026-10-01", "2026-10-31"),
    comparisonUnavailable: null, variance,
    categorySections: new Map(CATEGORIES.map((x) => [x.code, x.section])),
    lines: reviewed.map((l) => ({ lineOrder: l.lineOrder, label: l.label, category: l.category, actualAmount: l.actualAmount, budgetAmount: null, priorAmount: null, rowType: l.rowType, mappingStatus: l.mappingStatus })),
    validationNotes: [], omitted: { count: 0, total: 0 }, thresholds: VARIANCE_THRESHOLDS,
  });
}

const obs = (o: Partial<Commentary["observations"][number]>): Commentary["observations"][number] => ({
  topic: "expense_increase", title: "Utilities rose", fact: "", possible_explanations: [], references: [], materiality: "medium", ...o,
});

test("commentary citing correct figures is verified", () => {
  const facts = lindenFacts();
  const result = verifyCommentary({
    executive_summary: "Utilities were $19,885.60 against $15,000.00 in the prior month.",
    observations: [obs({ fact: "Utilities increased by $4,885.60 (32.6%) to $19,885.60.", references: [{ ref: "cat:utilities", period: "current" }, { ref: "cat:utilities", period: "comparison" }] })],
    data_limitations: [],
  }, facts);
  assert.equal(result.summaryVerified, true, JSON.stringify(result));
  assert.equal(result.verifiedCount, 1, JSON.stringify(result.observations));
});

test("commentary with an invented figure, a wrong direction or an unknown reference is flagged", () => {
  const facts = lindenFacts();
  const result = verifyCommentary({
    executive_summary: "NOI was $999,999.",
    observations: [
      obs({ fact: "Utilities increased by $7,250.", references: [{ ref: "cat:utilities", period: "current" }] }),
      obs({ topic: "expense_increase", title: "Taxes rose", fact: "Real estate taxes rose.", references: [{ ref: "cat:real_estate_taxes", period: "current" }] }),
      obs({ fact: "Parking fell.", references: [{ ref: "cat:parking_garage", period: "current" }] }),
      obs({ topic: "budget_difference", fact: "Over budget.", references: [{ ref: "total:noi", period: "current" }] }),
      obs({ fact: "No references." }),
    ],
    data_limitations: [],
  }, facts);
  assert.equal(result.summaryVerified, false);
  const p = result.observations.map((o) => o.problems.join(" "));
  assert.match(p[0]!, /\$7,250/);
  assert.match(p[1]!, /no cited expense rose/);
  assert.match(p[2]!, /not in the data/);
  assert.match(p[3]!, /not the approved budget/);
  assert.match(p[4]!, /cites no line items/);
  assert.equal(result.verifiedCount, 0);
});

test("XLSX fixture's hidden sheet carries the injection text that extraction must ignore", async () => {
  const wb = XLSX.read(await readFile(path.join(FIXTURE_DIR, fixtureByKey("westgate-2026-q3").file)));
  const hidden = wb.Workbook?.Sheets?.filter((s) => s.Hidden).map((s) => s.name) ?? [];
  assert.deepEqual(hidden, ["Notes"]);
});
