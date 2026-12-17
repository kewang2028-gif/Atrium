"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { describeDbError, fail, notChanged, ok, type ActionResult } from "@/lib/actions/result";
import { authorize, f, isFailure, parseForm } from "@/lib/actions/server";

const portfolioSchema = z.object({
  name: f.text(120, "Name"),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,20}$/, "Use 2–20 letters, numbers or hyphens."),
  strategy: z.enum(["core", "core_plus", "value_add", "opportunistic", "development"], { error: "Choose a strategy." }),
  description: f.optionalText(2000),
  inception_date: f.optionalDate(),
  target_irr_pct: f.optionalNumber("Target IRR", -100, 100),
  status: z.enum(["active", "archived"]),
});

export async function savePortfolio(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("portfolio.write");
  if (isFailure(ctx)) return ctx;
  const v = parseForm(portfolioSchema, formData);
  if ("ok" in v) return v;
  const id = formData.get("id");
  const { error, count } = id
    ? await ctx.supabase.from("portfolios").update(v, { count: "exact" }).eq("id", String(id)).eq("organization_id", ctx.orgId)
    : await ctx.supabase.from("portfolios").insert({ ...v, organization_id: ctx.orgId }, { count: "exact" });
  if (error) return fail(describeDbError(error, "portfolio"));
  if (!count) return notChanged("portfolio");
  revalidatePath("/", "layout");
  return ok(id ? "Portfolio saved." : "Portfolio created.");
}

export async function deletePortfolio(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("portfolio.write");
  if (isFailure(ctx)) return ctx;
  const { error, count } = await ctx.supabase.from("portfolios").delete({ count: "exact" }).eq("id", String(formData.get("id"))).eq("organization_id", ctx.orgId);
  if (error) return fail(describeDbError(error, "portfolio"));
  if (!count) return fail("The portfolio was not found or you cannot delete it.");
  revalidatePath("/", "layout");
  return ok("Portfolio deleted. Its properties are now unassigned.");
}

/** Replaces the portfolio's membership with the checked properties. */
export async function setPortfolioProperties(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("portfolio.write");
  if (isFailure(ctx)) return ctx;
  const portfolioId = z.string().uuid().safeParse(formData.get("portfolio_id"));
  if (!portfolioId.success) return fail("Choose a portfolio.");
  const ids = formData.getAll("property_ids").map(String);
  if (ids.some((id) => !z.string().uuid().safeParse(id).success)) return fail("The property selection is not valid.");
  const { data, error } = await ctx.supabase.rpc("set_portfolio_properties", { p_portfolio: portfolioId.data, p_property_ids: ids });
  if (error) return fail(describeDbError(error, "portfolio membership"));
  revalidatePath("/", "layout");
  return ok(data ? `Membership updated (${data} ${data === 1 ? "property" : "properties"} changed).` : "No changes.");
}
