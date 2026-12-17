import "server-only";
import { fromCents, toCents } from "@/lib/finance/money";
import { addMonthsToDate, daysBetween } from "@/lib/finance/periods";
import { contractRentOn } from "@/lib/finance/leases";
import type { AssetClass } from "@/types/domain";
import type { PermissionCode } from "@/lib/auth/permissions";
import { loadLeases, loadOpenWorkOrders } from "./core";
import { getDb } from "./db";
import { getPerformance, summarizeGroups, type GroupSummary, type PerformanceData } from "./reporting";

export const ASSET_CLASS_LABEL: Record<AssetClass, string> = { multifamily: "Multifamily", retail: "Retail", office: "Office" };

export interface ExpirationRow {
  leaseId: string;
  propertyId: string;
  propertyName: string;
  assetClass: AssetClass;
  tenantName: string;
  endDate: string;
  daysOut: number;
  annualRent: number;
  rentableSf: number;
}

export interface OverviewData {
  perf: PerformanceData;
  byAssetClass: GroupSummary[];
  value: { total: number; valued: number; missing: number };
  portfolioCount: number;
  unassignedCount: number;
  occupancy: {
    units: { value: number | null; occupied: number; total: number };
    sf: { value: number | null; occupied: number; total: number };
  };
  expirations: { commercial: ExpirationRow[]; commercialRent: number; commercialSf: number; residential90: number } | null;
  maintenance: {
    open: number;
    byPriority: Record<"emergency" | "high" | "medium" | "low", number>;
    oldest: Array<{ id: string; propertyId: string; propertyName: string; requestNumber: string; title: string; priority: string; status: string; ageDays: number }>;
  } | null;
}

export async function getOverview(params: Record<string, string | string[] | undefined>): Promise<OverviewData> {
  const perf = await getPerformance(params);
  const { session } = await getDb();
  const has = (p: PermissionCode) => session.active.permissions.includes(p);

  const selectedIds = new Set(perf.selected.map((s) => s.property.id));
  const propertyById = new Map(perf.allProperties.map((p) => [p.id, p]));
  const byAssetClass = summarizeGroups(perf, (p) => ({ key: p.assetClass, label: ASSET_CLASS_LABEL[p.assetClass] }))
    .sort((a, b) => ["multifamily", "retail", "office"].indexOf(a.key) - ["multifamily", "retail", "office"].indexOf(b.key));

  const valued = perf.selected.filter((s) => s.property.currentValuation !== null);
  const portfolioIds = new Set(perf.selected.map((s) => s.property.portfolioId).filter(Boolean));
  const units = perf.selected.filter((s) => s.occupancy.basis === "units");
  const sf = perf.selected.filter((s) => s.occupancy.basis === "sf");
  const occ = (list: typeof units) => {
    const occupied = list.reduce((s, i) => s + i.occupancy.occupied, 0);
    const total = list.reduce((s, i) => s + i.occupancy.total, 0);
    return { value: total && perf.canViewLeases ? occupied / total : null, occupied, total };
  };

  let expirations: OverviewData["expirations"] = null;
  if (has("leasing.read")) {
    const leases = (await loadLeases(undefined, true)).filter((l) => selectedIds.has(l.propertyId));
    const horizon = addMonthsToDate(perf.today, 12);
    const commercial = leases
      .filter((l) => l.tenantType === "commercial" && l.status === "active" && l.endDate && l.endDate >= perf.today && l.endDate <= horizon)
      .map((l) => {
        const p = propertyById.get(l.propertyId)!;
        return {
          leaseId: l.id, propertyId: l.propertyId, propertyName: p.name, assetClass: p.assetClass, tenantName: l.tenantName,
          endDate: l.endDate!, daysOut: daysBetween(perf.today, l.endDate!),
          annualRent: fromCents(toCents(contractRentOn(l, perf.today)) * 12), rentableSf: l.rentableSf,
        };
      })
      .sort((a, b) => (a.endDate < b.endDate ? -1 : 1));
    const in90 = addMonthsToDate(perf.today, 3);
    expirations = {
      commercial,
      commercialRent: fromCents(commercial.reduce((s, e) => s + toCents(e.annualRent), 0)),
      commercialSf: commercial.reduce((s, e) => s + e.rentableSf, 0),
      residential90: leases.filter((l) => l.tenantType === "resident" && l.status === "active" && l.endDate && l.endDate >= perf.today && l.endDate <= in90).length,
    };
  }

  let maintenance: OverviewData["maintenance"] = null;
  if (has("operations.read")) {
    const open = (await loadOpenWorkOrders()).filter((w) => selectedIds.has(w.propertyId));
    const rank = { emergency: 0, high: 1, medium: 2, low: 3 } as const;
    maintenance = {
      open: open.length,
      byPriority: {
        emergency: open.filter((w) => w.priority === "emergency").length,
        high: open.filter((w) => w.priority === "high").length,
        medium: open.filter((w) => w.priority === "medium").length,
        low: open.filter((w) => w.priority === "low").length,
      },
      oldest: open
        .filter((w) => w.priority === "emergency" || w.priority === "high")
        .sort((a, b) => rank[a.priority] - rank[b.priority] || (a.reportedAt < b.reportedAt ? -1 : 1))
        .slice(0, 6)
        .map((w) => ({
          id: w.id, propertyId: w.propertyId, propertyName: propertyById.get(w.propertyId)?.name ?? "", requestNumber: w.requestNumber,
          title: w.title, priority: w.priority, status: w.status, ageDays: Math.max(0, daysBetween(w.reportedAt.slice(0, 10), perf.today)),
        })),
    };
  }

  return {
    perf,
    byAssetClass,
    value: {
      total: fromCents(valued.reduce((s, v) => s + toCents(v.property.currentValuation), 0)),
      valued: valued.length,
      missing: perf.selected.length - valued.length,
    },
    portfolioCount: portfolioIds.size,
    unassignedCount: perf.selected.filter((s) => !s.property.portfolioId).length,
    occupancy: { units: occ(units), sf: occ(sf) },
    expirations,
    maintenance,
  };
}
