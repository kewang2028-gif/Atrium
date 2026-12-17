import { Building, Building2, CalendarClock, Landmark, Layers, Percent, Receipt, TrendingUp, Wallet, Wrench } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ComparisonBarChart } from "@/components/charts/comparison-bar-chart";
import { NoiTrendChart } from "@/components/charts/noi-trend-chart";
import { AssetClassBadge, DomainStatus } from "@/components/data/badges";
import { DataNote, Unavailable, VarianceText } from "@/components/data/financial-cells";
import { KpiCard } from "@/components/data/kpi-card";
import { ReportFilterBar } from "@/components/data/report-filters";
import { EmptyState, PageSkeleton } from "@/components/feedback/states";
import { PageHeader, Section } from "@/components/layout/page-header";
import { getOverview, type OverviewData } from "@/lib/data/overview";
import { toRankingRows } from "@/lib/data/rankings";
import { changeRatio } from "@/lib/finance/money";
import type { FinancialTotals } from "@/lib/finance/statements";
import { formatCurrency, formatDate, formatMonthLong, formatNumber, formatPercent, formatSF, formatSignedPercent, lowerFirst } from "@/lib/format";
import { PropertyRankings } from "./_components/property-rankings";

export const metadata: Metadata = { title: "Portfolio Overview" };

export default function PortfolioOverviewPage({ searchParams }: PageProps<"/">) {
  return (
    <div className="space-y-5">
      <PageHeader description="Performance across the portfolios, properties and asset classes you can access. Figures are computed from saved actuals, budgets, leases and work orders." />
      <Suspense fallback={<PageSkeleton />}>
        <OverviewContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function OverviewContent({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const data = await getOverview(await searchParams);
  const { perf } = data;
  const f = perf.filters;

  return (
    <>
      <ReportFilterBar
        state={{ portfolioId: f.portfolioId, propertyId: f.propertyId, assetClass: f.assetClass, preset: f.preset, asOf: f.asOf, from: f.from, to: f.to }}
        portfolios={perf.portfolios.map((p) => ({ id: p.id, name: p.name }))}
        properties={perf.allProperties.map((p) => ({ id: p.id, name: p.name, portfolioId: p.portfolioId, assetClass: p.assetClass }))}
        latestClosed={perf.latestClosed}
      />

      {perf.allProperties.length === 0 ? (
        <div className="surface">
          <EmptyState
            icon={Building2}
            title="No properties yet"
            description="Add a property in Asset Management, then record budgets and monthly actuals to see performance here."
            action={<Link className="text-[13px] font-medium text-navy-900 underline-offset-2 hover:underline" href="/asset-management">Go to Asset Management</Link>}
          />
        </div>
      ) : perf.selected.length === 0 ? (
        <div className="surface">
          <EmptyState title="No properties match these filters" description="Change or reset the filters above." />
        </div>
      ) : (
        <>
          <p className="text-[12.5px] text-muted-foreground">
            <span className="font-medium text-navy-800">{f.label}</span>
            {" · "}
            {perf.selected.length} {perf.selected.length === 1 ? "property" : "properties"}
            {perf.latestClosed ? ` · latest closed month ${formatMonthLong(perf.latestClosed)}` : ""}
          </p>
          <Kpis data={data} />
          <Charts data={data} />
          <AssetClassTable data={data} />
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <Section
              title="Property rankings"
              description={perf.canViewFinancials ? `Ranked by NOI, ${lowerFirst(f.label)}. Select a property to open it.` : "Select a property to open it."}
              className="min-w-0 xl:col-span-2"
            >
              <PropertyRankings rows={toRankingRows(perf.selected)} showFinancials={perf.canViewFinancials} periodLabel={f.label} />
            </Section>
            <div className="space-y-4">
              <Expirations data={data} />
              <Maintenance data={data} />
            </div>
          </div>
        </>
      )}
    </>
  );
}

function Kpis({ data }: { data: OverviewData }) {
  const { perf } = data;
  const t = perf.totals;
  // Year-over-year deltas are same-store: only property-months that also have
  // actuals a year earlier are compared, on both sides.
  const ss = perf.yoy;
  const noActuals = perf.canViewFinancials && t.months === 0;
  const finReason = perf.canViewFinancials ? "No actuals are recorded for this selection and period." : "Your role cannot view financial records.";
  const yoy = (pick: (x: FinancialTotals) => number) => (ss ? (pick(ss.prior) === 0 ? null : changeRatio(pick(ss.current), pick(ss.prior))) : null);
  const priorCaption = !ss
    ? "No prior-year actuals to compare"
    : ss.matchedMonths === ss.currentMonths
      ? "vs same period last year"
      : `Same-store vs last year (${ss.matchedMonths} of ${ss.currentMonths} property-months comparable)`;
  const fin = (value: number, pick: (x: FinancialTotals) => number, intent: "higher-is-better" | "lower-is-better") => {
    if (!perf.canViewFinancials || noActuals) return { value: <Unavailable reason={finReason} />, caption: finReason };
    const change = yoy(pick);
    return { value: formatCurrency(value, { compact: true }), delta: ss ? formatSignedPercent(change) : undefined, deltaValue: change, deltaIntent: intent, caption: priorCaption };
  };

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <KpiCard
        label="Total value"
        icon={Landmark}
        value={data.value.valued ? formatCurrency(data.value.total, { compact: true }) : <Unavailable reason="No valuations recorded" />}
        caption={data.value.missing ? `${data.value.missing} ${data.value.missing === 1 ? "property has" : "properties have"} no valuation (excluded)` : "Latest recorded valuations"}
      />
      <KpiCard label={perf.filters.preset === "t12" ? "Annual NOI (T12)" : "NOI"} icon={TrendingUp} {...fin(t.noi, (x) => x.noi, "higher-is-better")} />
      <KpiCard label="Operating revenue" icon={Wallet} {...fin(t.totalRevenue, (x) => x.totalRevenue, "higher-is-better")} />
      <KpiCard label="Operating expenses" icon={Receipt} {...fin(t.operatingExpenses, (x) => x.operatingExpenses, "lower-is-better")} />
      <KpiCard
        label="Physical occupancy"
        icon={Building}
        value={!perf.canViewLeases ? <Unavailable reason="Your role cannot view lease records." /> : (
          <span className="flex flex-col gap-0.5 text-[20px] leading-7">
            {data.occupancy.units.total > 0 ? (
              <span>{formatPercent(data.occupancy.units.value)} <span className="text-[12px] font-normal text-muted-foreground">of {formatNumber(data.occupancy.units.total)} units</span></span>
            ) : null}
            {data.occupancy.sf.total > 0 ? (
              <span>{formatPercent(data.occupancy.sf.value)} <span className="text-[12px] font-normal text-muted-foreground">of {formatSF(data.occupancy.sf.total, { compact: true })}</span></span>
            ) : null}
            {data.occupancy.units.total === 0 && data.occupancy.sf.total === 0 ? <Unavailable reason="No units or suites recorded" /> : null}
          </span>
        )}
        caption="Leased space today, from lease records. Units for multifamily, square feet for retail and office."
      />
      <KpiCard
        label="Economic occupancy"
        icon={Percent}
        value={!perf.canViewFinancials || noActuals ? <Unavailable reason={finReason} /> : t.grossPotentialRent > 0 ? formatPercent(t.rentalRevenue / t.grossPotentialRent) : <Unavailable reason="No gross potential rent recorded" />}
        caption="Rental revenue earned ÷ gross potential rent for the period (after vacancy, loss to lease, concessions and bad debt)."
      />
      <KpiCard label="Properties" icon={Building2} value={formatNumber(perf.selected.length)} caption={`${perf.allProperties.length} in the organization`} />
      <KpiCard
        label="Portfolios"
        icon={Layers}
        value={formatNumber(data.portfolioCount)}
        caption={data.unassignedCount ? `${data.unassignedCount} selected ${data.unassignedCount === 1 ? "property is" : "properties are"} not in a portfolio` : "Each property belongs to at most one portfolio"}
      />
    </div>
  );
}

function Charts({ data }: { data: OverviewData }) {
  const { perf } = data;
  if (!perf.canViewFinancials) {
    return (
      <div className="surface">
        <EmptyState title="Financial charts are hidden" description="Your role does not include access to financial records. Ask an administrator if you need NOI and budget figures." />
      </div>
    );
  }
  if (perf.totals.months === 0) {
    return (
      <div className="surface">
        <EmptyState title="No actuals for this period" description="Record monthly actuals on a property's Financial Performance tab, or choose another period." />
      </div>
    );
  }
  const b = perf.budget;
  const incomplete = perf.monthly.filter((m) => m.actual.months > 0 && !m.budgetComplete).length;
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
      <div className="space-y-1 xl:col-span-2">
        <NoiTrendChart
          data={perf.monthly.map((m) => ({ period: m.period, actual: m.actual.noi, budget: m.budgetNoi }))}
          description={`Monthly NOI, ${lowerFirst(perf.filters.label)}, actual vs approved budget`}
        />
        {incomplete ? <DataNote className="px-1">Budget line omitted for {incomplete} month(s) where not every property with actuals has an approved budget.</DataNote> : null}
      </div>
      <div className="space-y-1">
        {b ? (
          <>
            <ComparisonBarChart
              title="Actual vs budget"
              description="Months with an approved budget only"
              data={[
                { label: "Revenue", title: "Operating revenue", a: b.actual.totalRevenue, b: b.budget.totalRevenue },
                { label: "Expenses", title: "Operating expenses", a: b.actual.operatingExpenses, b: b.budget.operatingExpenses },
                { label: "NOI", title: "Net operating income", a: b.actual.noi, b: b.budget.noi },
              ]}
            />
            <DataNote className="px-1">
              Compares {b.budgetedMonths} of {b.actualMonths} property-months with actuals; months without an approved budget are excluded from both sides.
            </DataNote>
          </>
        ) : (
          <div className="surface h-full">
            <EmptyState title="No approved budgets" description="No approved budget covers this selection and period, so budget variance cannot be calculated." />
          </div>
        )}
      </div>
    </div>
  );
}

function AssetClassTable({ data }: { data: OverviewData }) {
  const fin = data.perf.canViewFinancials;
  return (
    <Section title="Performance by asset class" description={data.perf.filters.label} bodyClassName="relative overflow-x-auto">
      <table className="w-full min-w-[760px] text-[13px]">
        <thead className="bg-navy-50/70 text-[11px] font-semibold tracking-wide text-navy-600 uppercase">
          <tr>
            <th className="px-4 py-2 text-left">Asset class</th>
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
            <th className="px-4 py-2 text-right">Physical occ.</th>
          </tr>
        </thead>
        <tbody className="tabular divide-y divide-border">
          {data.byAssetClass.map((g) => (
            <tr key={g.key}>
              <td className="px-4 py-2.5"><AssetClassBadge assetClass={g.key as "multifamily"} /></td>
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
              <td className="px-4 py-2.5 text-right">
                {g.key === "multifamily"
                  ? <>{formatPercent(g.unitOccupancy.value)} <span className="text-[11px] text-muted-foreground">units</span></>
                  : <>{formatPercent(g.sfOccupancy.value)} <span className="text-[11px] text-muted-foreground">SF</span></>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

function Expirations({ data }: { data: OverviewData }) {
  const e = data.expirations;
  if (!e) return null;
  return (
    <Section
      title="Upcoming lease expirations"
      description={`Commercial, next 12 months · ${e.commercial.length} leases · ${formatSF(e.commercialSf, { compact: true })} · ${formatCurrency(e.commercialRent, { compact: true })}/yr`}
      actions={<CalendarClock className="size-4 text-navy-500" aria-hidden />}
    >
      {e.commercial.length === 0 ? (
        <p className="px-5 py-4 text-[13px] text-muted-foreground">No commercial leases expire in the next 12 months.</p>
      ) : (
        <ul className="max-h-[320px] divide-y divide-border overflow-y-auto">
          {e.commercial.slice(0, 12).map((x) => (
            <li key={x.leaseId}>
              <Link
                href={`/property-management?tab=leases&property=${x.propertyId}`}
                className="flex items-center justify-between gap-3 px-5 py-2.5 hover:bg-navy-50/60 focus-visible:bg-navy-50 focus-visible:outline-none"
              >
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-navy-900">{x.tenantName}</p>
                  <p className="flex items-center gap-1.5 truncate text-[12px] text-muted-foreground">
                    <AssetClassBadge assetClass={x.assetClass} compact className="px-1" />
                    {x.propertyName}
                  </p>
                </div>
                <div className="tabular shrink-0 text-right">
                  <p className="text-[13px] font-medium text-navy-900">{formatDate(x.endDate)}</p>
                  <p className="text-[12px] text-muted-foreground">{x.daysOut} days · {formatCurrency(x.annualRent, { compact: true })}/yr</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="border-t border-border px-5 py-2.5 text-[12px] text-muted-foreground">
        Residential leases ending in the next 90 days: <span className="tabular font-medium text-navy-800">{e.residential90}</span>
      </p>
    </Section>
  );
}

function Maintenance({ data }: { data: OverviewData }) {
  const m = data.maintenance;
  if (!m) return null;
  return (
    <Section title="Outstanding maintenance" description={`${m.open} open work orders`} actions={<Wrench className="size-4 text-navy-500" aria-hidden />}>
      <dl className="grid grid-cols-4 divide-x divide-border border-b border-border text-center">
        {(["emergency", "high", "medium", "low"] as const).map((p) => (
          <div key={p} className="px-2 py-3">
            <dt className="text-[11px] text-muted-foreground capitalize">{p}</dt>
            <dd className={`tabular text-lg font-semibold ${p === "emergency" && m.byPriority[p] ? "text-danger" : "text-navy-900"}`}>{m.byPriority[p]}</dd>
          </div>
        ))}
      </dl>
      {m.oldest.length === 0 ? (
        <p className="px-5 py-4 text-[13px] text-muted-foreground">No open emergency or high-priority work orders.</p>
      ) : (
        <ul className="divide-y divide-border">
          {m.oldest.map((w) => (
            <li key={w.id}>
              <Link
                href={`/property-management?tab=maintenance&property=${w.propertyId}`}
                className="flex items-center justify-between gap-3 px-5 py-2.5 hover:bg-navy-50/60 focus-visible:bg-navy-50 focus-visible:outline-none"
              >
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-navy-900">{w.title}</p>
                  <p className="truncate text-[12px] text-muted-foreground">{w.requestNumber} · {w.propertyName}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  <DomainStatus value={w.priority} />
                  <span className="text-[11px] text-muted-foreground">{w.ageDays} days open</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
