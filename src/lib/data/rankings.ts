import type { RankingRow } from "@/app/(app)/_components/property-rankings";
import type { PropertyPerformance } from "./reporting";

/** Ranking rows (plain data for the client table), ranked by NOI in the window. */
export function toRankingRows(items: PropertyPerformance[]): RankingRow[] {
  const ranked = items.filter((i) => i.actual.months > 0).sort((a, b) => b.actual.noi - a.actual.noi);
  const rank = new Map(ranked.map((i, idx) => [i.property.id, idx + 1]));
  return items.map((i) => ({
    id: i.property.id,
    rank: rank.get(i.property.id) ?? null,
    name: i.property.name,
    city: `${i.property.city}, ${i.property.stateRegion}`,
    assetClass: i.property.assetClass,
    portfolioName: i.property.portfolioName,
    value: i.property.currentValuation,
    revenue: i.actual.totalRevenue,
    opex: i.actual.operatingExpenses,
    noi: i.actual.noi,
    budgetNoi: i.budget?.budget.noi ?? null,
    noiVariancePct: i.budget && i.budget.budget.noi !== 0 ? (i.budget.actual.noi - i.budget.budget.noi) / Math.abs(i.budget.budget.noi) : null,
    yieldOnValue: i.yieldOnValue,
    physicalOccupancy: i.occupancy.physical,
    occupancyBasis: i.occupancy.basis,
    economicOccupancy: i.economicOccupancy,
    months: i.actual.months,
  }));
}
