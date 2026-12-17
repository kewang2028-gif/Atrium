"use client";

import { Pencil, Plus } from "lucide-react";
import { useClientSession, usePermissions } from "@/components/auth/session-context";
import {
  FieldGrid, FormDialog, Hidden, MoneyField, SelectField, TextareaField, TextField,
} from "@/components/forms/form-kit";
import { Button } from "@/components/ui/button";
import { saveProperty } from "../actions";

export interface PropertyFormValues {
  id: string;
  name: string;
  code: string;
  assetClass: string;
  portfolioId: string | null;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  stateRegion: string;
  postalCode: string;
  market: string | null;
  submarket: string | null;
  yearBuilt: number | null;
  rentableSf: number | null;
  unitCount: number | null;
  acquisitionDate: string | null;
  acquisitionPrice: number | null;
  currentValuation: number | null;
  valuationDate: string | null;
  debtBalance: number;
  businessPlan: string;
  status: string;
  propertyManagerId: string | null;
  description: string | null;
  ownershipEntity: string | null;
  ownershipPct: number;
}

const PLAN_OPTIONS = [
  { value: "core_hold", label: "Core hold" },
  { value: "value_add", label: "Value-add" },
  { value: "repositioning", label: "Repositioning" },
  { value: "lease_up", label: "Lease-up" },
  { value: "disposition", label: "Disposition" },
];
const STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "under_contract", label: "Under contract" },
  { value: "in_development", label: "In development" },
  { value: "disposed", label: "Disposed" },
];

/** Create or edit a property. Hidden for roles without property.write. */
export function PropertyFormDialog({
  property, portfolios, managers,
}: {
  property?: PropertyFormValues;
  portfolios: Array<{ id: string; name: string }>;
  managers: Array<{ id: string; name: string }>;
}) {
  const can = usePermissions();
  const scoped = useClientSession().propertyScope === "assigned";
  if (!can("property.write")) return null;
  const p = property;
  return (
    <FormDialog
      wide
      title={p ? `Edit ${p.name}` : "Add property"}
      description={p ? "Changes are saved to the database and recorded in the property's history." : "The property is saved to your organization. Add units or suites in Property Management."}
      action={saveProperty}
      submitLabel={p ? "Save changes" : "Create property"}
      trigger={
        p ? (
          <Button variant="ghost" size="sm"><Pencil aria-hidden /> Edit</Button>
        ) : (
          <Button size="sm"><Plus aria-hidden /> Add property</Button>
        )
      }
    >
      {p ? <Hidden name="id" value={p.id} /> : null}
      <FieldGrid cols={3}>
        <TextField name="name" label="Name" required defaultValue={p?.name} className="sm:col-span-2" maxLength={160} />
        <TextField name="code" label="Code" required defaultValue={p?.code} hint="e.g. HBR-01" maxLength={20} />
        <SelectField
          name="asset_class" label="Asset class" required defaultValue={p?.assetClass} placeholder={p ? undefined : "Choose…"}
          options={[{ value: "multifamily", label: "Multifamily" }, { value: "retail", label: "Retail" }, { value: "office", label: "Office" }]}
        />
        <SelectField
          name="portfolio_id" label="Portfolio" defaultValue={p?.portfolioId ?? ""} placeholder="Not in a portfolio"
          options={portfolios.map((x) => ({ value: x.id, label: x.name }))} hint="A property belongs to at most one portfolio."
        />
        {scoped ? (
          // Roles limited to their own properties stay the manager (the server enforces this).
          <div className="space-y-1.5">
            <p className="text-[12.5px] font-medium text-navy-900">Property manager</p>
            <p className="flex h-9 items-center rounded-lg border border-border bg-muted/40 px-3 text-[13px] text-navy-700">You</p>
            <p className="text-[11.5px] text-muted-foreground">Your role manages the properties it creates.</p>
          </div>
        ) : (
          <SelectField
            name="property_manager_id" label="Property manager" defaultValue={p?.propertyManagerId ?? ""} placeholder="Unassigned"
            options={managers.map((m) => ({ value: m.id, label: m.name }))}
          />
        )}
      </FieldGrid>
      <FieldGrid cols={3}>
        <TextField name="address_line1" label="Address" required defaultValue={p?.addressLine1} className="sm:col-span-2" />
        <TextField name="address_line2" label="Address line 2" defaultValue={p?.addressLine2} />
        <TextField name="city" label="City" required defaultValue={p?.city} />
        <TextField name="state_region" label="State" required defaultValue={p?.stateRegion} />
        <TextField name="postal_code" label="Postal code" required defaultValue={p?.postalCode} />
        <TextField name="market" label="Market" defaultValue={p?.market} />
        <TextField name="submarket" label="Submarket" defaultValue={p?.submarket} />
        <TextField name="year_built" label="Year built" inputMode="numeric" defaultValue={p?.yearBuilt} />
      </FieldGrid>
      <FieldGrid cols={3}>
        <TextField name="unit_count" label="Units" inputMode="numeric" defaultValue={p?.unitCount} hint="Multifamily: number of units" />
        <TextField name="rentable_sf" label="Rentable SF" inputMode="decimal" defaultValue={p?.rentableSf} />
        <SelectField name="status" label="Status" required defaultValue={p?.status ?? "active"} options={STATUS_OPTIONS} />
        <TextField name="acquisition_date" label="Acquisition date" type="date" defaultValue={p?.acquisitionDate} />
        <MoneyField name="acquisition_price" label="Acquisition price" defaultValue={p?.acquisitionPrice} placeholder="" />
        <SelectField name="business_plan" label="Business plan" required defaultValue={p?.businessPlan ?? "core_hold"} options={PLAN_OPTIONS} />
        <MoneyField name="current_valuation" label="Current valuation" defaultValue={p?.currentValuation} placeholder="" />
        <TextField name="valuation_date" label="Valuation date" type="date" defaultValue={p?.valuationDate} />
        <MoneyField name="debt_balance" label="Debt balance" defaultValue={p?.debtBalance ?? 0} />
        <TextField name="ownership_entity" label="Ownership entity" defaultValue={p?.ownershipEntity} className="sm:col-span-2" />
        <TextField name="ownership_pct" label="Ownership %" inputMode="decimal" defaultValue={p?.ownershipPct ?? 100} />
      </FieldGrid>
      <TextareaField name="description" label="Description" defaultValue={p?.description} rows={3} maxLength={4000} />
    </FormDialog>
  );
}
