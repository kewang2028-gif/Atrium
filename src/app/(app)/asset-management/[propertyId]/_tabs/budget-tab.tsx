import Link from "next/link";
import { DomainStatus } from "@/components/data/badges";
import { DataNote } from "@/components/data/financial-cells";
import { StatementTable } from "@/components/data/statement-table";
import { EmptyState } from "@/components/feedback/states";
import { Section } from "@/components/layout/page-header";
import { getPropertyBudgets } from "@/lib/data/assets";
import { loadCategories } from "@/lib/data/core";
import { fiscalYearOf } from "@/lib/finance/periods";
import { formatCurrency, formatDate, formatMonthLong } from "@/lib/format";
import { cn } from "@/lib/utils";
import { BudgetActions, BudgetGrid, CreateBudgetDialog } from "../../_components/budget-forms";

export async function BudgetTab({ propertyId, params }: { propertyId: string; params: Record<string, string | string[] | undefined> }) {
  const [data, categories] = await Promise.all([getPropertyBudgets(propertyId, params), loadCategories()]);
  const sectionOf = new Map(categories.map((c) => [c.code, c.section]));
  const currentFy = data.latestClosed ? fiscalYearOf(data.latestClosed, data.fiscalYearStartMonth) : new Date().getUTCFullYear();
  const nextFy = Math.min(Math.max(currentFy, ...data.budgets.map((b) => b.fiscalYear)) + 1, currentFy + 2);
  const versionLabel = (b: { fiscalYear: number; versionName: string }) => `FY${b.fiscalYear} · ${b.versionName}`;
  const create = <CreateBudgetDialog propertyId={propertyId} defaultYear={nextFy} budgets={data.budgets.map((b) => ({ id: b.id, label: versionLabel(b) }))} />;

  if (!data.budgets.length) {
    return (
      <div className="surface">
        <EmptyState title="No budgets yet" description="Create a budget version for a fiscal year. Approved budgets are used for budget-vs-actual reporting across the platform." action={create} />
      </div>
    );
  }
  const s = data.selected!;
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[280px_minmax(0,1fr)]">
      <Section title="Budget versions" actions={create} bodyClassName="max-h-[640px] overflow-y-auto">
        <ul className="divide-y divide-border">
          {data.budgets.map((b) => (
            <li key={b.id}>
              <Link
                href={`/asset-management/${propertyId}?tab=budget&budget=${b.id}`}
                scroll={false}
                aria-current={b.id === s.id ? "true" : undefined}
                className={cn("block px-5 py-3 hover:bg-navy-50/60", b.id === s.id && "bg-navy-50 shadow-[inset_3px_0_0_var(--color-gold-500)]")}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium text-navy-900">{versionLabel(b)}</span>
                  <DomainStatus value={b.status} />
                </div>
                <p className="tabular mt-0.5 text-[12px] text-muted-foreground">
                  NOI {formatCurrency(b.totals.noi, { compact: true })}
                  {b.isOfRecord ? " · budget of record" : ""}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      <div className="min-w-0 space-y-4">
        <Section
          title={versionLabel(s)}
          description={
            s.status === "approved"
              ? `Approved ${formatDate(s.approvedAt)}${s.isOfRecord ? " · budget of record for reporting" : " · superseded by a later approval"}`
              : s.status === "draft" ? "Draft · editable" : s.status === "submitted" ? "Submitted · awaiting approval" : "Archived · reference only"
          }
          actions={<BudgetActions budgetId={s.id} propertyId={propertyId} status={s.status} label={versionLabel(s)} />}
        >
          <dl className="tabular grid grid-cols-2 divide-x divide-border border-b border-border sm:grid-cols-4">
            {[
              ["Operating revenue", s.totals.revenue],
              ["Operating expenses", s.totals.opex],
              ["NOI", s.totals.noi],
              ["Capital (below NOI)", s.totals.capital],
            ].map(([k, v]) => (
              <div key={k as string} className="px-5 py-3">
                <dt className="text-[11px] text-muted-foreground">{k}</dt>
                <dd className="text-[16px] font-semibold text-navy-900">{formatCurrency(v as number)}</dd>
              </div>
            ))}
          </dl>
          {s.notes ? <p className="border-b border-border px-5 py-2.5 text-[12.5px] text-navy-700">{s.notes}</p> : null}
          {data.grid ? (
            <BudgetGrid
              key={s.id}
              budgetId={s.id}
              periods={data.grid.periods}
              editable={s.status === "draft"}
              rows={data.grid.rows
                .filter((r) => ["revenue", "operating_expense", "capital"].includes(sectionOf.get(r.account.category) ?? ""))
                .map((r) => ({ accountId: r.account.id, accountNumber: r.account.accountNumber, name: r.account.name, section: sectionOf.get(r.account.category)!, amounts: r.amounts }))}
            />
          ) : null}
        </Section>

        <Section
          title="Budget vs actual"
          description={data.comparison ? `FY${s.fiscalYear} through ${formatMonthLong(data.comparison.through!)}, closed months only` : `FY${s.fiscalYear}`}
        >
          {data.comparison ? (
            <>
              <StatementTable lines={data.comparison.rows} showBudget showPrior={false} caption={`Budget vs actual, FY${s.fiscalYear}`} budgetLabel={s.versionName} />
              <div className="border-t border-border px-5 py-3">
                <DataNote>
                  Compares this version&rsquo;s lines with recorded actuals for the closed months of the fiscal year
                  ({data.comparison.periodsWithActuals} {data.comparison.periodsWithActuals === 1 ? "month" : "months"} with actuals).
                  Favourable variances are green: revenue above budget, expenses below budget.
                </DataNote>
              </div>
            </>
          ) : (
            <p className="px-5 py-4 text-[13px] text-muted-foreground">No months of FY{s.fiscalYear} have closed yet, so there are no actuals to compare.</p>
          )}
        </Section>
      </div>
    </div>
  );
}
