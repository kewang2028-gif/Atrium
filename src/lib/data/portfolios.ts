import "server-only";
import { occupancyOn } from "@/lib/finance/metrics";
import { endOfMonth } from "@/lib/finance/periods";
import type { AssetClass } from "@/types/domain";
import { loadLeases, loadUnits } from "./core";
import { getDb } from "./db";
import { ASSET_CLASS_LABEL } from "./overview";
import { toRankingRows } from "./rankings";
import { getPerformance, summarizeGroups, type GroupSummary } from "./reporting";

export interface PortfolioCard {
  id: string;
  name: string;
  code: string;
  strategy: string;
  description: string | null;
  inceptionDate: string | null;
  targetIrrPct: number | null;
  status: "active" | "archived";
  propertyIds: string[];
  propertyCount: number;
  value: number;
  valuedCount: number;
}

/**
 * Portfolio Management data. Every figure is consolidated from property-level
 * rows; each property is counted once (a property belongs to at most one
 * portfolio and consolidation dedupes on property and month).
 */
export async function getPortfolioManagement(params: Record<string, string | string[] | undefined>) {
  const perf = await getPerformance(params);
  const { session } = await getDb();
  const has = (p: string) => session.active.permissions.includes(p as never);

  const cards: PortfolioCard[] = perf.portfolios.map((p) => {
    const members = perf.allProperties.filter((x) => x.portfolioId === p.id);
    const valued = members.filter((m) => m.currentValuation !== null);
    return {
      id: p.id, name: p.name, code: p.code, strategy: p.strategy, description: p.description, inceptionDate: p.inceptionDate,
      targetIrrPct: p.targetIrrPct, status: p.status, propertyIds: members.map((m) => m.id), propertyCount: members.length,
      value: valued.reduce((s, m) => s + (m.currentValuation ?? 0), 0), valuedCount: valued.length,
    };
  });

  const byClass: GroupSummary[] = summarizeGroups(perf, (p) => ({ key: p.assetClass, label: ASSET_CLASS_LABEL[p.assetClass] }))
    .sort((a, b) => ["multifamily", "retail", "office"].indexOf(a.key) - ["multifamily", "retail", "office"].indexOf(b.key));
  const byPortfolio: GroupSummary[] = summarizeGroups(perf, (p) => ({ key: p.portfolioId ?? "unassigned", label: p.portfolioName ?? "Not in a portfolio" }))
    .sort((a, b) => (a.key === "unassigned" ? 1 : b.key === "unassigned" ? -1 : a.label.localeCompare(b.label)));

  // Month-end physical occupancy over the window, from the full lease history.
  let occupancyTrend: Array<{ period: string; units: number | null; sf: number | null }> = [];
  if (has("leasing.read")) {
    const ids = new Set(perf.selected.map((s) => s.property.id));
    const classOf = new Map(perf.selected.map((s) => [s.property.id, s.property.assetClass as AssetClass]));
    const [units, leases] = await Promise.all([loadUnits(), loadLeases()]);
    const mine = units.filter((u) => ids.has(u.propertyId));
    const myLeases = leases.filter((l) => ids.has(l.propertyId));
    const residential = mine.filter((u) => classOf.get(u.propertyId) === "multifamily");
    const commercial = mine.filter((u) => classOf.get(u.propertyId) !== "multifamily");
    occupancyTrend = perf.filters.periods.map((p) => {
      const d = endOfMonth(p);
      return {
        period: p,
        units: residential.length ? occupancyOn(residential, myLeases, d).unitOccupancy : null,
        sf: commercial.length ? occupancyOn(commercial, myLeases, d).sfOccupancy : null,
      };
    });
  }

  return {
    perf,
    cards,
    byClass,
    byPortfolio,
    rankings: toRankingRows(perf.selected),
    occupancyTrend,
    canWrite: has("portfolio.write"),
  };
}
