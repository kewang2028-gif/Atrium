"use client";

import { Pencil, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { usePermissions } from "@/components/auth/session-context";
import {
  CheckboxField, ConfirmAction, FieldGrid, FormDialog, Hidden, MoneyField, SelectField, TextareaField, TextField,
} from "@/components/forms/form-kit";
import { Button } from "@/components/ui/button";
import { titleCase } from "@/lib/format";
import type { AssetClass } from "@/types/domain";
import {
  deleteLease, deleteTenant, deleteUnit, deleteVendor, deleteWorkOrder, saveLease, saveTenant, saveUnit, saveVendor, saveWorkOrder,
} from "../actions";

const editTrigger = (label: string) => <Button variant="ghost" size="icon-sm" aria-label={label}><Pencil aria-hidden /></Button>;
const addTrigger = (label: string) => <Button size="sm"><Plus aria-hidden /> {label}</Button>;

// ---------------------------------------------------------------------------
// Tenants
// ---------------------------------------------------------------------------

export interface TenantFormValues {
  id: string;
  tenantType: string;
  displayName: string;
  legalName: string | null;
  contactFirstName: string | null;
  contactLastName: string | null;
  email: string | null;
  phone: string | null;
  industry: string | null;
  notes: string | null;
}

export function TenantFormDialog({ tenant, defaultType = "resident", trigger }: { tenant?: TenantFormValues; defaultType?: string; trigger?: React.ReactNode }) {
  const can = usePermissions();
  if (!can("tenants.write")) return null;
  const t = tenant;
  return (
    <FormDialog
      title={t ? `Edit ${t.displayName}` : "New tenant"}
      description="Residents rent multifamily units; commercial tenants lease retail or office suites."
      action={saveTenant}
      submitLabel={t ? "Save tenant" : "Create tenant"}
      trigger={trigger ?? (t ? editTrigger(`Edit ${t.displayName}`) : addTrigger("New tenant"))}
    >
      {t ? <Hidden name="id" value={t.id} /> : null}
      <FieldGrid>
        <SelectField name="tenant_type" label="Type" required defaultValue={t?.tenantType ?? defaultType} options={[{ value: "resident", label: "Resident" }, { value: "commercial", label: "Commercial" }]} />
        <TextField name="display_name" label="Name" required defaultValue={t?.displayName} maxLength={160} />
        <TextField name="legal_name" label="Legal name" defaultValue={t?.legalName} />
        <TextField name="industry" label="Industry" defaultValue={t?.industry} hint="Commercial tenants" />
        <TextField name="contact_first_name" label="Contact first name" defaultValue={t?.contactFirstName} />
        <TextField name="contact_last_name" label="Contact last name" defaultValue={t?.contactLastName} />
        <TextField name="email" label="Email" type="email" defaultValue={t?.email} />
        <TextField name="phone" label="Phone" type="tel" defaultValue={t?.phone} />
      </FieldGrid>
      <TextareaField name="notes" label="Notes" defaultValue={t?.notes} rows={2} />
    </FormDialog>
  );
}

export function DeleteTenantButton({ id, name }: { id: string; name: string }) {
  const can = usePermissions();
  if (!can("tenants.write")) return null;
  return <ConfirmAction title={`Delete ${name}?`} description={<p>Tenants with lease history cannot be deleted; their records are kept for reporting.</p>} action={deleteTenant} fields={{ id }} />;
}

// ---------------------------------------------------------------------------
// Units and suites
// ---------------------------------------------------------------------------

export interface UnitFormValues {
  id: string;
  propertyId: string;
  unitNumber: string;
  spaceType: string;
  floor: string | null;
  floorPlan: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  rentableSf: number;
  marketRent: number | null;
  status: string;
}

export function UnitFormDialog({ propertyId, assetClass, unit }: { propertyId: string; assetClass: AssetClass; unit?: UnitFormValues }) {
  const can = usePermissions();
  if (!can("property.write")) return null;
  const u = unit;
  const residential = assetClass === "multifamily";
  const noun = residential ? "unit" : "suite";
  return (
    <FormDialog
      title={u ? `Edit ${noun} ${u.unitNumber}` : `New ${noun}`}
      description="Occupancy is calculated from leases. The status here is operational (notice, down, model)."
      action={saveUnit}
      submitLabel={u ? "Save" : `Create ${noun}`}
      trigger={u ? editTrigger(`Edit ${noun} ${u.unitNumber}`) : addTrigger(`New ${noun}`)}
    >
      {u ? <Hidden name="id" value={u.id} /> : null}
      <Hidden name="property_id" value={propertyId} />
      <Hidden name="space_type" value={residential ? "residential_unit" : "commercial_suite"} />
      <FieldGrid cols={3}>
        <TextField name="unit_number" label={residential ? "Unit number" : "Suite number"} required defaultValue={u?.unitNumber} maxLength={30} />
        <TextField name="floor" label="Floor" defaultValue={u?.floor} />
        <TextField name="floor_plan" label={residential ? "Floor plan" : "Space type"} defaultValue={u?.floorPlan} />
        {residential ? (
          <>
            <TextField name="bedrooms" label="Bedrooms" inputMode="numeric" defaultValue={u?.bedrooms} />
            <TextField name="bathrooms" label="Bathrooms" inputMode="decimal" defaultValue={u?.bathrooms} />
          </>
        ) : null}
        <TextField name="rentable_sf" label="Rentable SF" inputMode="decimal" required defaultValue={u?.rentableSf} />
        <MoneyField name="market_rent" label="Market rent (monthly)" defaultValue={u?.marketRent} placeholder="" />
        <SelectField
          name="status" label="Status" required defaultValue={u?.status ?? "vacant"}
          options={["vacant", "occupied", "notice", "down", "model"].map((s) => ({ value: s, label: titleCase(s) }))}
        />
      </FieldGrid>
    </FormDialog>
  );
}

export function DeleteUnitButton({ id, label }: { id: string; label: string }) {
  const can = usePermissions();
  if (!can("property.write")) return null;
  return <ConfirmAction title={`Delete ${label}?`} description={<p>Spaces that appear on any lease cannot be deleted.</p>} action={deleteUnit} fields={{ id }} />;
}

// ---------------------------------------------------------------------------
// Leases
// ---------------------------------------------------------------------------

export interface LeaseFormValues {
  id: string;
  tenantId: string;
  leaseNumber: string;
  leaseType: string;
  status: string;
  startDate: string;
  endDate: string | null;
  moveInDate: string | null;
  moveOutDate: string | null;
  baseRentMonthly: number;
  securityDeposit: number;
  escalationPct: number | null;
  renewalOptionCount: number | null;
  renewalOptionTermMonths: number | null;
  renewalNoticeMonths: number | null;
  isRenewal: boolean;
  tiAllowance: number | null;
  leasingCommission: number | null;
  unitIds: string[];
}

export interface SpaceOption {
  id: string;
  label: string;
  occupiedBy: string | null;
}

export function LeaseFormDialog({
  propertyId, assetClass, lease, tenants, spaces,
}: {
  propertyId: string;
  assetClass: AssetClass;
  lease?: LeaseFormValues;
  tenants: Array<{ id: string; name: string }>;
  spaces: SpaceOption[];
}) {
  const can = usePermissions();
  const [spaceQuery, setSpaceQuery] = useState("");
  const visibleSpaces = useMemo(() => spaces.filter((s) => s.label.toLowerCase().includes(spaceQuery.toLowerCase())), [spaces, spaceQuery]);
  if (!can("leasing.write")) return null;
  const l = lease;
  const residential = assetClass === "multifamily";
  return (
    <FormDialog
      wide
      title={l ? `Edit lease ${l.leaseNumber}` : "New lease"}
      description="Overlapping leases on the same space are rejected by the database. Contract rent escalates by the annual percentage on each anniversary of the start date."
      action={saveLease}
      submitLabel={l ? "Save lease" : "Create lease"}
      trigger={l ? editTrigger(`Edit lease ${l.leaseNumber}`) : addTrigger("New lease")}
    >
      {l ? <Hidden name="id" value={l.id} /> : null}
      <Hidden name="property_id" value={propertyId} />
      <FieldGrid cols={3}>
        <SelectField name="tenant_id" label="Tenant" required defaultValue={l?.tenantId} placeholder="Choose…" options={tenants.map((t) => ({ value: t.id, label: t.name }))} className="sm:col-span-2" />
        <TextField name="lease_number" label="Lease number" defaultValue={l?.leaseNumber} hint={l ? undefined : "Generated if blank"} maxLength={40} />
        <SelectField
          name="lease_type" label="Lease type" required defaultValue={l?.leaseType ?? (residential ? "residential" : "nnn")}
          options={(residential ? ["residential"] : ["gross", "modified_gross", "nnn", "percentage", "ground"]).map((v) => ({ value: v, label: v === "nnn" ? "NNN" : titleCase(v) }))}
        />
        <SelectField
          name="status" label="Status" required defaultValue={l?.status ?? "active"}
          options={["draft", "pending", "active", "month_to_month", "expired", "terminated"].map((s) => ({ value: s, label: s === "month_to_month" ? "Month-to-month" : titleCase(s) }))}
        />
        <div className="flex items-end pb-2"><CheckboxField name="is_renewal" label="Renewal of a prior lease" defaultChecked={l?.isRenewal} /></div>
        <TextField name="start_date" label="Start date" type="date" required defaultValue={l?.startDate} />
        <TextField name="end_date" label="End date" type="date" defaultValue={l?.endDate} />
        <MoneyField name="base_rent_monthly" label="Base rent (monthly)" required defaultValue={l?.baseRentMonthly ?? null} />
        <TextField name="move_in_date" label="Move-in" type="date" defaultValue={l?.moveInDate} />
        <TextField name="move_out_date" label="Move-out" type="date" defaultValue={l?.moveOutDate} />
        <MoneyField name="security_deposit" label="Security deposit" defaultValue={l?.securityDeposit ?? 0} />
        <TextField name="annual_escalation_pct" label="Annual escalation %" inputMode="decimal" defaultValue={l?.escalationPct} />
        <TextField name="renewal_option_count" label="Renewal options" inputMode="numeric" defaultValue={l?.renewalOptionCount} />
        <TextField name="renewal_option_term_months" label="Option term (months)" inputMode="numeric" defaultValue={l?.renewalOptionTermMonths} />
        <TextField name="renewal_notice_months" label="Notice period (months)" inputMode="numeric" defaultValue={l?.renewalNoticeMonths} />
        {!residential ? (
          <>
            <MoneyField name="ti_allowance" label="TI allowance" defaultValue={l?.tiAllowance} placeholder="" />
            <MoneyField name="leasing_commission" label="Leasing commission" defaultValue={l?.leasingCommission} placeholder="" />
          </>
        ) : null}
      </FieldGrid>
      <fieldset className="space-y-2">
        <legend className="text-[12.5px] font-medium text-navy-800">{residential ? "Unit" : "Suites"} <span className="text-danger" aria-hidden>*</span></legend>
        <input
          type="search" value={spaceQuery} onChange={(e) => setSpaceQuery(e.target.value)} placeholder="Filter spaces" aria-label="Filter spaces"
          className="h-8 w-full rounded-lg border border-input bg-white px-3 text-[13px] focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none"
        />
        <div className="grid max-h-44 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-border p-2 sm:grid-cols-3">
          {spaces.map((s) => (
            <label key={s.id} className={visibleSpaces.includes(s) ? "flex items-center gap-2 rounded px-1.5 py-1 text-[12.5px] hover:bg-navy-50" : "hidden"}>
              <input
                type="checkbox" name="unit_ids" value={s.id} defaultChecked={l?.unitIds.includes(s.id)} className="size-4 accent-navy-900"
                aria-label={s.occupiedBy && !l?.unitIds.includes(s.id) ? `${s.label} (leased: ${s.occupiedBy})` : s.label}
              />
              <span className="min-w-0 truncate">
                {s.label}
                {s.occupiedBy && !l?.unitIds.includes(s.id) ? <span className="block truncate text-[11px] text-muted-foreground">Leased: {s.occupiedBy}</span> : null}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </FormDialog>
  );
}

export function DeleteLeaseButton({ id, label, status }: { id: string; label: string; status: string }) {
  const can = usePermissions();
  if (!can("leasing.write") || (status !== "draft" && status !== "pending")) return null;
  return <ConfirmAction title={`Delete lease ${label}?`} description={<p>Only draft and pending leases can be deleted.</p>} action={deleteLease} fields={{ id }} />;
}

// ---------------------------------------------------------------------------
// Work orders
// ---------------------------------------------------------------------------

export interface WorkOrderFormValues {
  id: string;
  requestNumber: string;
  propertyId: string;
  unitId: string | null;
  tenantId: string | null;
  vendorId: string | null;
  assignedTo: string | null;
  title: string;
  description: string | null;
  category: string;
  priority: string;
  status: string;
  scheduledFor: string | null;
  completedAt: string | null;
  estimatedCost: number | null;
  actualCost: number | null;
}

// Categories are stored as the label people read (the column is free text).
export const WO_CATEGORIES = [
  "HVAC", "Plumbing", "Electrical", "Appliance", "Roofing", "Elevator", "Life safety", "Access control", "Amenities",
  "Exterior", "Landscaping", "Parking", "Paving", "Janitorial", "Pest control", "Turnover", "General",
];
export const VENDOR_CATEGORIES = [
  "HVAC", "Plumbing", "Electrical", "Elevator", "Fire safety", "General contractor", "Janitorial", "Landscaping",
  "Painting", "Paving", "Pest control", "Pool service", "Roofing", "Security", "Other",
];

/** Category choices that always include the record's current value, so saving never changes it unasked. */
function categoryOptions(list: string[], current: string | undefined) {
  const values = current && !list.includes(current) ? [...list, current] : list;
  return values.map((c) => ({ value: c, label: c }));
}

export function WorkOrderFormDialog({
  properties, propertyId, order, units, vendors, members,
}: {
  properties: Array<{ id: string; name: string }>;
  propertyId: string | null;
  order?: WorkOrderFormValues;
  units: Array<{ id: string; label: string }>;
  vendors: Array<{ id: string; name: string }>;
  members: Array<{ id: string; name: string }>;
}) {
  const can = usePermissions();
  if (!can("operations.write")) return null;
  const o = order;
  const fixedProperty = o?.propertyId ?? propertyId;
  return (
    <FormDialog
      wide
      title={o ? `Edit ${o.requestNumber}` : "New work order"}
      description={o ? undefined : "A work order number is assigned automatically."}
      action={saveWorkOrder}
      submitLabel={o ? "Save work order" : "Create work order"}
      trigger={o ? editTrigger(`Edit ${o.requestNumber}`) : addTrigger("New work order")}
    >
      {o ? <Hidden name="id" value={o.id} /> : null}
      {o?.tenantId ? <Hidden name="tenant_id" value={o.tenantId} /> : null}
      <FieldGrid cols={3}>
        {fixedProperty ? (
          <Hidden name="property_id" value={fixedProperty} />
        ) : (
          <SelectField name="property_id" label="Property" required placeholder="Choose…" options={properties.map((p) => ({ value: p.id, label: p.name }))} />
        )}
        {fixedProperty && units.length ? (
          <SelectField name="unit_id" label="Unit / suite" defaultValue={o?.unitId ?? ""} placeholder="Common area / none" options={units.map((u) => ({ value: u.id, label: u.label }))} />
        ) : o?.unitId ? (
          // Unit choices are only loaded when a property is selected; keep the existing unit on edit.
          <Hidden name="unit_id" value={o.unitId} />
        ) : null}
        <SelectField name="category" label="Category" required defaultValue={o?.category ?? "General"} options={categoryOptions(WO_CATEGORIES, o?.category)} />
        <SelectField name="priority" label="Priority" required defaultValue={o?.priority ?? "medium"} options={["low", "medium", "high", "emergency"].map((p) => ({ value: p, label: titleCase(p) }))} />
      </FieldGrid>
      <TextField name="title" label="Title" required defaultValue={o?.title} maxLength={160} />
      <TextareaField name="description" label="Description" defaultValue={o?.description} rows={2} />
      <FieldGrid cols={3}>
        <SelectField name="status" label="Status" required defaultValue={o?.status ?? "open"} options={["open", "assigned", "in_progress", "on_hold", "completed", "cancelled"].map((s) => ({ value: s, label: titleCase(s) }))} />
        <SelectField name="vendor_id" label="Vendor" defaultValue={o?.vendorId ?? ""} placeholder="None" options={vendors.map((v) => ({ value: v.id, label: v.name }))} />
        <SelectField name="assigned_to" label="Assigned to" defaultValue={o?.assignedTo ?? ""} placeholder="Unassigned" options={members.map((m) => ({ value: m.id, label: m.name }))} />
        <TextField name="scheduled_for" label="Scheduled" type="date" defaultValue={o?.scheduledFor?.slice(0, 10)} />
        <TextField name="completed_on" label="Completed on" type="date" defaultValue={o?.completedAt?.slice(0, 10)} hint="Required when completed" />
        <div />
        <MoneyField name="estimated_cost" label="Estimated cost" defaultValue={o?.estimatedCost} placeholder="" />
        <MoneyField name="actual_cost" label="Actual cost" defaultValue={o?.actualCost} placeholder="" />
      </FieldGrid>
    </FormDialog>
  );
}

export function DeleteWorkOrderButton({ id, label }: { id: string; label: string }) {
  const can = usePermissions();
  if (!can("operations.write")) return null;
  return <ConfirmAction title={`Delete ${label}?`} description={<p>Consider cancelling instead so the history is kept. Deletion is recorded in the audit history.</p>} action={deleteWorkOrder} fields={{ id }} />;
}

// ---------------------------------------------------------------------------
// Vendors
// ---------------------------------------------------------------------------

export interface VendorFormValues {
  id: string;
  name: string;
  category: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  insuranceExpiresOn: string | null;
  status: string;
  notes: string | null;
  contractStartDate: string | null;
  contractEndDate: string | null;
  contractAmount: number | null;
  contractTerms: string | null;
  propertyIds: string[];
}

export function VendorFormDialog({ vendor, properties }: { vendor?: VendorFormValues; properties: Array<{ id: string; name: string }> }) {
  const can = usePermissions();
  if (!can("vendors.write")) return null;
  const v = vendor;
  return (
    <FormDialog
      wide
      title={v ? `Edit ${v.name}` : "New vendor"}
      action={saveVendor}
      submitLabel={v ? "Save vendor" : "Create vendor"}
      trigger={v ? editTrigger(`Edit ${v.name}`) : addTrigger("New vendor")}
    >
      {v ? <Hidden name="id" value={v.id} /> : null}
      <FieldGrid cols={3}>
        <TextField name="name" label="Name" required defaultValue={v?.name} className="sm:col-span-2" maxLength={160} />
        <SelectField name="category" label="Category" required defaultValue={v?.category} placeholder="Choose…" options={categoryOptions(VENDOR_CATEGORIES, v?.category)} />
        <TextField name="contact_name" label="Contact" defaultValue={v?.contactName} />
        <TextField name="email" label="Email" type="email" defaultValue={v?.email} />
        <TextField name="phone" label="Phone" type="tel" defaultValue={v?.phone} />
        <TextField name="address" label="Address" defaultValue={v?.address} className="sm:col-span-2" />
        <SelectField name="status" label="Status" required defaultValue={v?.status ?? "active"} options={[{ value: "active", label: "Active" }, { value: "archived", label: "Archived" }]} />
        <TextField name="contract_start_date" label="Contract start" type="date" defaultValue={v?.contractStartDate} />
        <TextField name="contract_end_date" label="Contract end" type="date" defaultValue={v?.contractEndDate} />
        <MoneyField name="contract_amount" label="Contract amount" defaultValue={v?.contractAmount} placeholder="" />
        <TextField name="insurance_expires_on" label="Insurance expires" type="date" defaultValue={v?.insuranceExpiresOn} />
      </FieldGrid>
      <TextareaField name="contract_terms" label="Contract terms" defaultValue={v?.contractTerms} rows={2} maxLength={2000} />
      <fieldset className="space-y-1.5">
        <legend className="text-[12.5px] font-medium text-navy-800">Associated properties</legend>
        <div className="grid max-h-40 grid-cols-1 gap-1 overflow-y-auto rounded-lg border border-border p-2 sm:grid-cols-2">
          {properties.map((p) => (
            <label key={p.id} className="flex items-center gap-2 rounded px-1.5 py-1 text-[12.5px] hover:bg-navy-50">
              <input type="checkbox" name="property_ids" value={p.id} defaultChecked={v?.propertyIds.includes(p.id)} aria-label={p.name} className="size-4 accent-navy-900" />
              <span className="truncate">{p.name}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <TextareaField name="notes" label="Notes" defaultValue={v?.notes} rows={2} />
    </FormDialog>
  );
}

export function DeleteVendorButton({ id, name }: { id: string; name: string }) {
  const can = usePermissions();
  if (!can("vendors.write")) return null;
  return <ConfirmAction title={`Delete ${name}?`} description={<p>The vendor&rsquo;s work orders and capital costs are kept, without a vendor. Consider archiving instead.</p>} action={deleteVendor} fields={{ id }} />;
}
