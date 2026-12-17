"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { AssetClassBadge, DomainStatus } from "@/components/data/badges";
import { type Column, DataTable } from "@/components/data/data-table";
import { FilterToolbar, SearchField, SegmentedControl } from "@/components/data/filters";
import { formatCurrency, formatNumber, formatPercent, titleCase } from "@/lib/format";
import type { AssetClass } from "@/types/domain";

export interface DirectoryRowView {
  id: string;
  name: string;
  code: string;
  assetClass: AssetClass;
  city: string;
  stateRegion: string;
  market: string | null;
  portfolioId: string | null;
  portfolioName: string | null;
  status: string;
  businessPlan: string;
  size: number | null;
  sizeUnit: "units" | "SF";
  physicalOccupancy: number | null;
  value: number | null;
  t12Noi: number | null;
  yieldOnValue: number | null;
  managerName: string | null;
}

const selectClass =
  "h-8 rounded-lg border border-border/80 bg-white/70 px-2 pr-7 text-[12.5px] text-navy-900 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none";

export function AssetDirectory({
  rows, portfolios, canViewFinancials,
}: {
  rows: DirectoryRowView[];
  portfolios: Array<{ id: string; name: string }>;
  canViewFinancials: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [assetClass, setAssetClass] = useState<"all" | AssetClass>("all");
  const [portfolio, setPortfolio] = useState("");
  const [status, setStatus] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (assetClass === "all" || r.assetClass === assetClass) &&
        (!portfolio || (portfolio === "unassigned" ? !r.portfolioId : r.portfolioId === portfolio)) &&
        (!status || r.status === status) &&
        (!q || [r.name, r.code, r.city, r.stateRegion, r.market ?? "", r.portfolioName ?? "", r.managerName ?? ""].some((v) => v.toLowerCase().includes(q))),
    );
  }, [rows, query, assetClass, portfolio, status]);

  const count = (c: AssetClass) => rows.filter((r) => r.assetClass === c).length;
  const statuses = [...new Set(rows.map((r) => r.status))].sort();

  const columns: Column<DirectoryRowView>[] = [
    {
      key: "name", header: "Property", sortValue: (r) => r.name,
      cell: (r) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{r.name}</p>
          <p className="truncate text-[12px] text-muted-foreground">{r.code} · {r.city}, {r.stateRegion}</p>
        </div>
      ),
    },
    { key: "class", header: "Class", sortValue: (r) => r.assetClass, cell: (r) => <AssetClassBadge assetClass={r.assetClass} /> },
    { key: "portfolio", header: "Portfolio", hideBelow: "lg", sortValue: (r) => r.portfolioName ?? "~", cell: (r) => r.portfolioName ?? <span className="text-muted-foreground">None</span> },
    { key: "size", header: "Size", align: "right", hideBelow: "md", sortValue: (r) => r.size, cell: (r) => (r.size === null ? "—" : `${formatNumber(r.size, { compact: r.sizeUnit === "SF" })} ${r.sizeUnit}`) },
    { key: "occ", header: "Phys. occ.", align: "right", sortValue: (r) => r.physicalOccupancy, cell: (r) => formatPercent(r.physicalOccupancy) },
    ...(canViewFinancials
      ? ([
          { key: "noi", header: "T12 NOI", align: "right", sortValue: (r) => r.t12Noi, cell: (r) => (r.t12Noi === null ? <span className="text-muted-foreground">No actuals</span> : formatCurrency(r.t12Noi, { compact: true })) },
          { key: "yield", header: "Yield", align: "right", hideBelow: "xl", sortValue: (r) => r.yieldOnValue, cell: (r) => formatPercent(r.yieldOnValue, 2) },
        ] satisfies Column<DirectoryRowView>[])
      : []),
    { key: "value", header: "Value", align: "right", hideBelow: "lg", sortValue: (r) => r.value, cell: (r) => formatCurrency(r.value, { compact: true }) },
    { key: "status", header: "Status", hideBelow: "md", sortValue: (r) => r.status, cell: (r) => <DomainStatus value={r.status} /> },
  ];

  return (
    <div className="space-y-3">
      <FilterToolbar>
        <SearchField value={query} onChange={setQuery} placeholder="Search name, code, city, manager" label="Search properties" className="w-full sm:w-72" />
        <SegmentedControl
          label="Asset class"
          value={assetClass}
          onChange={setAssetClass}
          options={[
            { value: "all", label: "All", count: rows.length },
            { value: "multifamily", label: "Multifamily", count: count("multifamily") },
            { value: "retail", label: "Retail", count: count("retail") },
            { value: "office", label: "Office", count: count("office") },
          ]}
        />
        <label className="sr-only" htmlFor="dir-portfolio">Portfolio</label>
        <select id="dir-portfolio" className={selectClass} value={portfolio} onChange={(e) => setPortfolio(e.target.value)}>
          <option value="">All portfolios</option>
          {portfolios.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          {rows.some((r) => !r.portfolioId) ? <option value="unassigned">Not in a portfolio</option> : null}
        </select>
        <label className="sr-only" htmlFor="dir-status">Status</label>
        <select id="dir-status" className={selectClass} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Any status</option>
          {statuses.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
        </select>
        <span className="ml-auto px-1 text-[12px] text-muted-foreground tabular">{filtered.length} of {rows.length}</span>
      </FilterToolbar>
      <div className="surface overflow-hidden">
        <DataTable
          columns={columns}
          rows={filtered}
          getRowId={(r) => r.id}
          initialSort={{ key: "name", direction: "asc" }}
          onRowClick={(r) => router.push(`/asset-management/${r.id}`)}
          caption="Property directory"
          emptyTitle={rows.length ? "No properties match" : "No properties yet"}
          emptyDescription={rows.length ? "Change the search or filters." : "Add a property to get started."}
        />
      </div>
    </div>
  );
}
