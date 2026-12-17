"use client";

import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { usePermissions } from "@/components/auth/session-context";
import {
  ActionForm, ConfirmAction, FieldGrid, FormDialog, Hidden, SelectField, TextareaField, TextField,
} from "@/components/forms/form-kit";
import { Button } from "@/components/ui/button";
import { formatAccounting, formatMonth } from "@/lib/format";
import { cn } from "@/lib/utils";
import { createBudget, deleteBudget, saveBudgetLines, transitionBudget } from "../actions";

export function CreateBudgetDialog({
  propertyId, defaultYear, budgets,
}: {
  propertyId: string;
  defaultYear: number;
  budgets: Array<{ id: string; label: string }>;
}) {
  const can = usePermissions();
  if (!can("budgets.write")) return null;
  return (
    <FormDialog
      title="New budget version"
      description="Creates a draft. Lines can be copied from another version or rolled forward from the prior year's actuals, with an optional growth factor."
      action={createBudget}
      submitLabel="Create draft"
      trigger={<Button size="sm"><Plus aria-hidden /> New budget</Button>}
    >
      <Hidden name="property_id" value={propertyId} />
      <FieldGrid>
        <TextField name="fiscal_year" label="Fiscal year" inputMode="numeric" required defaultValue={defaultYear} />
        <TextField name="version_name" label="Version name" required defaultValue="Original" maxLength={60} />
      </FieldGrid>
      <SelectField
        name="source" label="Starting point" required defaultValue="blank"
        options={[
          { value: "blank", label: "Blank" },
          { value: "copy_budget", label: "Copy another budget version" },
          { value: "prior_actuals", label: "Prior fiscal year's actuals" },
        ]}
      />
      <FieldGrid>
        <SelectField name="source_budget_id" label="Version to copy" placeholder="—" options={budgets.map((b) => ({ value: b.id, label: b.label }))} hint="Only for “Copy another budget version”" />
        <TextField name="growth_pct" label="Growth %" inputMode="decimal" defaultValue={0} hint="Applied to every copied amount" />
      </FieldGrid>
      <TextareaField name="notes" label="Notes" rows={2} />
    </FormDialog>
  );
}

const TRANSITION_UI: Record<string, { label: string; permission: "budgets.write" | "budgets.approve"; from: string[]; description: string }> = {
  submit: { label: "Submit for approval", permission: "budgets.write", from: ["draft"], description: "The budget will be locked for editing while it awaits approval." },
  approve: { label: "Approve", permission: "budgets.approve", from: ["draft", "submitted"], description: "The approved budget becomes the budget of record for its fiscal year and is used in all budget-vs-actual reporting. Its lines are locked." },
  return: { label: "Return to draft", permission: "budgets.write", from: ["submitted"], description: "The budget returns to draft so its lines can be edited." },
  reopen: { label: "Withdraw approval", permission: "budgets.approve", from: ["approved"], description: "The budget returns to draft. Until another version is approved, reports will show no budget for this fiscal year." },
  archive: { label: "Archive", permission: "budgets.approve", from: ["draft", "submitted", "approved"], description: "Archived budgets are kept for reference and are not used in reporting." },
};

export function BudgetActions({ budgetId, propertyId, status, label }: { budgetId: string; propertyId: string; status: string; label: string }) {
  const can = usePermissions();
  const available = Object.entries(TRANSITION_UI).filter(([, t]) => t.from.includes(status) && can(t.permission));
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {available.map(([key, t]) => (
        <ConfirmAction
          key={key}
          destructive={key === "archive" || key === "reopen"}
          title={`${t.label}: ${label}?`}
          description={<p>{t.description}</p>}
          confirmLabel={t.label}
          action={transitionBudget}
          fields={{ budget_id: budgetId, transition: key }}
          trigger={<Button size="sm" variant={key === "approve" ? "default" : "outline"}>{t.label}</Button>}
        />
      ))}
      {status === "draft" && can("budgets.write") ? (
        <ConfirmAction
          title={`Delete ${label}?`}
          description={<p>The draft and all of its lines will be deleted. The deletion is recorded in the property history.</p>}
          action={deleteBudget}
          fields={{ budget_id: budgetId, property_id: propertyId }}
        />
      ) : null}
    </div>
  );
}

export interface GridRow {
  accountId: string;
  accountNumber: string;
  name: string;
  section: string;
  amounts: Array<number | null>;
}

const SECTIONS: Array<{ key: string; label: string; sign: 1 | -1 | 0 }> = [
  { key: "revenue", label: "Revenue", sign: 1 },
  { key: "operating_expense", label: "Operating expenses", sign: -1 },
  { key: "capital", label: "Capital (below NOI)", sign: 0 },
];

function parse(v: string): number | null {
  const s = v.replace(/[$,\s]/g, "");
  if (s === "") return null;
  return /^-?\d{1,14}(\.\d{1,2})?$/.test(s) ? Number(s) : NaN;
}

/** Monthly budget grid by GL account. Editable only for drafts by roles with budgets.write. */
export function BudgetGrid({ budgetId, periods, rows, editable }: { budgetId: string; periods: string[]; rows: GridRow[]; editable: boolean }) {
  const can = usePermissions();
  const canEdit = editable && can("budgets.write");
  const [values, setValues] = useState(() =>
    Object.fromEntries(rows.flatMap((r) => r.amounts.map((a, i) => [`${r.accountId}_${periods[i]}`, a === null ? "" : a.toFixed(2)]))),
  );
  const num = (k: string) => {
    const n = parse(values[k] ?? "");
    return n === null || Number.isNaN(n) ? 0 : Math.round(n * 100);
  };
  const totals = useMemo(() => {
    const bySection = new Map<string, number[]>();
    for (const s of SECTIONS) bySection.set(s.key, periods.map(() => 0));
    for (const r of rows) {
      const arr = bySection.get(r.section);
      if (!arr) continue;
      periods.forEach((p, i) => (arr[i]! += num(`${r.accountId}_${p}`)));
    }
    const noi = periods.map((_, i) => bySection.get("revenue")![i]! - bySection.get("operating_expense")![i]!);
    return { bySection, noi };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values, rows, periods]);
  const sum = (arr: number[]) => arr.reduce((a, b) => a + b, 0);
  const money = (cents: number) => formatAccounting(cents / 100);

  const table = (
    <div className="relative max-h-[70dvh] overflow-auto">
      <table className="w-max min-w-full border-separate border-spacing-0 text-[12.5px]">
        <thead className="sticky top-0 z-20 bg-navy-50 text-[11px] font-semibold tracking-wide text-navy-600 uppercase">
          <tr>
            <th scope="col" className="sticky left-0 z-30 min-w-[230px] border-b border-border bg-navy-50 px-4 py-2 text-left">Account</th>
            {periods.map((p) => <th key={p} scope="col" className="border-b border-border px-2 py-2 text-right">{formatMonth(p)}</th>)}
            <th scope="col" className="border-b border-border px-3 py-2 text-right">Annual</th>
          </tr>
        </thead>
        <tbody className="tabular">
          {SECTIONS.map((s) => {
            const sectionRows = rows.filter((r) => r.section === s.key);
            if (!sectionRows.length) return null;
            const t = totals.bySection.get(s.key)!;
            return (
              <SectionRows key={s.key}>
                <tr>
                  <th colSpan={periods.length + 2} scope="rowgroup" className="sticky left-0 bg-white px-4 pt-3 pb-1 text-left text-[11px] font-semibold tracking-wide text-navy-500 uppercase">{s.label}</th>
                </tr>
                {sectionRows.map((r) => (
                  <tr key={r.accountId} className="group">
                    <th scope="row" className="sticky left-0 z-10 border-b border-border/60 bg-white px-4 py-1 text-left font-normal text-navy-800 group-hover:bg-navy-50/60">
                      <span className="text-muted-foreground">{r.accountNumber}</span> {r.name}
                    </th>
                    {periods.map((p) => {
                      const k = `${r.accountId}_${p}`;
                      const invalid = Number.isNaN(parse(values[k] ?? ""));
                      return (
                        <td key={p} className="border-b border-border/60 px-1 py-0.5">
                          {canEdit ? (
                            <input
                              name={`cell_${k}`}
                              aria-label={`${r.name}, ${formatMonth(p)}`}
                              aria-invalid={invalid || undefined}
                              inputMode="decimal"
                              value={values[k] ?? ""}
                              onChange={(e) => setValues((v) => ({ ...v, [k]: e.target.value }))}
                              className={cn(
                                "h-7 w-[92px] rounded border border-transparent bg-transparent px-1.5 text-right hover:border-input focus-visible:border-ring focus-visible:bg-white focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none",
                                invalid && "border-danger bg-danger-soft",
                              )}
                            />
                          ) : (
                            <span className="block w-[92px] px-1.5 text-right">{values[k] ? formatAccounting(Number(values[k])) : <span className="text-muted-foreground">—</span>}</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="border-b border-border/60 px-3 py-1 text-right font-medium">{money(periods.reduce((a, p) => a + num(`${r.accountId}_${p}`), 0))}</td>
                  </tr>
                ))}
                <tr className="bg-navy-50/50 font-semibold">
                  <th scope="row" className="sticky left-0 z-10 border-b border-border bg-navy-50 px-4 py-1.5 text-left">Total {s.label.toLowerCase()}</th>
                  {t.map((c, i) => <td key={periods[i]} className="border-b border-border px-2 py-1.5 text-right">{money(c)}</td>)}
                  <td className="border-b border-border px-3 py-1.5 text-right">{money(sum(t))}</td>
                </tr>
              </SectionRows>
            );
          })}
          <tr className="bg-navy-100/60 font-semibold text-navy-900">
            <th scope="row" className="sticky left-0 z-10 bg-navy-100 px-4 py-2 text-left">Net operating income</th>
            {totals.noi.map((c, i) => <td key={periods[i]} className="px-2 py-2 text-right">{money(c)}</td>)}
            <td className="px-3 py-2 text-right">{money(sum(totals.noi))}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );

  if (!canEdit) return table;
  return (
    <ActionForm action={saveBudgetLines} submitLabel="Save budget" inlineSuccess className="space-y-3 pb-4 [&>div:last-child]:px-5">
      <Hidden name="budget_id" value={budgetId} />
      {table}
      <p className="px-5 text-[11.5px] text-muted-foreground">Enter monthly amounts; leave a cell blank for no budget. Contra-revenue lines (vacancy, concessions, bad debt) are entered as negatives.</p>
    </ActionForm>
  );
}

function SectionRows({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
