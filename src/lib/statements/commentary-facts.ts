/**
 * The facts sent to the model for commentary, and the checks run on what
 * comes back. Pure functions.
 *
 * The model receives only computed figures (no file, no names of people, no
 * tenant records): totals, category variances, margins and the statement's
 * line items with their original labels. Each fact has an id; every
 * observation must cite the ids it relies on. Afterwards every dollar amount
 * and percentage in the text is matched against the facts, every cited id
 * must exist, and the direction of a claimed increase or reduction must agree
 * with the cited figures. Anything that fails is shown as unverified.
 */
import type { StatementLine } from "../finance/statements.ts";
import type { Commentary } from "./schema.ts";
import type { ComparisonWindow, VarianceResult } from "./variance.ts";

export interface Fact {
  id: string;
  label: string;
  kind: "total" | "category" | "line" | "ratio";
  section: string | null;
  unit: "usd" | "ratio";
  current: number | null;
  comparison: number | null;
  variance: number | null;
  pct: number | null;
  favourable: boolean | null;
  significant: boolean;
  /** For statement lines: values printed in the document's own budget / prior columns. */
  document_budget?: number | null;
  document_prior?: number | null;
  category?: string | null;
}

export interface CommentaryFacts {
  asset_class: string;
  statement: { type: string; basis: string; period: string; start: string; end: string };
  comparison: { kind: string; label: string } | null;
  comparison_unavailable_reason: string | null;
  thresholds: { pct: number; amount: number };
  facts: Fact[];
  validation_notes: string[];
  omitted_unmapped: { count: number; total: number };
}

export function buildFacts(input: {
  assetClass: string;
  statement: CommentaryFacts["statement"];
  comparison: ComparisonWindow | null;
  comparisonUnavailable: string | null;
  variance: VarianceResult;
  categorySections: Map<string, string>;
  lines: Array<{ lineOrder: number; label: string; category: string | null; actualAmount: number | null; budgetAmount: number | null; priorAmount: number | null; rowType: string; mappingStatus: string }>;
  validationNotes: string[];
  omitted: { count: number; total: number };
  thresholds: { pct: number; amount: number };
}): CommentaryFacts {
  const v = input.variance;
  const fromLine = (l: StatementLine, kind: Fact["kind"], id: string, section: string | null): Fact => ({
    id, label: l.label, kind, section, unit: "usd",
    current: l.actual, comparison: l.budget,
    variance: l.variance ? l.variance.amount : null, pct: l.variance?.pct ?? null,
    favourable: l.variance?.favourable ?? null,
    significant: v.significant.some((s) => s.key === l.key),
  });
  const facts: Fact[] = [];
  const totalsMap: Record<string, [string, string]> = {
    total_revenue: ["total:revenue", "revenue"], total_opex: ["total:operating_expenses", "operating_expense"], noi: ["total:noi", "noi"],
  };
  for (const l of v.lines) {
    if (l.kind === "line") facts.push(fromLine(l, "category", `cat:${l.key}`, input.categorySections.get(l.key) ?? null));
    else if (totalsMap[l.key]) facts.push(fromLine(l, "total", totalsMap[l.key]![0], totalsMap[l.key]![1]));
    else if (l.key === "rental_revenue") facts.push(fromLine(l, "total", "total:rental_revenue", "revenue"));
  }
  const m = v.margins;
  facts.push({
    id: "ratio:noi_margin", label: "NOI margin (NOI / operating revenue)", kind: "ratio", section: null, unit: "ratio",
    current: m.noiMarginCurrent, comparison: m.noiMarginComparison, variance: m.noiMarginChange, pct: null,
    favourable: m.noiMarginChange === null || m.noiMarginChange === 0 ? null : m.noiMarginChange > 0, significant: false,
  });
  facts.push({
    id: "ratio:expense_ratio", label: "Operating expense ratio (expenses / operating revenue)", kind: "ratio", section: null, unit: "ratio",
    current: m.expenseRatioCurrent, comparison: m.expenseRatioComparison,
    variance: m.expenseRatioCurrent !== null && m.expenseRatioComparison !== null ? m.expenseRatioCurrent - m.expenseRatioComparison : null,
    pct: null, favourable: null, significant: false,
  });
  for (const l of input.lines) {
    if (l.rowType !== "line" || l.mappingStatus === "excluded") continue;
    facts.push({
      id: `line:${l.lineOrder}`, label: l.label, kind: "line", section: l.category ? input.categorySections.get(l.category) ?? null : null,
      unit: "usd", current: l.actualAmount, comparison: null, variance: null, pct: null, favourable: null, significant: false,
      document_budget: l.budgetAmount, document_prior: l.priorAmount, category: l.category,
    });
  }
  return {
    asset_class: input.assetClass,
    statement: input.statement,
    comparison: input.comparison ? { kind: input.comparison.kind, label: input.comparison.label } : null,
    comparison_unavailable_reason: input.comparisonUnavailable,
    thresholds: input.thresholds,
    facts,
    validation_notes: input.validationNotes,
    omitted_unmapped: input.omitted,
  };
}

// ---------------------------------------------------------------------------
// Verification
// ---------------------------------------------------------------------------

export interface Figure {
  raw: string;
  value: number;
  kind: "usd" | "pct" | "pp";
  tolerance: number;
}

const MONEY_RE = /\$\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?\s?(k|K|m|M|thousand|million)?\b/g;
const PCT_RE = /(\d+(?:\.(\d+))?)\s?%/g;
const PP_RE = /(\d+(?:\.(\d+))?)\s?(?:pp|percentage points?)\b/gi;

/** Dollar amounts, percentages and percentage-point changes written in a text. */
export function extractFigures(text: string): Figure[] {
  const out: Figure[] = [];
  for (const m of text.matchAll(MONEY_RE)) {
    const whole = m[1]!.replace(/,/g, "");
    const decimals = m[2]?.length ?? 0;
    const unit = (m[3] ?? "").toLowerCase();
    const scale = unit === "k" || unit === "thousand" ? 1e3 : unit === "m" || unit === "million" ? 1e6 : 1;
    const value = Number(`${whole}${m[2] ? `.${m[2]}` : ""}`) * scale;
    out.push({ raw: m[0].trim(), value, kind: "usd", tolerance: Math.max(0.5 * 10 ** -decimals * scale, 0.005) + 0.01 });
  }
  for (const m of text.matchAll(PCT_RE)) {
    const decimals = m[2]?.length ?? 0;
    out.push({ raw: m[0].trim(), value: Number(m[1]), kind: "pct", tolerance: 0.5 * 10 ** -decimals + 1e-9 });
  }
  for (const m of text.matchAll(PP_RE)) {
    const decimals = m[2]?.length ?? 0;
    out.push({ raw: m[0].trim(), value: Number(m[1]), kind: "pp", tolerance: 0.5 * 10 ** -decimals + 1e-9 });
  }
  return out;
}

function candidateValues(facts: Fact[], kind: Figure["kind"]): number[] {
  const vals: number[] = [];
  for (const f of facts) {
    if (kind === "usd" && f.unit === "usd") {
      for (const x of [f.current, f.comparison, f.variance, f.document_budget ?? null, f.document_prior ?? null]) if (x !== null && x !== undefined) vals.push(Math.abs(x));
    }
    if (kind === "pct") {
      if (f.pct !== null) vals.push(Math.abs(f.pct * 100));
      if (f.unit === "ratio") for (const x of [f.current, f.comparison]) if (x !== null) vals.push(Math.abs(x * 100));
    }
    if ((kind === "pp" || kind === "pct") && f.unit === "ratio" && f.variance !== null) vals.push(Math.abs(f.variance * 100));
  }
  return vals;
}

function matchFigure(fig: Figure, preferred: Fact[], all: Fact[]): boolean {
  const hit = (vals: number[]) => vals.some((v) => Math.abs(v - fig.value) <= fig.tolerance);
  return hit(candidateValues(preferred, fig.kind)) || hit(candidateValues(all, fig.kind));
}

export interface ObservationCheck {
  index: number;
  verified: boolean;
  problems: string[];
}

export interface CommentaryVerification {
  summaryVerified: boolean;
  summaryProblems: string[];
  observations: ObservationCheck[];
  verifiedCount: number;
  total: number;
}

export function verifyCommentary(c: Commentary, facts: CommentaryFacts): CommentaryVerification {
  const byId = new Map(facts.facts.map((f) => [f.id, f]));
  const unmatched = (text: string, preferred: Fact[]) =>
    extractFigures(text).filter((fig) => !matchFigure(fig, preferred, facts.facts)).map((fig) => `Figure "${fig.raw}" does not match any computed value.`);

  const summaryProblems = unmatched(c.executive_summary, []);
  const observations = c.observations.map((o, index): ObservationCheck => {
    const problems: string[] = [];
    const cited: Fact[] = [];
    if (o.references.length === 0) problems.push("The observation cites no line items or totals.");
    for (const r of o.references) {
      const f = byId.get(r.ref);
      if (!f) { problems.push(`Cites "${r.ref}", which is not in the data.`); continue; }
      if (r.period === "comparison" && f.comparison === null) problems.push(`Cites the comparison value of "${f.label}", which has none.`);
      cited.push(f);
    }
    problems.push(...unmatched(`${o.title} ${o.fact}`, cited));

    const withVariance = cited.filter((f) => f.variance !== null);
    if (o.topic === "expense_increase" && !withVariance.some((f) => (f.section === "operating_expense" || f.id === "total:operating_expenses") && f.variance! > 0)) {
      problems.push("Described as an expense increase, but no cited expense rose against the comparison.");
    }
    if (o.topic === "revenue_reduction" && !withVariance.some((f) => (f.section === "revenue" || f.id === "total:revenue" || f.id === "total:rental_revenue") && f.variance! < 0)) {
      problems.push("Described as a revenue reduction, but no cited revenue fell against the comparison.");
    }
    if (o.topic === "budget_difference" && facts.comparison?.kind !== "budget") {
      problems.push("Refers to a budget difference, but the comparison is not the approved budget.");
    }
    return { index, verified: problems.length === 0, problems };
  });
  return {
    summaryVerified: summaryProblems.length === 0,
    summaryProblems,
    observations,
    verifiedCount: observations.filter((o) => o.verified).length,
    total: observations.length,
  };
}
