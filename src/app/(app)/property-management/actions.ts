"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { describeDbError, fail, notChanged, ok, type ActionResult } from "@/lib/actions/result";
import { authorize, f, isFailure, parseForm } from "@/lib/actions/server";

const done = (message: string) => {
  revalidatePath("/", "layout");
  return ok(message);
};

const uuidList = (formData: FormData, key: string) => {
  const ids = formData.getAll(key).map(String).filter(Boolean);
  return ids.every((id) => z.string().uuid().safeParse(id).success) ? ids : null;
};

// ---------------------------------------------------------------------------
// Tenants
// ---------------------------------------------------------------------------

const tenantSchema = z.object({
  tenant_type: z.enum(["resident", "commercial"], { error: "Choose a tenant type." }),
  display_name: f.text(160, "Name"),
  legal_name: f.optionalText(200),
  contact_first_name: f.optionalText(80),
  contact_last_name: f.optionalText(80),
  email: z.preprocess((v) => (v === "" ? undefined : v), z.string().trim().email("Enter a valid email address.").max(200).optional()).transform((v) => v ?? null),
  phone: f.optionalText(40),
  industry: f.optionalText(100),
  notes: f.optionalText(2000),
});

export async function saveTenant(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("tenants.write");
  if (isFailure(ctx)) return ctx;
  const v = parseForm(tenantSchema, formData);
  if ("ok" in v) return v;
  const id = formData.get("id");
  const { error, count } = id
    ? await ctx.supabase.from("tenants").update(v, { count: "exact" }).eq("id", String(id)).eq("organization_id", ctx.orgId)
    : await ctx.supabase.from("tenants").insert({ ...v, organization_id: ctx.orgId }, { count: "exact" });
  if (error) return fail(describeDbError(error, "tenant"));
  if (!count) return notChanged("tenant");
  return done(id ? "Tenant saved." : "Tenant created.");
}

export async function deleteTenant(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("tenants.write");
  if (isFailure(ctx)) return ctx;
  const { error, count } = await ctx.supabase.from("tenants").delete({ count: "exact" }).eq("id", String(formData.get("id"))).eq("organization_id", ctx.orgId);
  if (error) {
    if (error.code === "23503") return fail("This tenant has lease records and cannot be deleted. Lease history is kept for reporting.");
    return fail(describeDbError(error, "tenant"));
  }
  if (!count) return notChanged("tenant");
  return done("Tenant deleted.");
}

// ---------------------------------------------------------------------------
// Units and suites
// ---------------------------------------------------------------------------

const unitSchema = z.object({
  property_id: f.uuid("Property"),
  unit_number: f.text(30, "Unit / suite number"),
  space_type: z.enum(["residential_unit", "commercial_suite"]),
  floor: f.optionalText(20),
  floor_plan: f.optionalText(60),
  bedrooms: f.optionalNumber("Bedrooms", 0, 10, true),
  bathrooms: f.optionalNumber("Bathrooms", 0, 10),
  rentable_sf: f.optionalNumber("Rentable SF", 1, 10_000_000).refine((v) => v !== null, "Rentable SF is required."),
  usable_sf: f.optionalNumber("Usable SF", 1, 10_000_000),
  market_rent: f.optionalMoney("Market rent"),
  status: z.enum(["vacant", "occupied", "notice", "down", "model"]),
})
  .refine((v) => v.space_type === "residential_unit" || (v.bedrooms === null && v.bathrooms === null), { path: ["bedrooms"], message: "Bedrooms and bathrooms apply to residential units only." })
  .refine((v) => v.usable_sf === null || v.rentable_sf === null || v.usable_sf <= v.rentable_sf, { path: ["usable_sf"], message: "Usable SF cannot exceed rentable SF." });

export async function saveUnit(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("property.write");
  if (isFailure(ctx)) return ctx;
  const v = parseForm(unitSchema, formData);
  if ("ok" in v) return v;
  const id = formData.get("id");
  const { error, count } = id
    ? await ctx.supabase.from("units").update(v, { count: "exact" }).eq("id", String(id)).eq("organization_id", ctx.orgId)
    : await ctx.supabase.from("units").insert({ ...v, organization_id: ctx.orgId }, { count: "exact" });
  if (error) return fail(describeDbError(error, "unit"));
  if (!count) return notChanged("unit");
  return done(id ? "Saved." : "Created.");
}

export async function deleteUnit(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("property.write");
  if (isFailure(ctx)) return ctx;
  const id = String(formData.get("id"));
  const { count } = await ctx.supabase.from("lease_units").select("lease_id", { count: "exact", head: true }).eq("unit_id", id);
  if (count) return fail(`This space is on ${count} lease record(s) and cannot be deleted. Mark it as down instead.`);
  const { error, count: deleted } = await ctx.supabase.from("units").delete({ count: "exact" }).eq("id", id).eq("organization_id", ctx.orgId);
  if (error) return fail(describeDbError(error, "unit"));
  if (!deleted) return notChanged("unit");
  return done("Deleted.");
}

// ---------------------------------------------------------------------------
// Leases
// ---------------------------------------------------------------------------

const leaseSchema = z.object({
  property_id: f.uuid("Property"),
  tenant_id: f.uuid("Tenant"),
  lease_number: f.optionalText(40),
  lease_type: z.enum(["residential", "gross", "modified_gross", "nnn", "percentage", "ground"]),
  status: z.enum(["draft", "pending", "active", "month_to_month", "expired", "terminated"]),
  start_date: f.date("Start date"),
  end_date: f.optionalDate(),
  move_in_date: f.optionalDate(),
  move_out_date: f.optionalDate(),
  base_rent_monthly: f.money("Monthly base rent"),
  security_deposit: f.optionalMoney("Security deposit").transform((v) => v ?? 0),
  annual_escalation_pct: f.optionalNumber("Annual escalation", 0, 25),
  renewal_option_count: f.optionalNumber("Renewal options", 0, 10, true),
  renewal_option_term_months: f.optionalNumber("Option term", 1, 240, true),
  renewal_notice_months: f.optionalNumber("Notice period", 0, 36, true),
  is_renewal: f.checkbox(),
  ti_allowance: f.optionalMoney("TI allowance"),
  leasing_commission: f.optionalMoney("Leasing commission"),
})
  .refine((v) => !v.end_date || v.end_date >= v.start_date, { path: ["end_date"], message: "End date must be on or after the start date." })
  .refine((v) => v.status === "month_to_month" || v.status === "draft" || v.status === "pending" || v.end_date, { path: ["end_date"], message: "Active, expired and terminated leases need an end date." })
  .refine((v) => !v.move_out_date || !v.move_in_date || v.move_out_date >= v.move_in_date, { path: ["move_out_date"], message: "Move-out must be on or after move-in." })
  .refine((v) => !v.renewal_option_count || v.renewal_option_term_months, { path: ["renewal_option_term_months"], message: "Give the term of each renewal option." });

export async function saveLease(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("leasing.write");
  if (isFailure(ctx)) return ctx;
  const v = parseForm(leaseSchema, formData);
  if ("ok" in v) return v;
  const unitIds = uuidList(formData, "unit_ids");
  if (!unitIds) return fail("The space selection is not valid.");
  if (unitIds.length === 0) return fail("Select at least one unit or suite.", { unit_ids: "Select at least one unit or suite." });

  const id = formData.get("id") ? String(formData.get("id")) : null;
  const leaseNumber = v.lease_number ?? `L-${v.start_date.replaceAll("-", "")}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  // The lease and its spaces are written in one database transaction.
  const { error } = await ctx.supabase.rpc("save_lease", {
    p_id: id, p_lease: { ...v, lease_number: leaseNumber, organization_id: ctx.orgId }, p_unit_ids: unitIds,
  });
  if (error) return fail(describeDbError(error, "lease"));
  return done(id ? "Lease saved." : `Lease ${leaseNumber} created.`);
}

export async function deleteLease(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("leasing.write");
  if (isFailure(ctx)) return ctx;
  const id = String(formData.get("id"));
  const { data } = await ctx.supabase.from("leases").select("status").eq("id", id).eq("organization_id", ctx.orgId).maybeSingle();
  if (!data) return fail("The lease was not found.");
  if (data.status !== "draft" && data.status !== "pending") {
    return fail("Only draft and pending leases can be deleted. Set the status to Terminated or Expired to end a lease and keep its history.");
  }
  const { error, count } = await ctx.supabase.from("leases").delete({ count: "exact" }).eq("id", id).eq("organization_id", ctx.orgId);
  if (error) return fail(describeDbError(error, "lease"));
  if (!count) return notChanged("lease");
  return done("Lease deleted.");
}

// ---------------------------------------------------------------------------
// Maintenance
// ---------------------------------------------------------------------------

const STATUSES = ["open", "assigned", "in_progress", "on_hold", "completed", "cancelled"] as const;

const requestSchema = z.object({
  property_id: f.uuid("Property"),
  unit_id: f.optionalUuid(),
  tenant_id: f.optionalUuid(),
  vendor_id: f.optionalUuid(),
  assigned_to: f.optionalUuid(),
  title: f.text(160, "Title"),
  description: f.optionalText(4000),
  category: f.text(60, "Category"),
  priority: z.enum(["low", "medium", "high", "emergency"]),
  status: z.enum(STATUSES),
  scheduled_for: f.optionalDate(),
  completed_on: f.optionalDate(),
  estimated_cost: f.optionalMoney("Estimated cost"),
  actual_cost: f.optionalMoney("Actual cost"),
})
  .refine((v) => (v.status === "completed") === Boolean(v.completed_on), { path: ["completed_on"], message: "Completed work orders need a completion date (and only those)." })
  .refine((v) => v.status !== "assigned" || v.vendor_id || v.assigned_to, { path: ["vendor_id"], message: "Assign a vendor or a team member." });

export async function saveWorkOrder(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("operations.write");
  if (isFailure(ctx)) return ctx;
  const v = parseForm(requestSchema, formData);
  if ("ok" in v) return v;
  const { completed_on, scheduled_for, ...rest } = v;
  const record = {
    ...rest,
    // Date-only inputs are stored at 12:00 UTC: the same calendar date in every
    // time zone from UTC-11 to UTC+11 when read back as an organization-local date.
    scheduled_for: scheduled_for ? `${scheduled_for}T12:00:00Z` : null,
    completed_at: completed_on ? `${completed_on}T12:00:00Z` : null,
  };
  const id = formData.get("id");
  if (id) {
    const { error, count } = await ctx.supabase.from("maintenance_requests").update(record, { count: "exact" }).eq("id", String(id)).eq("organization_id", ctx.orgId);
    if (error) return fail(describeDbError(error, "work order"));
    if (!count) return notChanged("work order");
    return done("Work order saved.");
  }
  const { data, error } = await ctx.supabase.from("maintenance_requests")
    .insert({ ...record, organization_id: ctx.orgId, created_by: ctx.userId, request_number: "" })
    .select("request_number").single();
  if (error) return fail(describeDbError(error, "work order"));
  return done(`Work order ${data.request_number} created.`);
}

/** Quick status change from the list (e.g. start, complete, cancel). */
export async function setWorkOrderStatus(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("operations.write");
  if (isFailure(ctx)) return ctx;
  const status = z.enum(STATUSES).safeParse(formData.get("status"));
  if (!status.success) return fail("Unknown status.");
  const patch = status.data === "completed"
    ? { status: "completed", completed_at: new Date().toISOString() }
    : { status: status.data, completed_at: null };
  const { error, count } = await ctx.supabase.from("maintenance_requests").update(patch, { count: "exact" }).eq("id", String(formData.get("id"))).eq("organization_id", ctx.orgId);
  if (error) return fail(describeDbError(error, "work order"));
  if (!count) return notChanged("work order");
  return done(status.data === "completed" ? "Work order completed." : "Status updated.");
}

export async function deleteWorkOrder(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("operations.write");
  if (isFailure(ctx)) return ctx;
  const { error, count } = await ctx.supabase.from("maintenance_requests").delete({ count: "exact" }).eq("id", String(formData.get("id"))).eq("organization_id", ctx.orgId);
  if (error) return fail(describeDbError(error, "work order"));
  if (!count) return notChanged("work order");
  return done("Work order deleted.");
}

// ---------------------------------------------------------------------------
// Vendors
// ---------------------------------------------------------------------------

const vendorSchema = z.object({
  name: f.text(160, "Name"),
  category: f.text(60, "Category"),
  contact_name: f.optionalText(120),
  email: z.preprocess((v) => (v === "" ? undefined : v), z.string().trim().email("Enter a valid email address.").max(200).optional()).transform((v) => v ?? null),
  phone: f.optionalText(40),
  address: f.optionalText(300),
  insurance_expires_on: f.optionalDate(),
  status: z.enum(["active", "archived"]),
  notes: f.optionalText(2000),
  contract_start_date: f.optionalDate(),
  contract_end_date: f.optionalDate(),
  contract_amount: f.optionalMoney("Contract amount"),
  contract_terms: f.optionalText(2000),
}).refine((v) => !v.contract_start_date || !v.contract_end_date || v.contract_end_date >= v.contract_start_date, { path: ["contract_end_date"], message: "Contract end must be on or after the start." });

export async function saveVendor(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("vendors.write");
  if (isFailure(ctx)) return ctx;
  const v = parseForm(vendorSchema, formData);
  if ("ok" in v) return v;
  const propertyIds = uuidList(formData, "property_ids");
  if (!propertyIds) return fail("The property selection is not valid.");
  const id = formData.get("id") ? String(formData.get("id")) : null;
  // The vendor and the properties it serves are written in one transaction.
  const { error } = await ctx.supabase.rpc("save_vendor", { p_id: id, p_vendor: { ...v, organization_id: ctx.orgId }, p_property_ids: propertyIds });
  if (error) return fail(describeDbError(error, "vendor"));
  return done(id ? "Vendor saved." : "Vendor created.");
}

export async function deleteVendor(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("vendors.write");
  if (isFailure(ctx)) return ctx;
  const { error, count } = await ctx.supabase.from("vendors").delete({ count: "exact" }).eq("id", String(formData.get("id"))).eq("organization_id", ctx.orgId);
  if (error) return fail(describeDbError(error, "vendor"));
  if (!count) return notChanged("vendor");
  return done("Vendor deleted. Its work orders are kept without a vendor.");
}
