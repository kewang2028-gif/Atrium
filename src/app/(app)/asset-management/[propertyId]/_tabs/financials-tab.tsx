import { NoiTrendChart } from "@/components/charts/noi-trend-chart";
import { TrendLineChart } from "@/components/charts/trend-line-chart";
import { DataNote } from "@/components/data/financial-cells";
import { StatementTable } from "@/components/data/statement-table";
import { EmptyState } from "@/components/feedback/states";
import { Section } from "@/components/layout/page-header";
import { getPropertyFinancials } from "@/lib/data/assets";
import { addMonths } from "@/lib/finance/periods";
import Link from "next/link";
import { formatDate, formatMonthLong, titleCase } from "@/lib/format";
import { ManualEntriesList, PostActualsDialog } from "../../_components/actuals-forms";
import { PeriodPicker } from "../../_components/period-picker";

export async function FinancialsTab({ propertyId, params }: { propertyId: string; params: Record<string, string | string[] | undefined> }) {
  const data = await getPropertyFinancials(propertyId, params);
  const sectionOf = new Map(data.categories.map((c) => [c.code, c]));
  const accounts = data.glAccounts
    .filter((g) => g.isActive && (!g.assetClass || g.assetClass === data.property.assetClass))
    .map((g) => ({ id: g.id, accountNumber: g.accountNumber, name: g.name, section: sectionOf.get(g.category)?.section ?? "non_operating", isContra: sectionOf.get(g.category)?.isContra ?? false }));
  const nextMonth = data.latestClosed ? addMonths(data.latestClosed, 1).slice(0, 7) : new Date().toISOString().slice(0, 7);

  if (!data.latestClosed || !data.statement || !data.window) {
    return (
      <div className="space-y-4">
        <div className="surface">
          <EmptyState
            title="No actuals recorded"
            description="This organization has no monthly actuals yet. Record a month of actuals to see the operating statement, NOI and history."
            action={<PostActualsDialog propertyId={propertyId} accounts={accounts} defaultMonth={nextMonth} />}
          />
        </div>
      </div>
    );
  }
  const w = data.window;
  const label = w.preset === "month" ? formatMonthLong(w.asOf) : `${formatMonthLong(w.from)} – ${formatMonthLong(w.asOf)}`;
  const withActuals = data.monthly.filter((m) => m.noi !== null);
  const hasActuals = data.statement.some((l) => l.kind === "line" && l.actual !== 0);

  return (
    <div className="space-y-4">
      <Section
        title="Operating statement"
        description={`${label} · NOI = operating revenue − operating expenses; capital items are shown below NOI`}
        actions={
          <>
            <PeriodPicker preset={w.preset} asOf={w.asOf} max={data.latestClosed} />
            <PostActualsDialog propertyId={propertyId} accounts={accounts} defaultMonth={nextMonth} />
          </>
        }
      >
        {hasActuals ? (
          <>
            <StatementTable
              lines={data.statement}
              showBudget={Boolean(data.fullyBudgeted)}
              showPrior={Boolean(data.hasPrior)}
              caption={`Operating statement, ${label}`}
            />
            <div className="space-y-1 border-t border-border px-5 py-3">
              {!data.fullyBudgeted ? <DataNote>Budget columns are hidden: not every month in this window has an approved budget for this property.</DataNote> : null}
              {!data.hasPrior ? <DataNote>Prior-year columns are hidden: the same months last year do not all have actuals, so the comparison would not be like-for-like.</DataNote> : null}
              <DataNote>Vacancy loss, loss to lease, concessions and bad debt are contra-revenue and reduce rental revenue. Economic occupancy = rental revenue ÷ gross potential rent.</DataNote>
            </div>
          </>
        ) : (
          <EmptyState title="No actuals in this window" description="Choose a different period, or record actuals for these months." />
        )}
      </Section>

      {withActuals.length ? (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <NoiTrendChart
            title="NOI history"
            description="Monthly NOI over the last 24 months, actual vs approved budget"
            data={withActuals.map((m) => ({ period: m.period, actual: m.noi!, budget: m.budgetNoi }))}
          />
          <TrendLineChart
            title="Revenue & operating expenses"
            description="Monthly, last 24 months"
            format="currency"
            series={[
              { key: "revenue", label: "Operating revenue", color: "var(--series-1)" },
              { key: "opex", label: "Operating expenses", color: "var(--series-2)" },
            ]}
            data={data.monthly.map((m) => ({ period: m.period, revenue: m.revenue, opex: m.opex }))}
          />
          <TrendLineChart
            title="Economic occupancy"
            description="Rental revenue ÷ gross potential rent, by month"
            format="percent"
            series={[{ key: "econ", label: "Economic occupancy", color: "var(--series-1)" }]}
            data={data.monthly.map((m) => ({ period: m.period, econ: m.economicOccupancy }))}
          />
        </div>
      ) : null}

      <Section title="Manually recorded entries" description="The 50 most recent entries posted from this screen">
        <ManualEntriesList entries={data.manualEntries} />
      </Section>

      {"sourceStatements" in data && data.sourceStatements ? (
        <Section title="Posted from uploaded statements" description="Approved operating statements and the ledger records each one created, with the source file">
          {data.sourceStatements.length ? (
            <div className="relative overflow-x-auto">
              <table className="tabular w-full text-[13px] whitespace-nowrap">
                <caption className="sr-only">Approved uploaded statements for this property</caption>
                <thead className="bg-navy-50/70 text-left text-[11px] font-semibold tracking-wide text-navy-600 uppercase">
                  <tr>
                    <th scope="col" className="px-5 py-2.5">Period</th><th scope="col" className="px-3 py-2.5">Figures</th>
                    <th scope="col" className="px-3 py-2.5">Result</th><th scope="col" className="px-3 py-2.5">Approved</th>
                    <th scope="col" className="px-3 py-2.5">Source file</th><th scope="col" className="px-3 py-2.5"><span className="sr-only">Open</span></th>
                  </tr>
                </thead>
                <tbody>
                  {data.sourceStatements.map((s) => (
                    <tr key={s.id} className="border-t border-border/60">
                      <td className="px-5 py-2.5 text-navy-900">{titleCase(s.statementType)} · {formatDate(s.periodStart)} – {formatDate(s.periodEnd)}</td>
                      <td className="px-3 py-2.5 text-navy-700">{s.basis === "budget" ? "Budget" : "Actuals"}</td>
                      <td className="px-3 py-2.5 text-navy-700">
                        {s.postingTarget === "ledger" ? `${s.recordCount} ledger record(s)${s.replaced ? `, replaced ${s.replaced}` : ""}` : s.postingTarget === "budget_draft" ? "Draft budget version" : "Kept with the statement"}
                      </td>
                      <td className="px-3 py-2.5 text-navy-700">{s.approvedAt ? formatDate(s.approvedAt.slice(0, 10)) : "—"}</td>
                      <td className="px-3 py-2.5 text-navy-700">
                        {s.document ? <a href={`/api/documents/${s.document.id}`} className="underline-offset-2 hover:underline">{s.document.fileName}</a> : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-right"><Link href={`/ai-analysis/${s.id}`} className="text-[12px] font-medium text-navy-700 underline-offset-2 hover:underline">Open review</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="No approved uploads" description="Statements approved in AI Operating Statement Analysis appear here with links to their source files." className="py-8" />
          )}
        </Section>
      ) : null}
    </div>
  );
}
