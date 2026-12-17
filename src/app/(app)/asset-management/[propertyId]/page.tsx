import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AssetClassBadge, DomainStatus } from "@/components/data/badges";
import { PageSkeleton } from "@/components/feedback/states";
import { requireOrgSession } from "@/lib/auth/session";
import { getPropertyHeader } from "@/lib/data/assets";
import { formatCurrency, formatNumber, formatPercent, formatSF } from "@/lib/format";
import { cn } from "@/lib/utils";
import { BudgetTab } from "./_tabs/budget-tab";
import { CapexTab } from "./_tabs/capex-tab";
import { FinancialsTab } from "./_tabs/financials-tab";
import { HistoryTab } from "./_tabs/history-tab";
import { MetricsTab } from "./_tabs/metrics-tab";
import { OverviewTab } from "./_tabs/overview-tab";

export const metadata: Metadata = { title: "Property" };

const TABS = [
  { id: "overview", label: "Overview", permission: null },
  { id: "financials", label: "Financial performance", permission: "financials.read" },
  { id: "budget", label: "Budget", permission: "budgets.read" },
  { id: "capex", label: "Capital projects", permission: "budgets.read" },
  { id: "metrics", label: "Asset metrics", permission: null },
  { id: "history", label: "History", permission: "audit.read" },
] as const;
type TabId = (typeof TABS)[number]["id"];

type Props = PageProps<"/asset-management/[propertyId]">;

export default function PropertyPage({ params, searchParams }: Props) {
  return (
    <div className="space-y-5">
      <Link href="/asset-management" className="inline-flex items-center gap-1 text-[12.5px] text-navy-600 hover:text-navy-900">
        <ArrowLeft className="size-3.5" aria-hidden /> All properties
      </Link>
      <Suspense fallback={<PageSkeleton />}>
        <PropertyProfile params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function PropertyProfile({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ propertyId }, sp, session] = await Promise.all([params, searchParams, requireOrgSession()]);
  const header = await getPropertyHeader(propertyId);
  const perms = session.active.permissions as readonly string[];
  const tabs = TABS.filter((t) => t.permission === null || perms.includes(t.permission));
  const requested = (Array.isArray(sp.tab) ? sp.tab[0] : sp.tab) as TabId | undefined;
  const tab: TabId = tabs.some((t) => t.id === requested) ? requested! : "overview";
  const p = header.property;

  return (
    <>
      <header className="surface px-5 py-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <AssetClassBadge assetClass={p.assetClass} />
              <DomainStatus value={p.status} />
              <span className="text-[12px] text-muted-foreground">{p.code}</span>
            </div>
            <h2 className="text-[22px] leading-tight font-semibold tracking-tight text-navy-900">{p.name}</h2>
            <p className="text-[13px] text-muted-foreground">
              {p.addressLine1}, {p.city}, {p.stateRegion} {p.postalCode}
              {p.portfolioName ? <> · <Link className="underline-offset-2 hover:underline" href={`/portfolio-management?portfolio=${p.portfolioId}`}>{p.portfolioName}</Link></> : " · Not in a portfolio"}
            </p>
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-right sm:grid-cols-4">
            <HeaderStat
              label={p.assetClass === "multifamily" ? "Units" : "Rentable SF"}
              value={p.assetClass === "multifamily" ? formatNumber(header.occupancy.units || p.unitCount) : formatSF(header.occupancy.rentableSf || p.rentableSf, { compact: true })}
            />
            <HeaderStat label="Physical occupancy" value={formatPercent(header.occupancy.physical)} hint={header.currentLeases === null ? "lease access required" : header.occupancy.basis === "units" ? "units, today" : "SF, today"} />
            <HeaderStat
              label="T12 NOI"
              value={header.t12 === null ? "—" : header.t12.months === 0 ? "No actuals" : formatCurrency(header.t12.noi, { compact: true })}
              hint={header.t12 && header.t12.months > 0 && header.t12.months < 12 ? `${header.t12.months} months recorded` : undefined}
            />
            <HeaderStat label="Value" value={formatCurrency(p.currentValuation, { compact: true })} />
          </dl>
        </div>
      </header>

      <nav aria-label="Property sections" className="glass flex gap-1 overflow-x-auto rounded-xl p-1">
        {tabs.map((t) => (
          <Link
            key={t.id}
            href={t.id === "overview" ? `/asset-management/${p.id}` : `/asset-management/${p.id}?tab=${t.id}`}
            aria-current={t.id === tab ? "page" : undefined}
            scroll={false}
            className={cn(
              "shrink-0 rounded-lg px-3 py-1.5 text-[13px] font-medium whitespace-nowrap transition-colors",
              t.id === tab ? "bg-white text-navy-900 shadow-sm" : "text-navy-600 hover:bg-white/60 hover:text-navy-900",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      <Suspense key={tab} fallback={<PageSkeleton />}>
        {tab === "overview" ? <OverviewTab header={header} /> : null}
        {tab === "financials" ? <FinancialsTab propertyId={p.id} params={sp} /> : null}
        {tab === "budget" ? <BudgetTab propertyId={p.id} params={sp} /> : null}
        {tab === "capex" ? <CapexTab propertyId={p.id} /> : null}
        {tab === "metrics" ? <MetricsTab propertyId={p.id} /> : null}
        {tab === "history" ? <HistoryTab propertyId={p.id} /> : null}
      </Suspense>
    </>
  );
}

function HeaderStat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div>
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className="tabular text-[16px] font-semibold text-navy-900">{value}</dd>
      {hint ? <dd className="text-[10.5px] text-muted-foreground">{hint}</dd> : null}
    </div>
  );
}
