"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { describeDbError, fail, notChanged, ok, type ActionResult } from "@/lib/actions/result";
import { authorize, f, isFailure, parseForm } from "@/lib/actions/server";
import { fetchAll } from "@/lib/data/db";
import { fromCents, scaleMoney, toCents } from "@/lib/finance/money";
import { addMonths, fiscalYearPeriods } from "@/lib/finance/periods";

const ASSET_CLASSES = ["multifamily", "retail", "office"] as const;
const PLANS = ["core_hold", "value_add", "repositioning", "lease_up", "disposition"] as const;
const STATUSES = ["active", "under_contract", "in_development", "disposed"] as const;

// ---------------------------------------------------------------------------
// Properties
// ---------------------------------------------------------------------------

const propertySchema = z.object({
  name: f.text(160, "Name"),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,20}$/, "Use 2–20 letters, numbers or hyphens."),
  asset_class: z.enum(ASSET_CLASSES, { error: "Choose an asset class." }),
  portfolio_id: f.optionalUuid(),
  address_line1: f.text(200, "Address"),
  address_line2: f.optionalText(200),
  city: f.text(100, "City"),
  state_region: f.text(60, "State"),
  postal_code: f.text(20, "Postal code"),
  market: f.optionalText(100),
  submarket: f.optionalText(100),
  year_built: f.optionalNumber("Year built", 1800, 2100, true),
  rentable_sf: f.optionalNumber("Rentable SF", 0, 100_000_000),
  unit_count: f.optionalNumber("Unit count", 0, 100_000, true),
  acquisition_date: f.optionalDate(),
  acquisition_price: f.optionalMoney("Acquisition price"),
  current_valuation: f.optionalMoney("Current valuation"),
  valuation_date: f.optionalDate(),
  debt_balance: f.optionalMoney("Debt balance").transform((v) => v ?? 0),
  business_plan: z.enum(PLANS),
  status: z.enum(STATUSES),
  property_manager_id: f.optionalUuid(),
  description: f.optionalText(4000),
  ownership_entity: f.optionalText(200),
  ownership_pct: f.optionalNumber("Ownership %", 0.01, 100).transform((v) => v ?? 100),
}).refine((v) => !v.current_valuation || v.valuation_date, { path: ["valuation_date"], message: "Add the date of the valuation." });

export async function saveProperty(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("property.write");
  if (isFailure(ctx)) return ctx;
  const parsed = parseForm(propertySchema, formData);
  if ("ok" in parsed) return parsed;
  // A role limited to assigned properties manages what it creates and cannot
  // hand a property to someone else (the database enforces the same rule).
  if (ctx.session.active.propertyScope === "assigned") parsed.property_manager_id = ctx.userId;
  const id = formData.get("id");
  if (id) {
    const { error, count } = await ctx.supabase.from("properties").update(parsed, { count: "exact" }).eq("id", String(id)).eq("organization_id", ctx.orgId);
    if (error) return fail(describeDbError(error, "property"));
    if (!count) return notChanged("property");
    revalidatePath("/", "layout");
    return ok("Property saved.");
  }
  const { data, error } = await ctx.supabase.from("properties").insert({ ...parsed, organization_id: ctx.orgId }).select("id").single();
  if (error) return fail(describeDbError(error, "property"));
  revalidatePath("/", "layout");
  redirect(`/asset-management/${data.id}`);
}

// ---------------------------------------------------------------------------
// Monthly actuals (manual entries)
// ---------------------------------------------------------------------------

export async function postActuals(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("financials.write");
  if (isFailure(ctx)) return ctx;
  const base = parseForm(z.object({ property_id: f.uuid("Property"), period: f.month("Month"), description: f.optionalText(500) }), formData);
  if ("ok" in base) return base;
  const amount = f.optionalMoney("Amount", { allowNegative: true });
  const rows: Array<{ gl_account_id: string; amount: number }> = [];
  const fieldErrors: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("amt_")) continue;
    const r = amount.safeParse(value);
    if (!r.success) fieldErrors[key] = r.error.issues[0]!.message;
    else if (r.data !== null && r.data !== 0) rows.push({ gl_account_id: key.slice(4), amount: r.data });
  }
  if (Object.keys(fieldErrors).length) return fail("Check the highlighted amounts.", fieldErrors);
  if (rows.length === 0) return fail("Enter at least one non-zero amount.");
  const { error } = await ctx.supabase.from("financial_records").insert(
    rows.map((r) => ({
      ...r, organization_id: ctx.orgId, property_id: base.property_id, period: base.period, source: "manual",
      description: base.description, created_by: ctx.userId,
    })),
  );
  if (error) return fail(describeDbError(error, "financial entry"));
  revalidatePath("/", "layout");
  return ok(`Posted ${rows.length} ${rows.length === 1 ? "entry" : "entries"} to ${base.period.slice(0, 7)}.`);
}

export async function deleteManualEntry(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("financials.write");
  if (isFailure(ctx)) return ctx;
  const id = String(formData.get("id") ?? "");
  const { error, count } = await ctx.supabase.from("financial_records").delete({ count: "exact" })
    .eq("id", id).eq("organization_id", ctx.orgId).eq("source", "manual");
  if (error) return fail(describeDbError(error, "financial entry"));
  if (!count) return fail("The entry was not found, or it is an imported record that cannot be deleted here.");
  revalidatePath("/", "layout");
  return ok("Entry deleted.");
}

// ---------------------------------------------------------------------------
// Budgets
// ---------------------------------------------------------------------------

const newBudgetSchema = z.object({
  property_id: f.uuid("Property"),
  fiscal_year: f.optionalNumber("Fiscal year", 2000, 2100, true).refine((v) => v !== null, "Fiscal year is required."),
  version_name: f.text(60, "Version name"),
  source: z.enum(["blank", "copy_budget", "prior_actuals"]),
  source_budget_id: f.optionalUuid(),
  growth_pct: f.optionalNumber("Growth %", -50, 100).transform((v) => v ?? 0),
  notes: f.optionalText(2000),
});

export async function createBudget(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("budgets.write");
  if (isFailure(ctx)) return ctx;
  const v = parseForm(newBudgetSchema, formData);
  if ("ok" in v) return v;
  const fy = v.fiscal_year!;
  const factor = 1 + v.growth_pct / 100;
  // Exact cents, rounded half away from zero.
  const scale = (amount: number | string) => scaleMoney(amount, factor);
  let lines: Array<{ gl_account_id: string; period: string; amount: number }> = [];
  try {
    if (v.source === "copy_budget") {
      if (!v.source_budget_id) return fail("Choose the budget to copy.", { source_budget_id: "Choose a budget." });
      const srcBudget = await ctx.supabase.from("budgets").select("fiscal_year").eq("organization_id", ctx.orgId).eq("id", v.source_budget_id).maybeSingle();
      if (srcBudget.error || !srcBudget.data) return fail("The budget to copy was not found.");
      const shift = (fy - Number(srcBudget.data.fiscal_year)) * 12;
      // Paged: the API returns at most 1,000 rows per request.
      const src = await fetchAll<{ gl_account_id: string; period: string; amount: string | number }>("budget lines", (a, b) =>
        ctx.supabase.from("budget_lines").select("gl_account_id, period, amount")
          .eq("organization_id", ctx.orgId).eq("budget_id", v.source_budget_id!).order("id").range(a, b) as never);
      lines = src.map((l) => ({ gl_account_id: String(l.gl_account_id), period: addMonths(String(l.period), shift), amount: scale(l.amount) }));
    } else if (v.source === "prior_actuals") {
      // The prior fiscal year's monthly actuals by account, rolled forward 12 months.
      const prior = fiscalYearPeriods(fy - 1, ctx.session.active.organization.fiscalYearStartMonth);
      const src = await fetchAll<{ gl_account_id: string; period: string; amount: string | number }>("actuals", (a, b) =>
        ctx.supabase.from("financial_records").select("gl_account_id, period, amount")
          .eq("organization_id", ctx.orgId).eq("property_id", v.property_id).gte("period", prior[0]!).lte("period", prior[prior.length - 1]!)
          .order("id").range(a, b) as never);
      const byKey = new Map<string, number>();
      for (const r of src) {
        const key = `${r.gl_account_id}|${addMonths(String(r.period), 12)}`;
        byKey.set(key, (byKey.get(key) ?? 0) + toCents(r.amount));
      }
      lines = [...byKey.entries()].map(([key, cents]) => {
        const [gl, period] = key.split("|");
        return { gl_account_id: gl!, period: period!, amount: scale(fromCents(cents)) };
      });
      if (lines.length === 0) {
        return fail(`No actuals were recorded for FY${fy - 1}, so there is nothing to roll forward. Start from a blank budget instead.`);
      }
    }
  } catch (e) {
    return fail(e instanceof Error ? `The source figures could not be read: ${e.message}` : "The source figures could not be read.");
  }
  // The budget and its lines are written in one database transaction.
  const { data: budgetId, error } = await ctx.supabase.rpc("create_budget", {
    p_budget: { organization_id: ctx.orgId, property_id: v.property_id, fiscal_year: fy, version_name: v.version_name, notes: v.notes },
    p_lines: lines,
  });
  if (error) return fail(describeDbError(error, "budget"));
  revalidatePath("/", "layout");
  redirect(`/asset-management/${v.property_id}?tab=budget&budget=${String(budgetId)}`);
}

/** Saves the monthly grid of a draft budget. Blank cells remove the line. */
export async function saveBudgetLines(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("budgets.write");
  if (isFailure(ctx)) return ctx;
  const budgetId = String(formData.get("budget_id") ?? "");
  const { data: budget, error: bErr } = await ctx.supabase.from("budgets").select("id, status").eq("id", budgetId).eq("organization_id", ctx.orgId).single();
  if (bErr || !budget) return fail("The budget was not found.");
  if (budget.status !== "draft") return fail("Only draft budgets can be edited. Return the budget to draft first.");

  const amount = f.optionalMoney("Amount", { allowNegative: true });
  const upserts: Array<{ gl_account_id: string; period: string; amount: number }> = [];
  const removals: Array<{ gl_account_id: string; period: string }> = [];
  const fieldErrors: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    const m = /^cell_([0-9a-f-]{36})_(\d{4}-\d{2}-01)$/.exec(key);
    if (!m) continue;
    const r = amount.safeParse(value);
    if (!r.success) { fieldErrors[key] = r.error.issues[0]!.message; continue; }
    if (r.data === null) removals.push({ gl_account_id: m[1]!, period: m[2]! });
    else upserts.push({ gl_account_id: m[1]!, period: m[2]!, amount: r.data });
  }
  if (Object.keys(fieldErrors).length) return fail(`${Object.keys(fieldErrors).length} cell(s) are not valid amounts (numbers with at most 2 decimals).`, fieldErrors);
  // All cells are saved in one transaction: a failure leaves the grid as it was.
  const { error } = await ctx.supabase.rpc("save_budget_lines", { p_budget: budgetId, p_upserts: upserts, p_removals: removals });
  if (error) return fail(describeDbError(error, "budget line"));
  revalidatePath("/", "layout");
  return ok("Budget saved.");
}

const TRANSITIONS: Record<string, { to: string; permission: "budgets.write" | "budgets.approve"; from: string[]; message: string }> = {
  submit: { to: "submitted", permission: "budgets.write", from: ["draft"], message: "Budget submitted for approval." },
  approve: { to: "approved", permission: "budgets.approve", from: ["draft", "submitted"], message: "Budget approved. It is now the budget of record for its fiscal year." },
  return: { to: "draft", permission: "budgets.write", from: ["submitted"], message: "Budget returned to draft." },
  reopen: { to: "draft", permission: "budgets.approve", from: ["approved"], message: "Approval withdrawn; the budget is a draft again." },
  archive: { to: "archived", permission: "budgets.approve", from: ["approved", "draft", "submitted"], message: "Budget archived." },
};

export async function transitionBudget(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const t = TRANSITIONS[String(formData.get("transition") ?? "")];
  if (!t) return fail("Unknown budget action.");
  const ctx = await authorize(t.permission);
  if (isFailure(ctx)) return ctx;
  const budgetId = String(formData.get("budget_id") ?? "");
  const { data: budget } = await ctx.supabase.from("budgets").select("status").eq("id", budgetId).eq("organization_id", ctx.orgId).single();
  if (!budget) return fail("The budget was not found.");
  if (!t.from.includes(String(budget.status))) return fail(`A ${budget.status} budget cannot be changed this way.`);
  const patch = t.to === "approved"
    ? { status: "approved", approved_at: new Date().toISOString() }
    : { status: t.to, approved_at: null, approved_by: null };
  const { error, count } = await ctx.supabase.from("budgets").update(patch, { count: "exact" }).eq("id", budgetId).eq("organization_id", ctx.orgId);
  if (error) return fail(describeDbError(error, "budget"));
  if (!count) return notChanged("budget");
  revalidatePath("/", "layout");
  return ok(t.message);
}

export async function deleteBudget(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("budgets.write");
  if (isFailure(ctx)) return ctx;
  const budgetId = String(formData.get("budget_id") ?? "");
  const propertyId = String(formData.get("property_id") ?? "");
  const { error, count } = await ctx.supabase.from("budgets").delete({ count: "exact" })
    .eq("id", budgetId).eq("organization_id", ctx.orgId).eq("status", "draft");
  if (error) return fail(describeDbError(error, "budget"));
  if (!count) return fail("Only draft budgets can be deleted.");
  revalidatePath("/", "layout");
  redirect(`/asset-management/${propertyId}?tab=budget`);
}

// ---------------------------------------------------------------------------
// Capital projects
// ---------------------------------------------------------------------------

const projectSchema = z.object({
  property_id: f.uuid("Property"),
  name: f.text(160, "Name"),
  description: f.optionalText(4000),
  category: z.enum(["capital_expenditures", "tenant_improvements", "leasing_commissions"]),
  status: z.enum(["planned", "approved", "in_progress", "completed", "on_hold", "cancelled"]),
  approved_budget: f.money("Approved budget"),
  start_date: f.optionalDate(),
  target_completion_date: f.optionalDate(),
  completed_date: f.optionalDate(),
})
  .refine((v) => (v.status === "completed") === Boolean(v.completed_date), { path: ["completed_date"], message: "A completed project needs a completion date (and only completed projects have one)." })
  .refine((v) => !v.start_date || !v.target_completion_date || v.target_completion_date >= v.start_date, { path: ["target_completion_date"], message: "Target completion must be on or after the start date." });

export async function saveCapitalProject(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("budgets.write");
  if (isFailure(ctx)) return ctx;
  const v = parseForm(projectSchema, formData);
  if ("ok" in v) return v;
  const id = formData.get("id");
  const { error, count } = id
    ? await ctx.supabase.from("capital_projects").update(v, { count: "exact" }).eq("id", String(id)).eq("organization_id", ctx.orgId)
    : await ctx.supabase.from("capital_projects").insert({ ...v, organization_id: ctx.orgId, created_by: ctx.userId, project_number: "" }, { count: "exact" });
  if (error) return fail(describeDbError(error, "capital project"));
  if (!count) return notChanged("capital project");
  revalidatePath("/", "layout");
  return ok(id ? "Project saved." : "Project created.");
}

export async function deleteCapitalProject(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("budgets.write");
  if (isFailure(ctx)) return ctx;
  const { error, count } = await ctx.supabase.from("capital_projects").delete({ count: "exact" }).eq("id", String(formData.get("id"))).eq("organization_id", ctx.orgId);
  if (error) return fail(describeDbError(error, "capital project"));
  if (!count) return notChanged("capital project");
  revalidatePath("/", "layout");
  return ok("Project deleted.");
}

const costSchema = z.object({
  project_id: f.uuid("Project"),
  cost_date: f.date("Date"),
  amount: f.money("Amount", { allowNegative: true }).refine((n) => n !== 0, "Amount cannot be zero."),
  vendor_id: f.optionalUuid(),
  invoice_number: f.optionalText(60),
  description: f.optionalText(500),
});

export async function addCapitalCost(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("budgets.write");
  if (isFailure(ctx)) return ctx;
  const v = parseForm(costSchema, formData);
  if ("ok" in v) return v;
  const { error } = await ctx.supabase.from("capital_project_costs").insert({ ...v, organization_id: ctx.orgId, created_by: ctx.userId });
  if (error) return fail(describeDbError(error, "cost"));
  revalidatePath("/", "layout");
  return ok("Cost recorded.");
}

export async function deleteCapitalCost(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("budgets.write");
  if (isFailure(ctx)) return ctx;
  const { error, count } = await ctx.supabase.from("capital_project_costs").delete({ count: "exact" }).eq("id", String(formData.get("id"))).eq("organization_id", ctx.orgId);
  if (error) return fail(describeDbError(error, "cost"));
  if (!count) return notChanged("cost");
  revalidatePath("/", "layout");
  return ok("Cost deleted.");
}
