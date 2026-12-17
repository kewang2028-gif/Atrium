/**
 * Schemas for everything the Claude API returns in the statement workflow.
 * The same schema is sent to the API as a structured-output format and used
 * again on the server to validate the reply before anything is stored, so a
 * malformed or incomplete response is rejected rather than half-saved.
 *
 * Kept free of path aliases so Node's test runner can import it directly.
 */
import { z } from "zod";

/** Standard financial category codes (public.financial_categories). */
export const CATEGORY_CODES = [
  "gross_potential_rent", "loss_to_lease", "vacancy_loss", "concessions", "bad_debt",
  "percentage_rent", "expense_recoveries", "parking_income", "other_income",
  "payroll", "repairs_maintenance", "contract_services", "utilities", "real_estate_taxes", "insurance",
  "management_fees", "general_admin", "marketing_leasing", "turnover", "other_operating",
  "capital_expenditures", "tenant_improvements", "leasing_commissions",
  "debt_service", "other_non_operating",
] as const;

export type CategoryCode = (typeof CATEGORY_CODES)[number];

export const SECTIONS = ["revenue", "operating_expense", "capital", "non_operating", "other", "unknown"] as const;
export type StatementSection = (typeof SECTIONS)[number];

export const ROW_TYPES = ["line", "subtotal", "total", "heading"] as const;
export type RowType = (typeof ROW_TYPES)[number];

const isoDate = z.string().describe("ISO date YYYY-MM-DD");

// ---------------------------------------------------------------------------
// Extraction
// ---------------------------------------------------------------------------

export const ExtractedColumnSchema = z.object({
  key: z.string().describe("Short identifier for the column, e.g. 'c1'"),
  header: z.string().describe("Column heading exactly as printed"),
  kind: z.enum(["actual", "budget", "prior_period", "prior_year", "variance", "ytd", "month", "other"]),
  period_start: isoDate.nullable().describe("First day the column covers, when stated"),
  period_end: isoDate.nullable(),
});

export const ExtractedLineSchema = z.object({
  label: z.string().describe("Account or row name exactly as printed, without changes"),
  account_code: z.string().nullable().describe("Account number printed beside the row, if any"),
  section: z.enum(SECTIONS).describe("Section of the statement the row sits in, as the document presents it"),
  row_type: z.enum(ROW_TYPES).describe("'line' for an account row; 'subtotal'/'total' for sums; 'heading' for labels without values"),
  amount: z.number().nullable().describe("Value in the primary column, with the sign as printed (parentheses mean negative). Null if blank."),
  budget_amount: z.number().nullable().describe("Value in a budget column for the same period, if present"),
  prior_amount: z.number().nullable().describe("Value in a prior-period or prior-year column, if present"),
  monthly: z.array(z.object({ period: isoDate.describe("First day of the month"), amount: z.number() }))
    .describe("Per-month values when the document has one column per month; otherwise empty"),
  suggested_category: z.enum([...CATEGORY_CODES, "unmapped"]).describe("Closest standard category, or 'unmapped' if none fits"),
  confidence: z.number().describe("0 to 1: confidence in the suggested category"),
  mapping_reason: z.string().describe("One short sentence explaining the suggestion"),
  source_location: z.string().nullable().describe("Where the row is, e.g. 'page 1' or 'Sheet1 row 14'"),
});

export const ExtractionSchema = z.object({
  document: z.object({
    property_name_stated: z.string().nullable(),
    period_stated: z.string().nullable().describe("Reporting period as written in the document"),
    period_start: isoDate.nullable(),
    period_end: isoDate.nullable(),
    basis_stated: z.enum(["actual", "budget", "mixed", "unknown"]),
    currency: z.string().nullable(),
    units: z.enum(["ones", "thousands"]).describe("'thousands' only if the document states amounts are in thousands"),
    expense_sign: z.enum(["positive", "negative", "mixed"]).describe("How expenses are printed in the primary column"),
    columns: z.array(ExtractedColumnSchema),
    primary_column_key: z.string().nullable().describe("Column matching the requested period and basis"),
  }),
  lines: z.array(ExtractedLineSchema),
  reported_totals: z.object({
    total_revenue: z.number().nullable(),
    total_operating_expenses: z.number().nullable(),
    net_operating_income: z.number().nullable(),
  }).describe("Totals as printed in the document's primary column, sign as printed"),
  warnings: z.array(z.string()).describe("Anything unreadable, ambiguous or inconsistent"),
});

export type Extraction = z.infer<typeof ExtractionSchema>;
export type ExtractedLine = z.infer<typeof ExtractedLineSchema>;

/** Stored on operating_statements.extraction_meta. */
export const ExtractionMetaSchema = z.object({
  document: ExtractionSchema.shape.document,
  reported_totals: ExtractionSchema.shape.reported_totals,
  warnings: z.array(z.string()),
  input: z.object({
    kind: z.enum(["pdf", "spreadsheet", "csv"]),
    characters: z.number().nullable(),
    redactions: z.number(),
    truncated: z.boolean(),
  }),
  usage: z.object({ input_tokens: z.number(), output_tokens: z.number() }).nullable(),
});
export type ExtractionMeta = z.infer<typeof ExtractionMetaSchema>;

// ---------------------------------------------------------------------------
// Commentary
// ---------------------------------------------------------------------------

export const OBSERVATION_TOPICS = [
  "noi_performance", "revenue_reduction", "expense_increase", "margin_change",
  "budget_difference", "unusual_movement", "expense_control", "needs_attention",
] as const;

export const FactReferenceSchema = z.object({
  ref: z.string().describe("A fact id from the provided facts, e.g. 'cat:utilities' or 'line:12' or 'total:noi'"),
  period: z.enum(["current", "comparison"]).describe("Which period the cited figure belongs to"),
});

export const ObservationSchema = z.object({
  topic: z.enum(OBSERVATION_TOPICS),
  title: z.string().describe("Short heading"),
  fact: z.string().describe("Observed financial fact, using only figures from the facts provided"),
  possible_explanations: z.array(z.string()).describe("Possible reasons to investigate. Never stated as established fact. Empty if nothing can be suggested."),
  references: z.array(FactReferenceSchema).describe("Every fact id the observation relies on"),
  materiality: z.enum(["high", "medium", "low"]),
});

export const CommentarySchema = z.object({
  executive_summary: z.string().describe("3 to 5 sentences of observed facts only"),
  observations: z.array(ObservationSchema),
  data_limitations: z.array(z.string()).describe("What the facts cannot show, e.g. missing comparison data"),
});

export type Commentary = z.infer<typeof CommentarySchema>;
export type Observation = z.infer<typeof ObservationSchema>;
