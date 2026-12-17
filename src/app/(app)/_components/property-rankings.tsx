"use client";

import { useRouter } from "next/navigation";
import { AssetClassBadge } from "@/components/data/badges";
import { type Column, DataTable } from "@/components/data/data-table";
import { formatCurrency, formatPercent, formatSignedPercent } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AssetClass } from "@/types/domain";

export interface RankingRow {
  id: string;
  /** Position by NOI in the selected window (1 = highest); null without actuals. */
  rank: number | null;
  name: string;
  city: string;
  assetClass: AssetClass;
  portfolioName: string | null;
  value: number | null;
  revenue: number;
  opex: number;
  noi: number;
  budgetNoi: number | null;
  noiVariancePct: number | null;
  yieldOnValue: number | null;
  physicalOccupancy: number | null;
  occupancyBasis: "units" | "sf";
  economicOccupancy: number | null;
  months: number;
}

/** Properties ranked by NOI for the selected window; rows open the property profile. */
export function PropertyRankings({ rows, showFinancials, periodLabel }: { rows: RankingRow[]; showFinancials: boolean; periodLabel: string }) {
  const router = useRouter();
  const columns: Column<RankingRow>[] = [
    {
      key: "rank", header: "NOI rank", align: "right", className: "w-12 text-muted-foreground", headerClassName: "w-12",
      sortValue: (r) => (r.rank === null ? null : -r.rank),
      cell: (r) => r.rank ?? "—",
    },
    {
      key: "name", header: "Property", sortValue: (r) => r.name,
      cell: (r) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{r.name}</p>
          <p className="flex items-center gap-1.5 truncate text-[12px] text-muted-foreground">
            <AssetClassBadge assetClass={r.assetClass} compact className="px-1" />
            {r.city}
            {r.portfolioName ? ` · ${r.portfolioName}` : " · No portfolio"}
          </p>
        </div>
      ),
    },
    ...(showFinancials
      ? ([
          { key: "noi", header: "NOI", align: "right", sortValue: (r) => r.noi, cell: (r) => (r.months ? formatCurrency(r.noi, { compact: true }) : <span className="text-muted-foreground">No actuals</span>) },
          {
            key: "var", header: "vs budget", align: "right", hideBelow: "md", sortValue: (r) => r.noiVariancePct,
            cell: (r) => r.noiVariancePct === null
              ? <span className="text-muted-foreground">No budget</span>
              : <span className={cn("font-medium", r.noiVariancePct >= 0 ? "text-success" : "text-danger")}>{formatSignedPercent(r.noiVariancePct)}</span>,
          },
          { key: "yield", header: "T12 yield", align: "right", hideBelow: "lg", sortValue: (r) => r.yieldOnValue, cell: (r) => formatPercent(r.yieldOnValue, 2) },
          { key: "econ", header: "Econ. occ.", align: "right", hideBelow: "xl", sortValue: (r) => r.economicOccupancy, cell: (r) => formatPercent(r.economicOccupancy) },
        ] satisfies Column<RankingRow>[])
      : []),
    {
      key: "occ", header: "Phys. occ.", align: "right", sortValue: (r) => r.physicalOccupancy,
      cell: (r) => (
        <span title={r.occupancyBasis === "units" ? "Occupied units / units" : "Occupied SF / rentable SF"}>
          {formatPercent(r.physicalOccupancy)}
          <span className="ml-1 text-[11px] text-muted-foreground">{r.occupancyBasis === "units" ? "units" : "SF"}</span>
        </span>
      ),
    },
    { key: "value", header: "Value", align: "right", hideBelow: "lg", sortValue: (r) => r.value, cell: (r) => formatCurrency(r.value, { compact: true }) },
  ];
  return (
    <DataTable
      columns={columns}
      rows={rows}
      getRowId={(r) => r.id}
      initialSort={showFinancials ? { key: "noi", direction: "desc" } : { key: "name", direction: "asc" }}
      onRowClick={(r) => router.push(`/asset-management/${r.id}`)}
      caption={`Property rankings, ${periodLabel}`}
      emptyTitle="No properties match the filters"
      pageSize={15}
    />
  );
}
