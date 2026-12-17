import { TrendLineChart } from "@/components/charts/trend-line-chart";
import { DataNote, Unavailable } from "@/components/data/financial-cells";
import { EmptyState } from "@/components/feedback/states";
import { Section } from "@/components/layout/page-header";
import { getPropertyMetrics } from "@/lib/data/assets";
import { formatCurrency, formatMonthLong, formatNumber, formatPercent, formatSF, formatYears } from "@/lib/format";

type Metrics = Awaited<ReturnType<typeof getPropertyMetrics>>;

interface Metric {
  label: string;
  value: React.ReactNode;
  note?: string;
}

export async function MetricsTab({ propertyId }: { propertyId: string }) {
  const m = await getPropertyMetrics(propertyId);
  if (m.snapshot.totalUnits === 0) {
    return (
      <div className="surface">
        <EmptyState
          title={m.property.assetClass === "multifamily" ? "No units on record" : "No suites on record"}
          description="Asset-class metrics are calculated from units or suites and their leases. Add them in Property Management."
        />
      </div>
    );
  }
  const metrics = m.property.assetClass === "multifamily" ? multifamily(m) : m.property.assetClass === "retail" ? retail(m) : office(m);
  return (
    <div className="space-y-4">
      <Section
        title={`${m.property.assetClass === "multifamily" ? "Multifamily" : m.property.assetClass === "retail" ? "Retail" : "Office"} metrics`}
        description="Occupancy, rent and leasing figures are as of today from lease records; financial figures use the trailing 12 closed months."
      >
        <dl className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map((x) => (
            <div key={x.label} className="border-b border-border/70 px-5 py-3 sm:border-r">
              <dt className="text-[12px] text-muted-foreground">{x.label}</dt>
              <dd className="tabular mt-0.5 text-[18px] font-semibold text-navy-900">{x.value}</dd>
              {x.note ? <dd className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">{x.note}</dd> : null}
            </div>
          ))}
        </dl>
        <div className="space-y-1 px-5 py-3">
          <DataNote>
            Physical occupancy counts {m.property.assetClass === "multifamily" ? "units" : "square feet"} covered by a lease today. Economic occupancy compares rental revenue earned with gross potential rent.
            Contract rent is what leases require; collected rent is what was received.
          </DataNote>
          {!m.canViewLeases ? <DataNote>Your role cannot view lease records, so lease-based metrics are unavailable.</DataNote> : null}
        </div>
      </Section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {m.canViewLeases ? (
          <TrendLineChart
            title="Physical occupancy"
            description={`Month-end, last 24 months (${m.property.assetClass === "multifamily" ? "unit" : "SF"} basis)`}
            format="percent"
            series={[{ key: "occ", label: "Physical occupancy", color: "var(--series-1)" }]}
            data={m.trend.map((t) => ({ period: t.period, occ: t.occupancy }))}
          />
        ) : null}
        {m.property.assetClass !== "multifamily" && m.canViewLeases ? <Rollover m={m} /> : null}
        {m.property.assetClass !== "multifamily" && m.canViewLeases ? <Concentration m={m} /> : null}
      </div>
    </div>
  );
}

const NA = (reason: string) => <Unavailable reason={reason} />;

function multifamily(m: Metrics): Metric[] {
  const s = m.snapshot;
  const lease = (v: React.ReactNode) => (m.canViewLeases ? v : NA("Lease access required"));
  return [
    { label: "Units", value: formatNumber(s.totalUnits) },
    { label: "Occupied units", value: lease(formatNumber(s.occupiedUnits)) },
    { label: "Physical occupancy", value: lease(formatPercent(m.physical)), note: "Occupied units ÷ units" },
    {
      label: "Economic occupancy (T12)",
      value: m.financial?.economicOccupancy != null ? formatPercent(m.financial.economicOccupancy) : NA(m.canViewFinancials ? "No gross potential rent recorded" : "Financial access required"),
      note: m.financial ? `${formatMonthLong(m.financial.t12From)} – ${formatMonthLong(m.financial.t12To)}` : undefined,
    },
    { label: "Average rent per unit", value: lease(m.rent.avgRentPerUnit === null ? NA("No occupied units") : formatCurrency(m.rent.avgRentPerUnit)), note: "Monthly contract rent per occupied unit" },
    { label: "Rent per SF", value: lease(m.rent.rentPerSf === null ? NA("No occupied square feet") : `${formatCurrency(m.rent.rentPerSf, { cents: true })}/yr`), note: "Annualized contract rent ÷ occupied SF" },
    { label: "Average market rent", value: m.rent.avgMarketRentPerUnit === null ? NA("No market rents recorded") : formatCurrency(m.rent.avgMarketRentPerUnit), note: "Per unit, monthly" },
    {
      label: "Delinquency",
      value: m.receivables ? formatPercent(m.receivables.delinquencyRate) : NA(m.canViewFinancials ? "No rent receivables recorded" : "Financial access required"),
      note: m.receivables ? `${formatCurrency(m.receivables.outstanding)} outstanding of ${formatCurrency(m.receivables.billed)} billed · ${m.receivables.delinquentLeases} leases · ${periodsNote(m.receivablePeriods)}` : undefined,
    },
    {
      label: "Collection rate",
      value: m.receivables ? formatPercent(m.receivables.collectionRate) : NA("No rent receivables recorded"),
      note: m.receivables ? "Collected ÷ billed contract rent" : undefined,
    },
    { label: "Renewals (12 mo)", value: lease(formatNumber(m.activity.renewals)), note: m.activity.renewalRate === null ? undefined : `Renewal rate ${formatPercent(m.activity.renewalRate)} of expiring residents` },
    { label: "Move-outs (12 mo)", value: lease(formatNumber(m.activity.moveOuts)) },
    { label: "Turnover (12 mo)", value: lease(formatPercent(m.activity.turnoverRate)), note: "Move-outs ÷ units" },
  ];
}

function retail(m: Metrics): Metric[] {
  const s = m.snapshot;
  const f = m.financial;
  const lease = (v: React.ReactNode) => (m.canViewLeases ? v : NA("Lease access required"));
  const fin = (v: number | undefined) => (f ? formatCurrency(v ?? 0) : NA(m.canViewFinancials ? "No actuals recorded" : "Financial access required"));
  const top = m.concentration[0];
  return [
    { label: "Rentable SF", value: formatSF(s.rentableSf) },
    { label: "Physical occupancy", value: lease(formatPercent(m.physical)), note: `${formatSF(s.occupiedSf)} leased` },
    { label: "Annualized base rent", value: lease(formatCurrency(m.annualBaseRent)), note: `${m.currentLeaseCount} current leases · ${m.rent.rentPerSf === null ? "—" : formatCurrency(m.rent.rentPerSf, { cents: true })}/SF` },
    { label: "Additional rent (T12)", value: f ? formatCurrency((f.recoveries ?? 0) + (f.percentageRent ?? 0)) : fin(undefined), note: "Expense recoveries + percentage rent" },
    { label: "Expense recoveries (T12)", value: fin(f?.recoveries), note: "CAM, tax and insurance reimbursements" },
    { label: "Percentage rent (T12)", value: fin(f?.percentageRent) },
    {
      label: "Sales per SF",
      value: m.sales?.salesPsf != null ? `${formatCurrency(m.sales.salesPsf, { cents: true })}` : NA("No tenant reported a full 12 months of sales"),
      note: m.sales ? `${m.sales.reportingLeases} of ${m.sales.currentLeases} tenants reported all 12 months (${formatSF(m.sales.reportingSf)})` : undefined,
    },
    { label: "Expiring in 12 months", value: lease(expiring12(m)), note: "Current leases ending within a year" },
    { label: "Largest tenant", value: lease(top ? formatPercent(top.share) : NA("No current leases")), note: top ? `${top.tenantName} · share of base rent` : undefined },
    { label: "Top 5 tenants", value: lease(m.concentration.length ? formatPercent(m.concentration.slice(0, 5).reduce((a, t) => a + t.share, 0)) : NA("No current leases")), note: "Share of annualized base rent" },
    { label: "WALT", value: lease(m.walt === null ? NA("No current leases") : formatYears(m.walt)), note: "Weighted by annualized base rent" },
    {
      label: "Delinquency",
      value: m.receivables ? formatPercent(m.receivables.delinquencyRate) : NA("No rent receivables recorded"),
      note: m.receivables ? `${formatCurrency(m.receivables.outstanding)} outstanding · ${periodsNote(m.receivablePeriods)}` : undefined,
    },
  ];
}

function office(m: Metrics): Metric[] {
  const s = m.snapshot;
  const lease = (v: React.ReactNode) => (m.canViewLeases ? v : NA("Lease access required"));
  const lc = m.leasingCosts24;
  const e = m.exposure;
  return [
    { label: "Rentable SF", value: formatSF(s.rentableSf) },
    { label: "Physical occupancy", value: lease(formatPercent(m.physical)), note: `${formatSF(s.occupiedSf)} leased` },
    { label: "Rent per SF", value: lease(m.rent.rentPerSf === null ? NA("No occupied square feet") : `${formatCurrency(m.rent.rentPerSf, { cents: true })}/yr`), note: "Annualized contract rent ÷ occupied SF" },
    { label: "WALT", value: lease(m.walt === null ? NA("No current leases") : formatYears(m.walt)), note: "Weighted by annualized base rent" },
    { label: "Rollover in 12 months", value: lease(expiring12(m)) },
    { label: "Vacancy exposure (12 mo)", value: lease(formatPercent(e.exposure12)), note: `Vacant ${formatSF(e.vacantSf)} + expiring ${formatSF(e.expiring12Sf)}, ÷ rentable SF` },
    { label: "Vacancy exposure (24 mo)", value: lease(formatPercent(e.exposure24)), note: `Expiring within 24 months: ${formatSF(e.expiring24Sf)}` },
    {
      label: "TI allowances (24 mo)",
      value: lease(lc.withTi ? formatCurrency(lc.tiTotal) : NA("No TI allowances recorded on recent leases")),
      note: lc.withTi ? `${lc.withTi} of ${lc.leases} new leases · ${lc.tiPerSf === null ? "—" : formatCurrency(lc.tiPerSf, { cents: true })}/SF` : `${lc.leases} leases started`,
    },
    {
      label: "Leasing commissions (24 mo)",
      value: lease(lc.withLc ? formatCurrency(lc.lcTotal) : NA("No leasing commissions recorded on recent leases")),
      note: lc.withLc ? `${lc.withLc} of ${lc.leases} new leases · ${lc.lcPerSf === null ? "—" : formatCurrency(lc.lcPerSf, { cents: true })}/SF` : undefined,
    },
    { label: "Annualized base rent", value: lease(formatCurrency(m.annualBaseRent)), note: `${m.currentLeaseCount} current leases` },
    { label: "Largest tenant", value: lease(m.concentration[0] ? formatPercent(m.concentration[0].share) : NA("No current leases")), note: m.concentration[0]?.tenantName },
    {
      label: "Delinquency",
      value: m.receivables ? formatPercent(m.receivables.delinquencyRate) : NA("No rent receivables recorded"),
      note: m.receivables ? `${formatCurrency(m.receivables.outstanding)} outstanding · ${periodsNote(m.receivablePeriods)}` : undefined,
    },
  ];
}

/** SF of current leases ending within 12 months (month-to-month included). */
function expiring12(m: Metrics) {
  const sf = m.exposure.expiring12Sf;
  return `${formatSF(sf, { compact: true })} · ${formatPercent(m.snapshot.rentableSf ? sf / m.snapshot.rentableSf : null)}`;
}

function periodsNote(periods: string[]) {
  if (!periods.length) return "";
  return periods.length === 1 ? formatMonthLong(periods[0]!) : `${formatMonthLong(periods[0]!)} – ${formatMonthLong(periods[periods.length - 1]!)}`;
}

function Rollover({ m }: { m: Metrics }) {
  const total = m.snapshot.rentableSf;
  return (
    <Section title="Lease rollover" description="Current leases by expiration year; MTM = month-to-month">
      <table className="tabular w-full text-[13px]">
        <thead className="bg-navy-50/70 text-[11px] font-semibold tracking-wide text-navy-600 uppercase">
          <tr>
            <th className="px-5 py-2 text-left">Year</th>
            <th className="px-3 py-2 text-right">Leases</th>
            <th className="px-3 py-2 text-right">SF</th>
            <th className="px-3 py-2 text-right">% of RSF</th>
            <th className="px-5 py-2 text-right">Annual rent</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/70">
          {m.rollover.map((b) => (
            <tr key={b.label}>
              <td className="px-5 py-2">{b.label}</td>
              <td className="px-3 py-2 text-right">{b.leases}</td>
              <td className="px-3 py-2 text-right">{formatNumber(b.rentableSf)}</td>
              <td className="px-3 py-2 text-right">{formatPercent(total ? b.rentableSf / total : null)}</td>
              <td className="px-5 py-2 text-right">{formatCurrency(b.annualRent)}</td>
            </tr>
          ))}
          <tr className="bg-navy-50/50 text-muted-foreground">
            <td className="px-5 py-2">Vacant</td>
            <td className="px-3 py-2 text-right">—</td>
            <td className="px-3 py-2 text-right">{formatNumber(total - m.snapshot.occupiedSf)}</td>
            <td className="px-3 py-2 text-right">{formatPercent(total ? (total - m.snapshot.occupiedSf) / total : null)}</td>
            <td className="px-5 py-2 text-right">—</td>
          </tr>
        </tbody>
      </table>
    </Section>
  );
}

function Concentration({ m }: { m: Metrics }) {
  return (
    <Section title="Tenant concentration" description="Top tenants by share of annualized base rent">
      {m.concentration.length ? (
        <table className="tabular w-full text-[13px]">
          <thead className="bg-navy-50/70 text-[11px] font-semibold tracking-wide text-navy-600 uppercase">
            <tr>
              <th className="px-5 py-2 text-left">Tenant</th>
              <th className="px-3 py-2 text-right">SF</th>
              <th className="px-3 py-2 text-right">Annual rent</th>
              <th className="px-5 py-2 text-right">Share</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {m.concentration.map((t) => (
              <tr key={t.tenantId}>
                <td className="max-w-[220px] truncate px-5 py-2">{t.tenantName}</td>
                <td className="px-3 py-2 text-right">{formatNumber(t.rentableSf)}</td>
                <td className="px-3 py-2 text-right">{formatCurrency(t.annualRent)}</td>
                <td className="px-5 py-2 text-right font-medium">{formatPercent(t.share)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="px-5 py-4 text-[13px] text-muted-foreground">No current leases.</p>
      )}
    </Section>
  );
}
