"use client";

import { Loader2, RotateCcw } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { cn } from "@/lib/utils";
import type { AssetClass } from "@/types/domain";
import { FilterToolbar, SegmentedControl } from "./filters";

export interface FilterState {
  portfolioId: string | null;
  propertyId: string | null;
  assetClass: AssetClass | null;
  preset: "t12" | "ytd" | "month" | "custom";
  asOf: string;
  from: string;
  to: string;
}

const selectClass =
  "h-8 max-w-[220px] min-w-0 rounded-lg border border-border/80 bg-white/70 px-2 pr-7 text-[12.5px] text-navy-900 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none";
const monthClass =
  "h-8 rounded-lg border border-border/80 bg-white/70 px-2 text-[12.5px] text-navy-900 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none";

/**
 * Portfolio, property, asset class and reporting-period filters, kept in the
 * URL so views are shareable and the server computes figures for exactly the
 * selection shown.
 */
export function ReportFilterBar({
  state, portfolios, properties, latestClosed, showProperty = true, extra,
}: {
  state: FilterState;
  portfolios: Array<{ id: string; name: string }>;
  properties: Array<{ id: string; name: string; portfolioId: string | null; assetClass: AssetClass }>;
  latestClosed: string | null;
  showProperty?: boolean;
  extra?: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();

  function update(changes: Record<string, string | null>) {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    start(() => router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false }));
  }

  const visibleProperties = properties.filter(
    (p) =>
      (!state.portfolioId || (state.portfolioId === "unassigned" ? p.portfolioId === null : p.portfolioId === state.portfolioId)) &&
      (!state.assetClass || p.assetClass === state.assetClass),
  );
  const maxMonth = latestClosed?.slice(0, 7);
  const hasUnassigned = properties.some((p) => p.portfolioId === null);
  const isFiltered = Boolean(state.portfolioId || state.propertyId || state.assetClass || params.get("period") || params.get("asOf"));

  return (
    <FilterToolbar className={cn(pending && "opacity-80")}>
      <label className="sr-only" htmlFor="flt-portfolio">Portfolio</label>
      <select
        id="flt-portfolio" className={selectClass} value={state.portfolioId ?? ""}
        onChange={(e) => update({ portfolio: e.target.value || null, property: null })}
      >
        <option value="">All portfolios</option>
        {portfolios.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        {hasUnassigned ? <option value="unassigned">Not in a portfolio</option> : null}
      </select>

      {showProperty ? (
        <>
          <label className="sr-only" htmlFor="flt-property">Property</label>
          <select
            id="flt-property" className={selectClass} value={state.propertyId ?? ""}
            onChange={(e) => update({ property: e.target.value || null })}
          >
            <option value="">All properties ({visibleProperties.length})</option>
            {visibleProperties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </>
      ) : null}

      <SegmentedControl
        label="Asset class"
        value={state.assetClass ?? "all"}
        onChange={(v) => update({ class: v === "all" ? null : v, property: null })}
        options={[
          { value: "all", label: "All" },
          { value: "multifamily", label: "Multifamily" },
          { value: "retail", label: "Retail" },
          { value: "office", label: "Office" },
        ]}
      />

      <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
        <label className="sr-only" htmlFor="flt-period">Reporting period</label>
        <select
          id="flt-period" className={selectClass} value={state.preset}
          onChange={(e) => update({ period: e.target.value === "t12" ? null : e.target.value })}
        >
          <option value="t12">Trailing 12 months</option>
          <option value="ytd">Fiscal year to date</option>
          <option value="month">Single month</option>
          <option value="custom">Custom range</option>
        </select>
        {state.preset === "custom" ? (
          <>
            <label className="sr-only" htmlFor="flt-from">From month</label>
            <input id="flt-from" type="month" className={monthClass} value={state.from.slice(0, 7)} max={maxMonth}
              onChange={(e) => e.target.value && update({ from: e.target.value })} />
            <span className="text-[12px] text-navy-500">to</span>
            <label className="sr-only" htmlFor="flt-to">To month</label>
            <input id="flt-to" type="month" className={monthClass} value={state.to.slice(0, 7)} max={maxMonth}
              onChange={(e) => e.target.value && update({ to: e.target.value })} />
          </>
        ) : (
          <>
            <label className="text-[12px] text-navy-600" htmlFor="flt-asof">As of</label>
            <input id="flt-asof" type="month" className={monthClass} value={state.asOf.slice(0, 7)} max={maxMonth}
              onChange={(e) => e.target.value && update({ asOf: e.target.value })} />
          </>
        )}
        {extra}
        {isFiltered ? (
          <button
            type="button"
            onClick={() => start(() => router.replace(pathname, { scroll: false }))}
            className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[12px] text-navy-600 hover:bg-white/70 hover:text-navy-900"
          >
            <RotateCcw className="size-3.5" aria-hidden /> Reset
          </button>
        ) : null}
        {pending ? <Loader2 className="size-4 animate-spin text-navy-500" aria-label="Updating" /> : null}
      </div>
    </FilterToolbar>
  );
}
