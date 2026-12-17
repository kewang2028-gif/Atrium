"use client";

import { ListChecks, Pencil, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { usePermissions } from "@/components/auth/session-context";
import { AssetClassBadge } from "@/components/data/badges";
import {
  ConfirmAction, FieldGrid, FormDialog, Hidden, SelectField, TextareaField, TextField,
} from "@/components/forms/form-kit";
import { Button } from "@/components/ui/button";
import { lowerFirst } from "@/lib/format";
import type { AssetClass } from "@/types/domain";
import { deletePortfolio, savePortfolio, setPortfolioProperties } from "../actions";

export interface PortfolioFormValues {
  id: string;
  name: string;
  code: string;
  strategy: string;
  description: string | null;
  inceptionDate: string | null;
  targetIrrPct: number | null;
  status: string;
  propertyIds: string[];
  propertyCount: number;
}

const STRATEGIES = [
  { value: "core", label: "Core" },
  { value: "core_plus", label: "Core-plus" },
  { value: "value_add", label: "Value-add" },
  { value: "opportunistic", label: "Opportunistic" },
  { value: "development", label: "Development" },
];

export function PortfolioFormDialog({ portfolio }: { portfolio?: PortfolioFormValues }) {
  const can = usePermissions();
  if (!can("portfolio.write")) return null;
  const p = portfolio;
  return (
    <FormDialog
      title={p ? `Edit ${p.name}` : "New portfolio"}
      action={savePortfolio}
      submitLabel={p ? "Save portfolio" : "Create portfolio"}
      trigger={p ? <Button variant="ghost" size="sm"><Pencil aria-hidden /> Edit</Button> : <Button size="sm"><Plus aria-hidden /> New portfolio</Button>}
    >
      {p ? <Hidden name="id" value={p.id} /> : null}
      <FieldGrid>
        <TextField name="name" label="Name" required defaultValue={p?.name} maxLength={120} />
        <TextField name="code" label="Code" required defaultValue={p?.code} hint="e.g. FUND-II" maxLength={20} />
        <SelectField name="strategy" label="Strategy" required defaultValue={p?.strategy ?? "core"} options={STRATEGIES} />
        <SelectField name="status" label="Status" required defaultValue={p?.status ?? "active"} options={[{ value: "active", label: "Active" }, { value: "archived", label: "Archived" }]} />
        <TextField name="inception_date" label="Inception date" type="date" defaultValue={p?.inceptionDate} />
        <TextField name="target_irr_pct" label="Target IRR %" inputMode="decimal" defaultValue={p?.targetIrrPct} />
      </FieldGrid>
      <TextareaField name="description" label="Description" defaultValue={p?.description} />
    </FormDialog>
  );
}

export function DeletePortfolioButton({ portfolio }: { portfolio: PortfolioFormValues }) {
  const can = usePermissions();
  if (!can("portfolio.write")) return null;
  return (
    <ConfirmAction
      title={`Delete ${portfolio.name}?`}
      description={
        <p>
          {portfolio.propertyCount === 0
            ? "The portfolio is deleted. It has no properties."
            : portfolio.propertyCount === 1
              ? "The portfolio is deleted. Its property is kept, with its history and financials, and becomes unassigned."
              : `The portfolio is deleted. Its ${portfolio.propertyCount} properties are kept, with their history and financials, and become unassigned.`}
        </p>
      }
      action={deletePortfolio}
      fields={{ id: portfolio.id }}
    />
  );
}

export interface AssignableProperty {
  id: string;
  name: string;
  assetClass: AssetClass;
  portfolioId: string | null;
  portfolioName: string | null;
}

/** Choose the properties in a portfolio. A property can be in one portfolio at a time. */
export function AssignPropertiesDialog({ portfolio, properties }: { portfolio: PortfolioFormValues; properties: AssignableProperty[] }) {
  const can = usePermissions();
  const [query, setQuery] = useState("");
  const visible = useMemo(() => properties.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase())), [properties, query]);
  if (!can("portfolio.write")) return null;
  return (
    <FormDialog
      wide
      title={`Properties in ${portfolio.name}`}
      description="Checked properties belong to this portfolio. Checking a property that is in another portfolio moves it here; each property is counted in one portfolio only."
      action={setPortfolioProperties}
      submitLabel="Save membership"
      trigger={<Button variant="outline" size="sm"><ListChecks aria-hidden /> Assign properties</Button>}
    >
      <Hidden name="portfolio_id" value={portfolio.id} />
      <input
        type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter properties" aria-label="Filter properties"
        className="h-9 w-full rounded-lg border border-input bg-white px-3 text-[13px] focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none"
      />
      <fieldset className="max-h-[50dvh] divide-y divide-border overflow-y-auto rounded-lg border border-border">
        <legend className="sr-only">Properties</legend>
        {properties.map((p) => {
          const where = p.portfolioId === portfolio.id ? "In this portfolio" : p.portfolioName ? `In ${p.portfolioName}` : "Unassigned";
          return (
            <label key={p.id} className={visible.includes(p) ? "flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-navy-50/60" : "hidden"}>
              <input
                type="checkbox" name="property_ids" value={p.id} defaultChecked={p.portfolioId === portfolio.id}
                aria-label={`${p.name} (${lowerFirst(where)})`} className="size-4 accent-navy-900"
              />
              <span className="min-w-0 flex-1 truncate text-[13px] text-navy-900">{p.name}</span>
              <AssetClassBadge assetClass={p.assetClass} compact />
              <span className="w-40 truncate text-right text-[12px] text-muted-foreground">{where}</span>
            </label>
          );
        })}
      </fieldset>
    </FormDialog>
  );
}
