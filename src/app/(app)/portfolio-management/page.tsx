import { Briefcase, Landmark, Percent, Receipt, TrendingUp, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AllocationDonut } from "@/components/charts/allocation-donut";
import { ComparisonBarChart } from "@/components/charts/comparison-bar-chart";
import { NoiTrendChart } from "@/components/charts/noi-trend-chart";
import { TrendLineChart } from "@/components/charts/trend-line-chart";
import { ASSET_CLASS_META, AssetClassBadge, DomainStatus } from "@/components/data/badges";
import { DataNote, Unavailable, VarianceText } from "@/components/data/financial-cells";
import { KpiCard } from "@/components/data/kpi-card";
import { ReportFilterBar } from "@/components/data/report-filters";
import { EmptyState, PageSkeleton } from "@/components/feedback/states";
import { PageHeader, Section } from "@/components/layout/page-header";
import { getPortfolioManagement } from "@/lib/data/portfolios";
import type { GroupSummary } from "@/lib/data/reporting";
import { formatCurrency, formatPercent, lowerFirst, titleCase } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PropertyRankings } from "../_components/property-rankings";
import { AssignPropertiesDialog, DeletePortfolioButton, PortfolioFormDialog } from "./_components/portfolio-forms";

export const metadata: Metadata = { title: "Portfolio Management" };

type Props = PageProps<"/portfolio-management">;

export default function PortfolioManagementPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PortfolioManagementView searchParams={searchParams} />
    </Suspense>
  );
}

async function PortfolioManagementView({ searchParams }: Pick<Props, "searchParams">) {
  const data = await getPortfolioManagement(await searchParams);
  const { perf } = data;
  const f = perf.filters;
  const fin = perf.canViewFinancials;
  const selectedPortfolio = f.portfolioId && f.portfolioId !== "unassigned" ? data.cards.find((c) => c.id === f.portfolioId) ?? null : null;
  const t = perf.totals;
  const valued = perf.selected.filter((s) => s.property.currentValuation !== null);

  return (
    <div className="space-y-5">
      <PageHeader
        description="Create portfolios, assign properties and compare consolidated performance. Each property belongs to at most one portfolio, so totals never double count."
        actions={data.canWrite ? <PortfolioFormDialog /> : undefined}
      />

      {/* Portfolio cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {data.cards.map((c) => {
          const g = data.byPortfolio.find((x) => x.key === c.id);
          const active = f.portfolioId === c.id;
          return (
            <div key={c.id} className={cn("surface flex flex-col p-4", active && "ring-2 ring-gold-500")}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] tracking-wide text-muted-foreground uppercase">{c.code} · {titleCase(c.strategy)}</p>
                  <Link href={active ? "/portfolio-management" : `/portfolio-management?portfolio=${c.id}`} className="mt-0.5 block truncate text-[15px] font-semibold text-navy-900 hover:underline">
                    {c.name}
                  </Link>
                </div>
                {c.status === "archived" ? <DomainStatus value="archived" /> : null}
              </div>
              <dl className="tabular mt-3 grid grid-cols-3 gap-2 text-[12px]">
                <div><dt className="text-muted-foreground">Properties</dt><dd className="text-[15px] font-semibold text-navy-900">{c.propertyCount}</dd></div>
                <div><dt className="text-muted-foreground">Value</dt><dd className="text-[15px] font-semibold text-navy-900">{c.valuedCount ? formatCurrency(c.value, { compact: true }) : "—"}</dd></div>
                <div><dt className="text-muted-foreground">NOI</dt><dd className="text-[15px] font-semibold text-navy-900">{fin && g?.actual.months ? formatCurrency(g.actual.noi, { compact: true }) : "—"}</dd></div>
              </dl>
              <div className="mt-auto flex flex-wrap items-center gap-1 pt-3">
                <AssignPropertiesDialog portfolio={c} properties={perf.allProperties.map((p) => ({ id: p.id, name: p.name, assetClass: p.assetClass, portfolioId: p.portfolioId, portfolioName: p.portfolioName }))} />
                <PortfolioFormDialog portfolio={c} />
                <DeletePortfolioButton portfolio={c} />
              </div>
            </div>
          );
        })}
        {data.cards.length === 0 ? (
          <div className="surface md:col-span-2 xl:col-span-4">
            <EmptyState icon={Briefcase} title="No portfolios yet" description="Create a portfolio, then assign properties to it." />
          </div>
        ) : null}
      </div>

      <ReportFilterBar
        state={{ portfolioId: f.portfolioId, propertyId: f.propertyId, assetClass: f.assetClass, preset: f.preset, asOf: f.asOf, from: f.from, to: f.to }}
        portfolios={perf.portfolios.map((p) => ({ id: p.id, name: p.name }))}
        properties={perf.allProperties.map((p) => ({ id: p.id, name: p.name, portfolioId: p.portfolioId, assetClass: p.assetClass }))}
        latestClosed={perf.latestClosed}
      />

      {perf.selected.length === 0 ? (
        <div className="surface"><EmptyState title="No properties in this selection" description={selectedPortfolio ? "Assign properties to this portfolio to see consolidated results." : "Change or reset the filters."} /></div>
      ) : (
        <>
          <p className="text-[12.5px] text-muted-foreground">
            <span className="font-medium text-navy-800">{selectedPortfolio?.name ?? (f.portfolioId === "unassigned" ? "Properties not in a portfolio" : "All portfolios")}</span>
            {" · "}{f.label} · {perf.selected.length} {perf.selected.length === 1 ? "property" : "properties"}, each counted once
          </p>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <KpiCard label="Value" icon={Landmark} value={valued.length ? formatCurrency(valued.reduce((s, v) => s + (v.property.currentValuation ?? 0), 0), { compact: true }) : <Unavailable reason="No valuations" />} caption={valued.length < perf.selected.length ? `${perf.selected.length - valued.length} without a valuation` : "Latest valuations"} />
            <KpiCard label="NOI" icon={TrendingUp} value={fin && t.months ? formatCurrency(t.noi, { compact: true }) : <Unavailable reason={fin ? "No actuals" : "Financial access required"} />} caption={perf.budget && fin ? undefined : "No approved budget for comparison"} footer={perf.budget && fin ? <p className="text-[12px] text-muted-foreground">vs budget <VarianceText actual={perf.budget.actual.noi} budget={perf.budget.budget.noi} /></p> : null} />
            <KpiCard label="Operating revenue" icon={Wallet} value={fin && t.months ? formatCurrency(t.totalRevenue, { compact: true }) : <Unavailable reason={fin ? "No actuals" : "Financial access required"} />} />
            <KpiCard label="Operating expenses" icon={Receipt} value={fin && t.months ? formatCurrency(t.operatingExpenses, { compact: true }) : <Unavailable reason={fin ? "No actuals" : "Financial access required"} />} caption={fin && t.totalRevenue ? `Expense ratio ${formatPercent(t.operatingExpenses / t.totalRevenue)}` : undefined} />
            <KpiCard label="Economic occupancy" icon={Percent} value={fin && t.grossPotentialRent ? formatPercent(t.rentalRevenue / t.grossPotentialRent) : <Unavailable reason={fin ? "No gross potential rent recorded" : "Financial access required"} />} caption="Rental revenue ÷ gross potential rent" />
          </div>

          {fin && t.months ? (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <NoiTrendChart data={perf.monthly.filter((m) => m.actual.months).map((m) => ({ period: m.period, actual: m.actual.noi, budget: m.budgetNoi }))} description={`Consolidated monthly NOI, ${lowerFirst(f.label)}`} />
              <TrendLineChart
                title="Revenue & expenses"
                description="Consolidated operating revenue and expenses by month"
                format="currency"
                series={[{ key: "rev", label: "Operating revenue", color: "var(--series-1)" }, { key: "opex", label: "Operating expenses", color: "var(--series-2)" }]}
                data={perf.monthly.map((m) => ({ period: m.period, rev: m.actual.months ? m.actual.totalRevenue : null, opex: m.actual.months ? m.actual.operatingExpenses : null }))}
              />
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            {data.occupancyTrend.length ? (
              <div className="xl:col-span-2">
                <TrendLineChart
                  title="Physical occupancy"
                  description="Month-end, from lease history. Multifamily on a unit basis; retail and office on a square-foot basis."
                  format="percent"
                  series={[
                    ...(data.occupancyTrend.some((o) => o.units !== null) ? [{ key: "units", label: "Multifamily (units)", color: ASSET_CLASS_META.multifamily.color }] : []),
                    ...(data.occupancyTrend.some((o) => o.sf !== null) ? [{ key: "sf", label: "Commercial (SF)", color: ASSET_CLASS_META.office.color }] : []),
                  ]}
                  data={data.occupancyTrend.map((o) => ({ period: o.period, units: o.units, sf: o.sf }))}
                />
              </div>
            ) : null}
            <AllocationDonut
              title="Allocation by value"
              description="Share of recorded valuations by asset class"
              centerLabel="Value"
              slices={data.byClass.map((g) => ({ key: g.key, label: g.label, value: g.value, color: ASSET_CLASS_META[g.key as "retail"].color, detail: `${g.propertyCount} properties` }))}
            />
          </div>

          {fin ? (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <ComparisonBarChart
                title="Property performance"
                description="NOI vs budget for months with an approved budget"
                data={perf.selected.filter((s) => s.budget).map((s) => ({ label: s.property.code, title: s.property.name, a: s.budget!.actual.noi, b: s.budget!.budget.noi }))}
              />
              <BudgetVariances data={data} />
            </div>
          ) : null}

          <GroupTable title="Comparison by asset class" groups={data.byClass} fin={fin} kind="class" />
          {!f.portfolioId ? <GroupTable title="Comparison by portfolio" groups={data.byPortfolio} fin={fin} kind="portfolio" /> : null}

          <Section title="Property comparison" description={`${f.label}. Select a property to open it.`}>
            <PropertyRankings rows={data.rankings} showFinancials={fin} periodLabel={f.label} />
          </Section>
        </>
      )}
    </div>
  );
}

function BudgetVariances({ data }: { data: Awaited<ReturnType<typeof getPortfolioManagement>> }) {
  const rows = data.perf.selected.filter((s) => s.budget).map((s) => {
    const b = s.budget!;
    return {
      id: s.property.id, name: s.property.name, revenueVar: b.actual.totalRevenue - b.budget.totalRevenue, opexVar: b.actual.operatingExpenses - b.budget.operatingExpenses,
      noiVar: b.actual.noi - b.budget.noi, b,
    };
  }).sort((a, b) => a.noiVar - b.noiVar);
  const missing = data.perf.selected.filter((s) => !s.budget && s.actual.months).length;
  return (
    <Section title="Budget variances" description="Actual − budget for budgeted months, sorted by NOI variance (least favourable first)">
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="tabular w-full min-w-[520px] text-[13px]">
            <thead className="bg-navy-50/70 text-[11px] font-semibold tracking-wide text-navy-600 uppercase">
              <tr>
                <th className="px-5 py-2 text-left">Property</th>
                <th className="px-3 py-2 text-right">Revenue</th>
                <th className="px-3 py-2 text-right">Expenses</th>
                <th className="px-3 py-2 text-right">NOI</th>
                <th className="px-5 py-2 text-right">NOI %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-5 py-2"><Link className="hover:underline" href={`/asset-management/${r.id}?tab=financials`}>{r.name}</Link></td>
                  <td className={cn("px-3 py-2 text-right", r.revenueVar > 0 ? "text-success" : r.revenueVar < 0 ? "text-danger" : "")}>{formatCurrency(r.revenueVar, { compact: true })}</td>
                  <td className={cn("px-3 py-2 text-right", r.opexVar < 0 ? "text-success" : r.opexVar > 0 ? "text-danger" : "")}>{formatCurrency(r.opexVar, { compact: true })}</td>
                  <td className={cn("px-3 py-2 text-right font-medium", r.noiVar > 0 ? "text-success" : r.noiVar < 0 ? "text-danger" : "")}>{formatCurrency(r.noiVar, { compact: true })}</td>
                  <td className="px-5 py-2 text-right"><VarianceText actual={r.b.actual.noi} budget={r.b.budget.noi} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {missing ? <DataNote className="border-t border-border px-5 py-2">{missing} {missing === 1 ? "property has" : "properties have"} actuals but no approved budget in this window and {missing === 1 ? "is" : "are"} not listed.</DataNote> : null}
        </div>
      ) : (
        <p className="px-5 py-4 text-[13px] text-muted-foreground">No approved budgets cover this selection and period.</p>
      )}
    </Section>
  );
}

function GroupTable({ title, groups, fin, kind }: { title: string; groups: GroupSummary[]; fin: boolean; kind: "class" | "portfolio" }) {
  return (
    <Section title={title} bodyClassName="overflow-x-auto">
      <table className="tabular w-full min-w-[780px] text-[13px]">
        <thead className="bg-navy-50/70 text-[11px] font-semibold tracking-wide text-navy-600 uppercase">
          <tr>
            <th className="px-5 py-2 text-left">{kind === "class" ? "Asset class" : "Portfolio"}</th>
            <th className="px-3 py-2 text-right">Properties</th>
            <th className="px-3 py-2 text-right">Value</th>
            {fin ? (
              <>
                <th className="px-3 py-2 text-right">Revenue</th>
                <th className="px-3 py-2 text-right">Expenses</th>
                <th className="px-3 py-2 text-right">NOI</th>
                <th className="px-3 py-2 text-right">NOI vs budget</th>
                <th className="px-3 py-2 text-right">Econ. occ.</th>
              </>
            ) : null}
            <th className="px-3 py-2 text-right">Occ. (units)</th>
            <th className="px-5 py-2 text-right">Occ. (SF)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/70">
          {groups.map((g) => (
            <tr key={g.key}>
              <td className="px-5 py-2.5">
                {kind === "class" ? <AssetClassBadge assetClass={g.key as "office"} /> : g.key === "unassigned" ? <span className="text-muted-foreground">{g.label}</span> : <Link className="font-medium hover:underline" href={`/portfolio-management?portfolio=${g.key}`}>{g.label}</Link>}
              </td>
              <td className="px-3 py-2.5 text-right">{g.propertyCount}</td>
              <td className="px-3 py-2.5 text-right">{g.valuedCount ? formatCurrency(g.value, { compact: true }) : "—"}</td>
              {fin ? (
                <>
                  <td className="px-3 py-2.5 text-right">{g.actual.months ? formatCurrency(g.actual.totalRevenue, { compact: true }) : "—"}</td>
                  <td className="px-3 py-2.5 text-right">{g.actual.months ? formatCurrency(g.actual.operatingExpenses, { compact: true }) : "—"}</td>
                  <td className="px-3 py-2.5 text-right font-semibold">{g.actual.months ? formatCurrency(g.actual.noi, { compact: true }) : "—"}</td>
                  <td className="px-3 py-2.5 text-right"><VarianceText actual={g.budget?.actual.noi ?? 0} budget={g.budget?.budget.noi} /></td>
                  <td className="px-3 py-2.5 text-right">{formatPercent(g.economicOccupancy)}</td>
                </>
              ) : null}
              <td className="px-3 py-2.5 text-right">{g.unitOccupancy.total ? formatPercent(g.unitOccupancy.value) : "—"}</td>
              <td className="px-5 py-2.5 text-right">{g.sfOccupancy.total ? formatPercent(g.sfOccupancy.value) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}
