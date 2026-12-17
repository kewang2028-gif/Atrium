/**
 * Turns a validated extraction into statement lines ready to store, and
 * suggests a mapping for each line. Pure functions: no I/O, decimal-safe.
 *
 * Principles
 * - The label and value read from the document are kept exactly as printed
 *   (source_label, source_amount). Nothing is dropped: subtotals, totals and
 *   headings are stored too, marked as not posted, so they can be used to
 *   reconcile and so a user can reclassify them.
 * - The amount to post (actual_amount) follows the ledger convention: income
 *   and expense positive, contra revenue (vacancy, concessions, bad debt,
 *   loss to lease) negative. When that differs from the printed sign, the line
 *   says so in its notes.
 * - A mapping is only "suggested" when the evidence is strong (a saved
 *   preference, or a confident AI suggestion with a matching GL account and a
 *   consistent section). Everything else is flagged for human review.
 */
import { fromCents, toCents } from "../finance/money.ts";
import type { CategoryCode, Extraction, ExtractedLine, RowType, StatementSection } from "./schema.ts";

export interface CategoryInfo {
  code: string;
  name: string;
  section: "revenue" | "operating_expense" | "capital" | "non_operating";
  isContra: boolean;
}

export interface AccountInfo {
  id: string;
  accountNumber: string;
  name: string;
  category: string;
  assetClass: string | null;
  isActive: boolean;
}

export interface MappingRule {
  normalizedLabel: string;
  assetClass: string | null;
  glAccountId: string;
}

export type MappingStatus = "suggested" | "needs_review" | "approved" | "excluded";

export interface PeriodAmount {
  period: string;
  /** Normalized amount to post. */
  amount: number;
  /** Value as printed in the document's month column. */
  source?: number;
}

export interface PreparedLine {
  line_order: number;
  line_label: string;
  source_label: string;
  source_account_code: string | null;
  source_amount: number | null;
  source_location: string | null;
  section: StatementSection;
  row_type: RowType;
  actual_amount: number | null;
  budget_amount: number | null;
  prior_period_amount: number | null;
  period_amounts: PeriodAmount[] | null;
  suggested_category: string | null;
  suggested_gl_account_id: string | null;
  gl_account_id: string | null;
  category: string | null;
  mapping_confidence: number | null;
  mapping_source: "ai" | "preference" | null;
  mapping_status: MappingStatus;
  mapping_reason: string | null;
  notes: string | null;
}

/** Minimum AI confidence for a mapping to be pre-filled as "suggested". */
export const SUGGEST_CONFIDENCE = 0.8;

/**
 * Label used to match saved mapping preferences: lower case, "&" as "and",
 * punctuation and account numbers removed, single spaces.
 */
export function normalizeLabel(label: string): string {
  return label
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/^\s*\d{3,8}(?:[-.]\d{1,6})?\s+/, "") // leading account number
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}

const EXPENSE_SECTIONS = new Set(["operating_expense", "capital", "non_operating"]);

const ISO_DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function validDate(v: string | null): string | null {
  if (!v || !ISO_DATE.test(v)) return null;
  const d = new Date(`${v}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? null : v;
}

/**
 * Checks what the JSON schema cannot express (the API strips numeric ranges
 * and formats): dates must be real dates, amounts finite, confidence within
 * 0..1. Invalid values are cleared, never guessed, and each is reported.
 */
export function sanitizeExtraction(input: Extraction): { extraction: Extraction; warnings: string[] } {
  const warnings: string[] = [];
  const doc = input.document;
  const fixDate = (v: string | null, what: string) => {
    const ok = validDate(v);
    if (v && !ok) warnings.push(`Ignored an invalid ${what} date returned by the extraction ("${v}").`);
    return ok;
  };
  const finite = (v: number | null, where: string) => {
    if (v === null) return null;
    if (!Number.isFinite(v) || Math.abs(v) >= 1e13) {
      warnings.push(`Ignored an invalid amount on ${where}.`);
      return null;
    }
    return v;
  };
  const document = {
    ...doc,
    period_start: fixDate(doc.period_start, "period start"),
    period_end: fixDate(doc.period_end, "period end"),
    columns: doc.columns.map((c) => ({ ...c, period_start: fixDate(c.period_start, "column"), period_end: fixDate(c.period_end, "column") })),
  };
  const lines = input.lines.map((l, i) => {
    const where = `row ${i + 1} ("${l.label}")`;
    const monthly = l.monthly.flatMap((m) => {
      const period = validDate(m.period);
      const amount = finite(m.amount, where);
      if (!period || amount === null) {
        warnings.push(`Ignored an invalid monthly value on ${where}.`);
        return [];
      }
      return [{ period: `${period.slice(0, 7)}-01`, amount }];
    });
    const confidence = Number.isFinite(l.confidence) ? Math.min(1, Math.max(0, l.confidence)) : 0;
    return {
      ...l,
      amount: finite(l.amount, where),
      budget_amount: finite(l.budget_amount, where),
      prior_amount: finite(l.prior_amount, where),
      monthly,
      confidence,
    };
  });
  const t = input.reported_totals;
  return {
    extraction: {
      ...input,
      document,
      lines,
      reported_totals: {
        total_revenue: finite(t.total_revenue, "reported total revenue"),
        total_operating_expenses: finite(t.total_operating_expenses, "reported total operating expenses"),
        net_operating_income: finite(t.net_operating_income, "reported NOI"),
      },
    },
    warnings,
  };
}

/** Printed value -> dollars in ones, exact to the cent. */
export function scaleAmount(value: number, units: "ones" | "thousands"): number {
  return fromCents(toCents(units === "thousands" ? value * 1000 : value));
}

/**
 * Ledger sign for a printed amount. Contra revenue is always negative;
 * expenses printed as negatives (some reports show them that way) become
 * positive; everything else keeps its printed sign.
 */
export function normalizeSign(
  value: number,
  ctx: { category: CategoryInfo | null; section: StatementSection; expenseSign: "positive" | "negative" | "mixed" },
): number {
  const { category, section, expenseSign } = ctx;
  if (category?.isContra) return -Math.abs(value);
  const isExpense = category ? EXPENSE_SECTIONS.has(category.section) : EXPENSE_SECTIONS.has(section);
  if (isExpense && expenseSign === "negative") return value === 0 ? 0 : -value;
  return value;
}

/**
 * Recomputes a line's amounts from the printed values after its category
 * changes (a remap can change the ledger sign, e.g. to contra revenue).
 */
export function renormalizeLine(input: {
  sourceAmount: number | null;
  periodAmounts: PeriodAmount[] | null;
  section: StatementSection;
  category: CategoryInfo | null;
  units: "ones" | "thousands";
  expenseSign: "positive" | "negative" | "mixed";
}): { actual: number | null; periodAmounts: PeriodAmount[] | null } {
  const ctx = { category: input.category, section: input.section, expenseSign: input.expenseSign };
  const norm = (v: number) => normalizeSign(scaleAmount(v, input.units), ctx);
  const periodAmounts = input.periodAmounts?.map((p) => (p.source === undefined ? p : { ...p, amount: norm(p.source) })) ?? null;
  let actual: number | null = input.sourceAmount === null ? null : norm(input.sourceAmount);
  if (actual === null && periodAmounts?.length && periodAmounts.every((p) => p.source !== undefined)) {
    actual = fromCents(periodAmounts.reduce((s, p) => s + toCents(p.amount), 0));
  }
  return { actual, periodAmounts };
}

/** Picks the GL account for a category: asset-class specific first, then general, lowest number. */
export function accountForCategory(category: string, assetClass: string | null, accounts: AccountInfo[]): AccountInfo | null {
  const candidates = accounts.filter((a) => a.isActive && a.category === category && (a.assetClass === null || a.assetClass === assetClass));
  candidates.sort((a, b) =>
    (a.assetClass === assetClass ? 0 : 1) - (b.assetClass === assetClass ? 0 : 1) || a.accountNumber.localeCompare(b.accountNumber));
  return candidates[0] ?? null;
}

export function findRule(label: string, assetClass: string | null, rules: MappingRule[]): MappingRule | null {
  const key = normalizeLabel(label);
  if (!key) return null;
  return rules.find((r) => r.normalizedLabel === key && r.assetClass === assetClass)
    ?? rules.find((r) => r.normalizedLabel === key && r.assetClass === null)
    ?? null;
}

function sectionsAgree(docSection: StatementSection, category: CategoryInfo): boolean {
  if (docSection === "unknown" || docSection === "other") return true;
  return docSection === category.section;
}

export function prepareLines(input: {
  extraction: Extraction;
  categories: CategoryInfo[];
  accounts: AccountInfo[];
  rules: MappingRule[];
  assetClass: string | null;
}): PreparedLine[] {
  const { extraction, categories, accounts, rules, assetClass } = input;
  const units = extraction.document.units;
  const expenseSign = extraction.document.expense_sign;
  const catByCode = new Map(categories.map((c) => [c.code, c]));
  const accountById = new Map(accounts.map((a) => [a.id, a]));

  return extraction.lines.map((line: ExtractedLine, index: number): PreparedLine => {
    const base = {
      line_order: index + 1,
      line_label: line.label.trim() || `(unlabelled row ${index + 1})`,
      source_label: line.label,
      source_account_code: line.account_code,
      source_amount: line.amount === null ? null : fromCents(toCents(line.amount)),
      source_location: line.source_location,
      section: line.section,
      row_type: line.row_type,
    };

    if (line.row_type !== "line") {
      // Kept for reconciliation and review; never posted.
      const scaled = line.amount === null ? null : scaleAmount(line.amount, units);
      return {
        ...base,
        actual_amount: scaled, budget_amount: null, prior_period_amount: null, period_amounts: null,
        suggested_category: null, suggested_gl_account_id: null, gl_account_id: null, category: null,
        mapping_confidence: null, mapping_source: null, mapping_status: "excluded",
        mapping_reason: null,
        notes: line.row_type === "heading" ? "Heading row: no value to post." : `${line.row_type === "total" ? "Total" : "Subtotal"} row: used to check totals, not posted.`,
      };
    }

    // 1. Saved preference, 2. AI suggestion.
    const rule = findRule(line.label, assetClass, rules);
    const ruleAccount = rule ? accountById.get(rule.glAccountId) ?? null : null;
    const aiCategory = line.suggested_category === "unmapped" ? null : (line.suggested_category as CategoryCode);
    const aiAccount = aiCategory ? accountForCategory(aiCategory, assetClass, accounts) : null;

    const account = ruleAccount && ruleAccount.isActive ? ruleAccount : aiAccount;
    const categoryCode = account?.category ?? aiCategory ?? null;
    const category = categoryCode ? catByCode.get(categoryCode) ?? null : null;

    const reasons: string[] = [];
    let status: MappingStatus = "suggested";
    let source: "ai" | "preference" | null = ruleAccount?.isActive ? "preference" : aiCategory ? "ai" : null;
    let confidence: number | null = source === "preference" ? 1 : Math.min(1, Math.max(0, line.confidence));

    if (source === "preference") {
      reasons.push(`Saved mapping preference: ${ruleAccount!.accountNumber} ${ruleAccount!.name}.`);
    } else if (!aiCategory) {
      status = "needs_review";
      source = null;
      confidence = null;
      reasons.push("No standard category fits this line; choose an account or create one.");
    } else {
      reasons.push(line.mapping_reason);
      if (!aiAccount) {
        status = "needs_review";
        reasons.push(`No active GL account rolls up to ${catByCode.get(aiCategory)?.name ?? aiCategory}; create one or choose another.`);
      }
      if (line.confidence < SUGGEST_CONFIDENCE) {
        status = "needs_review";
        reasons.push(`Low confidence (${Math.round(line.confidence * 100)}%).`);
      }
    }
    if (category && !sectionsAgree(line.section, category)) {
      status = "needs_review";
      reasons.push(`The document lists this under ${line.section.replace("_", " ")}, but ${category.name} is ${category.section.replace("_", " ")}.`);
    }
    if (category && (category.section === "capital" || category.section === "non_operating")) {
      status = "needs_review";
      reasons.push("Below NOI: confirm it should be excluded from NOI.");
    }
    // A row with month columns but no printed total: the total is the exact
    // sum of the printed months (not an estimate), and the line says so.
    const monthlyTotal = line.amount === null && line.monthly.length
      ? fromCents(line.monthly.reduce((s, m) => s + toCents(m.amount), 0))
      : null;
    const amount = line.amount ?? monthlyTotal;
    if (amount === null) {
      status = "needs_review";
      reasons.push("No value was read for this line.");
    }

    const signCtx = { category, section: line.section, expenseSign };
    const norm = (v: number | null) => (v === null ? null : normalizeSign(scaleAmount(v, units), signCtx));
    const actual = norm(amount);
    const notes: string[] = [];
    if (units === "thousands") notes.push("Document amounts are in thousands; scaled to dollars.");
    if (monthlyTotal !== null) notes.push("No total was printed; the total is the sum of the monthly columns.");
    if (actual !== null && amount !== null && Math.sign(actual) !== Math.sign(amount) && actual !== 0) {
      notes.push(category?.isContra ? "Sign set negative: contra revenue reduces revenue." : "Sign reversed: the document prints expenses as negatives.");
    }

    const periodAmounts = line.monthly.length
      ? line.monthly.map((m) => ({ period: m.period.slice(0, 7) + "-01", amount: norm(m.amount)!, source: m.amount }))
      : null;

    return {
      ...base,
      actual_amount: actual,
      budget_amount: norm(line.budget_amount),
      prior_period_amount: norm(line.prior_amount),
      period_amounts: periodAmounts,
      suggested_category: categoryCode,
      suggested_gl_account_id: account?.id ?? null,
      gl_account_id: account?.id ?? null,
      category: categoryCode,
      mapping_confidence: confidence,
      mapping_source: source,
      mapping_status: status,
      mapping_reason: reasons.join(" "),
      notes: notes.length ? notes.join(" ") : null,
    };
  });
}
