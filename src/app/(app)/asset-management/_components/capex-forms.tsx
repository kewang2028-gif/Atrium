"use client";

import { ChevronDown, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { usePermissions } from "@/components/auth/session-context";
import { DomainStatus } from "@/components/data/badges";
import {
  ConfirmAction, FieldGrid, FormDialog, Hidden, MoneyField, SelectField, TextareaField, TextField,
} from "@/components/forms/form-kit";
import { Button } from "@/components/ui/button";
import { formatAccounting, formatCurrency, formatDate, formatPercent, titleCase } from "@/lib/format";
import { cn } from "@/lib/utils";
import { addCapitalCost, deleteCapitalCost, deleteCapitalProject, saveCapitalProject } from "../actions";

export interface CapexProjectView {
  id: string;
  projectNumber: string;
  name: string;
  description: string | null;
  category: string;
  status: string;
  approvedBudget: number;
  actualSpend: number;
  remaining: number;
  startDate: string | null;
  targetCompletionDate: string | null;
  completedDate: string | null;
  costs: Array<{ id: string; costDate: string; amount: number; description: string | null; invoiceNumber: string | null; vendorName: string | null }>;
}

const CATEGORY_OPTIONS = [
  { value: "capital_expenditures", label: "Capital expenditures" },
  { value: "tenant_improvements", label: "Tenant improvements" },
  { value: "leasing_commissions", label: "Leasing commissions" },
];
const STATUS_OPTIONS = ["planned", "approved", "in_progress", "on_hold", "completed", "cancelled"].map((s) => ({ value: s, label: titleCase(s) }));

export function ProjectFormDialog({ propertyId, project }: { propertyId: string; project?: CapexProjectView }) {
  const can = usePermissions();
  if (!can("budgets.write")) return null;
  const p = project;
  return (
    <FormDialog
      title={p ? `Edit ${p.projectNumber}` : "New capital project"}
      description="Approved budget is the amount authorized for the project; actual spend is the sum of recorded costs."
      action={saveCapitalProject}
      submitLabel={p ? "Save project" : "Create project"}
      trigger={p ? <Button variant="ghost" size="icon-sm" aria-label={`Edit ${p.name}`}><Pencil aria-hidden /></Button> : <Button size="sm"><Plus aria-hidden /> New project</Button>}
    >
      <Hidden name="property_id" value={propertyId} />
      {p ? <Hidden name="id" value={p.id} /> : null}
      <TextField name="name" label="Project name" required defaultValue={p?.name} maxLength={160} />
      <TextareaField name="description" label="Description" defaultValue={p?.description} rows={2} />
      <FieldGrid>
        <SelectField name="category" label="Category" required defaultValue={p?.category ?? "capital_expenditures"} options={CATEGORY_OPTIONS} />
        <SelectField name="status" label="Status" required defaultValue={p?.status ?? "planned"} options={STATUS_OPTIONS} />
        <MoneyField name="approved_budget" label="Approved budget" required defaultValue={p?.approvedBudget ?? null} />
        <TextField name="start_date" label="Start date" type="date" defaultValue={p?.startDate} />
        <TextField name="target_completion_date" label="Target completion" type="date" defaultValue={p?.targetCompletionDate} />
        <TextField name="completed_date" label="Completed on" type="date" defaultValue={p?.completedDate} hint="Required when status is Completed" />
      </FieldGrid>
    </FormDialog>
  );
}

function CostDialog({ project, vendors }: { project: CapexProjectView; vendors: Array<{ id: string; name: string }> }) {
  return (
    <FormDialog
      title={`Record cost · ${project.projectNumber}`}
      description="Costs increase actual spend. Use a negative amount for a credit or reversal."
      action={addCapitalCost}
      submitLabel="Record cost"
      trigger={<Button variant="outline" size="sm"><Plus aria-hidden /> Cost</Button>}
    >
      <Hidden name="project_id" value={project.id} />
      <FieldGrid>
        <TextField name="cost_date" label="Date" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} />
        <MoneyField name="amount" label="Amount" required />
        <SelectField name="vendor_id" label="Vendor" placeholder="None" options={vendors.map((v) => ({ value: v.id, label: v.name }))} />
        <TextField name="invoice_number" label="Invoice #" maxLength={60} />
      </FieldGrid>
      <TextField name="description" label="Description" maxLength={500} />
    </FormDialog>
  );
}

export function CapexProjectsTable({ propertyId, projects, vendors, today }: { propertyId: string; projects: CapexProjectView[]; vendors: Array<{ id: string; name: string }>; today: string }) {
  const can = usePermissions();
  const canWrite = can("budgets.write");
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[820px] text-[13px]">
        <thead className="bg-navy-50/70 text-[11px] font-semibold tracking-wide text-navy-600 uppercase">
          <tr>
            <th className="w-8 px-2 py-2"><span className="sr-only">Expand</span></th>
            <th className="px-3 py-2 text-left">Project</th>
            <th className="px-3 py-2 text-left">Status</th>
            <th className="px-3 py-2 text-right">Approved</th>
            <th className="px-3 py-2 text-right">Actual</th>
            <th className="px-3 py-2 text-right">Remaining</th>
            <th className="px-3 py-2 text-right">Spent</th>
            <th className="px-3 py-2 text-right">Schedule</th>
            <th className="w-24 px-3 py-2"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody className="tabular">
          {projects.map((p) => {
            const expanded = open === p.id;
            const pct = p.approvedBudget > 0 ? p.actualSpend / p.approvedBudget : null;
            return (
              <ProjectRows key={p.id}>
                <tr className="border-t border-border/70 hover:bg-navy-50/40">
                  <td className="px-2 py-2">
                    <Button variant="ghost" size="icon-sm" aria-expanded={expanded} aria-label={`${expanded ? "Hide" : "Show"} costs for ${p.name}`} onClick={() => setOpen(expanded ? null : p.id)}>
                      <ChevronDown className={cn("transition-transform", expanded && "rotate-180")} aria-hidden />
                    </Button>
                  </td>
                  <td className="px-3 py-2">
                    <p className="font-medium text-navy-900">{p.name}</p>
                    <p className="text-[12px] text-muted-foreground">{p.projectNumber} · {titleCase(p.category)}</p>
                  </td>
                  <td className="px-3 py-2"><DomainStatus value={p.status} /></td>
                  <td className="px-3 py-2 text-right">{formatCurrency(p.approvedBudget)}</td>
                  <td className="px-3 py-2 text-right">{formatCurrency(p.actualSpend)}</td>
                  <td className={cn("px-3 py-2 text-right", p.remaining < 0 && "font-medium text-danger")}>
                    {formatAccounting(p.remaining)}
                    {p.remaining < 0 ? <span className="sr-only"> over budget</span> : null}
                  </td>
                  <td className="px-3 py-2 text-right">{formatPercent(pct, 0)}</td>
                  <td className="px-3 py-2 text-right text-[12px] text-muted-foreground">
                    {p.completedDate ? `Done ${formatDate(p.completedDate)}` : p.targetCompletionDate ? `Target ${formatDate(p.targetCompletionDate)}` : formatDate(p.startDate)}
                    {!p.completedDate && p.targetCompletionDate && p.targetCompletionDate < today && p.status !== "cancelled" ? (
                      <span className="block font-medium text-danger">Past target date</span>
                    ) : null}
                  </td>
                  <td className="px-3 py-1 text-right whitespace-nowrap">
                    <ProjectFormDialog propertyId={propertyId} project={p} />
                    {canWrite ? (
                      <ConfirmAction
                        title={`Delete ${p.projectNumber}?`}
                        description={<p>{p.name} and its {p.costs.length} recorded cost(s) will be deleted. Consider setting the status to Cancelled instead to keep the record.</p>}
                        action={deleteCapitalProject}
                        fields={{ id: p.id }}
                      />
                    ) : null}
                  </td>
                </tr>
                {expanded ? (
                  <tr className="bg-navy-50/30">
                    <td />
                    <td colSpan={8} className="px-3 pt-1 pb-3">
                      {p.description ? <p className="mb-2 text-[12.5px] text-navy-700">{p.description}</p> : null}
                      <div className="mb-2 flex items-center justify-between">
                        <h4 className="text-[12px] font-semibold text-navy-700">Recorded costs ({p.costs.length})</h4>
                        {canWrite ? <CostDialog project={p} vendors={vendors} /> : null}
                      </div>
                      {p.costs.length ? (
                        <table className="w-full rounded-lg bg-white text-[12.5px]">
                          <thead className="text-[11px] text-navy-500 uppercase">
                            <tr>
                              <th className="px-3 py-1.5 text-left">Date</th>
                              <th className="px-3 py-1.5 text-left">Description</th>
                              <th className="px-3 py-1.5 text-left">Vendor</th>
                              <th className="px-3 py-1.5 text-left">Invoice</th>
                              <th className="px-3 py-1.5 text-right">Amount</th>
                              <th className="w-10" />
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/60">
                            {p.costs.map((c) => (
                              <tr key={c.id}>
                                <td className="px-3 py-1.5">{formatDate(c.costDate)}</td>
                                <td className="px-3 py-1.5">{c.description ?? "—"}</td>
                                <td className="px-3 py-1.5">{c.vendorName ?? "—"}</td>
                                <td className="px-3 py-1.5">{c.invoiceNumber ?? "—"}</td>
                                <td className="px-3 py-1.5 text-right">{formatAccounting(c.amount)}</td>
                                <td className="px-2 py-0.5 text-right">
                                  {canWrite ? (
                                    <ConfirmAction title="Delete this cost?" description={<p>{formatDate(c.costDate)}: {formatAccounting(c.amount)}{c.description ? ` (${c.description})` : ""}.</p>} action={deleteCapitalCost} fields={{ id: c.id }} />
                                  ) : null}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : (
                        <p className="text-[12.5px] text-muted-foreground">No costs recorded.</p>
                      )}
                    </td>
                  </tr>
                ) : null}
              </ProjectRows>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ProjectRows({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
