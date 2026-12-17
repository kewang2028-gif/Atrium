/**
 * Operating metrics computed from unit, lease, receivable and sales records.
 *
 * Every function returns null (or a `coverage` note) when the inputs needed to
 * compute it are missing, so the UI can say "not available" instead of
 * showing a misleading zero. Nothing here estimates or fills in data.
 */
import { fromCents, ratio, toCents } from "./money.ts";
import { addDays, addMonths, endOfMonth, type ISODate, type Period } from "./periods.ts";
import { contractRentOn, isCurrentLease, leaseCoversDate, type LeaseStatus } from "./leases.ts";

export type AssetClass = "multifamily" | "retail" | "office";

export interface UnitRecord {
  id: string;
  propertyId: string;
  rentableSf: number;
  marketRent: number | null;
  status: string;
}

export interface LeaseRecord {
  id: string;
  propertyId: string;
  tenantId: string;
  unitIds: string[];
  status: LeaseStatus;
  startDate: ISODate;
  endDate: ISODate | null;
  moveOutDate: ISODate | null;
  baseRentMonthly: number;
  escalationPct: number | null;
  isRenewal: boolean;
  tiAllowance: number | null;
  leasingCommission: number | null;
}

export interface OccupancySnapshot {
  totalUnits: number;
  occupiedUnits: number;
  rentableSf: number;
  occupiedSf: number;
  /** Occupied units / units (multifamily basis). */
  unitOccupancy: number | null;
  /** Occupied SF / rentable SF (commercial basis). */
  sfOccupancy: number | null;
  /** Monthly contract rent of current leases on the date. */
  contractRentMonthly: number;
}

/**
 * Physical occupancy on a date, derived from lease records: a unit is
 * occupied when a lease covers that date. Unit status flags (notice, down,
 * model) are operational and do not change this count.
 */
export function occupancyOn(units: UnitRecord[], leases: LeaseRecord[], date: ISODate): OccupancySnapshot {
  const occupied = new Set<string>();
  let rentCents = 0;
  for (const l of leases) {
    if (!leaseCoversDate(l, date)) continue;
    let counted = false;
    for (const u of l.unitIds) {
      if (!occupied.has(u)) { occupied.add(u); counted = true; }
    }
    if (counted) rentCents += toCents(contractRentOn(l, date));
  }
  let sf = 0, occSf = 0, n = 0, occN = 0;
  for (const u of units) {
    n++;
    sf += u.rentableSf;
    if (occupied.has(u.id)) { occN++; occSf += u.rentableSf; }
  }
  return {
    totalUnits: n, occupiedUnits: occN, rentableSf: sf, occupiedSf: occSf,
    unitOccupancy: n === 0 ? null : occN / n,
    sfOccupancy: sf === 0 ? null : occSf / sf,
    contractRentMonthly: fromCents(rentCents),
  };
}

/** Occupancy on the basis appropriate to the asset class. */
export function physicalOccupancy(s: OccupancySnapshot, assetClass: AssetClass): number | null {
  return assetClass === "multifamily" ? s.unitOccupancy : s.sfOccupancy;
}

/** Month-end physical occupancy for each period. */
export function occupancyTrend(units: UnitRecord[], leases: LeaseRecord[], periods: Period[], assetClass: AssetClass) {
  return periods.map((p) => {
    const s = occupancyOn(units, leases, endOfMonth(p));
    return { period: p, occupancy: physicalOccupancy(s, assetClass), occupiedUnits: s.occupiedUnits, occupiedSf: s.occupiedSf };
  });
}

export interface RentMetrics {
  /** Average monthly contract rent per occupied unit. */
  avgRentPerUnit: number | null;
  /** Annualized contract rent per occupied square foot. */
  rentPerSf: number | null;
  /** Average market rent per unit (all units with a market rent). */
  avgMarketRentPerUnit: number | null;
}

export function rentMetrics(s: OccupancySnapshot, units: UnitRecord[]): RentMetrics {
  const withMarket = units.filter((u) => u.marketRent !== null);
  return {
    avgRentPerUnit: s.occupiedUnits === 0 ? null : s.contractRentMonthly / s.occupiedUnits,
    rentPerSf: s.occupiedSf === 0 ? null : (s.contractRentMonthly * 12) / s.occupiedSf,
    avgMarketRentPerUnit: withMarket.length === 0 ? null
      : fromCents(withMarket.reduce((acc, u) => acc + toCents(u.marketRent), 0)) / withMarket.length,
  };
}

export interface ReceivableRecord {
  leaseId: string;
  period: Period;
  billedAmount: number;
  collectedAmount: number;
}

export interface CollectionsSummary {
  periods: Period[];
  billed: number;
  collected: number;
  /** billed - collected, floored at 0 per lease-month (overpayments are not netted). */
  outstanding: number;
  collectionRate: number | null;
  delinquencyRate: number | null;
  delinquentLeases: number;
}

/** Contractual billed vs collected rent. Null when no receivables are recorded. */
export function collections(records: ReceivableRecord[], periods?: Period[]): CollectionsSummary | null {
  const set = periods ? new Set(periods) : null;
  const rows = records.filter((r) => !set || set.has(r.period));
  if (rows.length === 0) return null;
  let billed = 0, collected = 0, outstanding = 0;
  const delinquent = new Set<string>();
  for (const r of rows) {
    const b = toCents(r.billedAmount);
    const c = toCents(r.collectedAmount);
    billed += b;
    collected += c;
    if (b > c) { outstanding += b - c; delinquent.add(r.leaseId); }
  }
  return {
    periods: [...new Set(rows.map((r) => r.period))].sort(),
    billed: fromCents(billed), collected: fromCents(collected), outstanding: fromCents(outstanding),
    collectionRate: billed === 0 ? null : collected / billed,
    delinquencyRate: billed === 0 ? null : outstanding / billed,
    delinquentLeases: delinquent.size,
  };
}

export interface LeasingActivity {
  /** Leases that ended with the tenant moving out, in the window. */
  moveOuts: number;
  /** Renewal leases that started in the window. */
  renewals: number;
  /** renewals / (renewals + move-outs) */
  renewalRate: number | null;
  /** move-outs / units */
  turnoverRate: number | null;
}

/** Renewals and turnover over [from, to] (ISO dates, inclusive). */
export function leasingActivity(leases: LeaseRecord[], unitCount: number, from: ISODate, to: ISODate): LeasingActivity {
  let moveOuts = 0, renewals = 0;
  for (const l of leases) {
    if (l.isRenewal && l.startDate >= from && l.startDate <= to && l.status !== "draft") renewals++;
    if (l.moveOutDate && l.moveOutDate >= from && l.moveOutDate <= to) moveOuts++;
  }
  return {
    moveOuts, renewals,
    renewalRate: renewals + moveOuts === 0 ? null : renewals / (renewals + moveOuts),
    turnoverRate: unitCount === 0 ? null : moveOuts / unitCount,
  };
}

export interface TenantShare {
  tenantId: string;
  annualRent: number;
  rentableSf: number;
  share: number;
}

/** Tenants ranked by share of annualized contract rent on asOf. */
export function tenantConcentration(leases: LeaseRecord[], units: UnitRecord[], asOf: ISODate): TenantShare[] {
  const sfByUnit = new Map(units.map((u) => [u.id, u.rentableSf]));
  const by = new Map<string, { rent: number; sf: number }>();
  let total = 0;
  for (const l of leases) {
    if (!isCurrentLease(l, asOf)) continue;
    const rent = toCents(contractRentOn(l, asOf)) * 12;
    const sf = l.unitIds.reduce((s, u) => s + (sfByUnit.get(u) ?? 0), 0);
    const cur = by.get(l.tenantId) ?? { rent: 0, sf: 0 };
    cur.rent += rent;
    cur.sf += sf;
    by.set(l.tenantId, cur);
    total += rent;
  }
  return [...by.entries()]
    .map(([tenantId, v]) => ({ tenantId, annualRent: fromCents(v.rent), rentableSf: v.sf, share: total === 0 ? 0 : v.rent / total }))
    .sort((a, b) => b.annualRent - a.annualRent);
}

export interface SalesRecord {
  leaseId: string;
  period: Period;
  grossSales: number;
}

export interface SalesPsfResult {
  /** Trailing-twelve-month sales per SF across reporting tenants. */
  salesPsf: number | null;
  reportingLeases: number;
  reportingSf: number;
  currentLeases: number;
}

/**
 * Sales per square foot. Only tenants that reported all twelve months of the
 * window count; nothing is annualized or estimated for partial reporters.
 */
export function salesPerSf(sales: SalesRecord[], leases: LeaseRecord[], units: UnitRecord[], endPeriod: Period): SalesPsfResult {
  const window = new Set(Array.from({ length: 12 }, (_, i) => addMonths(endPeriod, -i)));
  const asOf = endOfMonth(endPeriod);
  const sfByUnit = new Map(units.map((u) => [u.id, u.rentableSf]));
  const byLease = new Map<string, { months: Set<string>; cents: number }>();
  for (const s of sales) {
    if (!window.has(s.period)) continue;
    const cur = byLease.get(s.leaseId) ?? { months: new Set(), cents: 0 };
    cur.months.add(s.period);
    cur.cents += toCents(s.grossSales);
    byLease.set(s.leaseId, cur);
  }
  let salesCents = 0, sf = 0, reporting = 0, current = 0;
  for (const l of leases) {
    if (!isCurrentLease(l, asOf)) continue;
    current++;
    const rec = byLease.get(l.id);
    if (!rec || rec.months.size < 12) continue;
    reporting++;
    salesCents += rec.cents;
    sf += l.unitIds.reduce((acc, u) => acc + (sfByUnit.get(u) ?? 0), 0);
  }
  return { salesPsf: sf === 0 ? null : fromCents(salesCents) / sf, reportingLeases: reporting, reportingSf: sf, currentLeases: current };
}

export interface LeasingCosts {
  leases: number;
  withTi: number;
  withLc: number;
  tiTotal: number;
  lcTotal: number;
  tiPerSf: number | null;
  lcPerSf: number | null;
}

/** TI allowances and leasing commissions on leases that started in [from, to]. */
export function leasingCosts(leases: LeaseRecord[], units: UnitRecord[], from: ISODate, to: ISODate): LeasingCosts {
  const sfByUnit = new Map(units.map((u) => [u.id, u.rentableSf]));
  let n = 0, withTi = 0, withLc = 0, ti = 0, lc = 0, tiSf = 0, lcSf = 0;
  for (const l of leases) {
    if (l.startDate < from || l.startDate > to || l.status === "draft") continue;
    n++;
    const sf = l.unitIds.reduce((acc, u) => acc + (sfByUnit.get(u) ?? 0), 0);
    if (l.tiAllowance !== null) { withTi++; ti += toCents(l.tiAllowance); tiSf += sf; }
    if (l.leasingCommission !== null) { withLc++; lc += toCents(l.leasingCommission); lcSf += sf; }
  }
  return {
    leases: n, withTi, withLc, tiTotal: fromCents(ti), lcTotal: fromCents(lc),
    tiPerSf: tiSf === 0 ? null : fromCents(ti) / tiSf,
    lcPerSf: lcSf === 0 ? null : fromCents(lc) / lcSf,
  };
}

export interface VacancyExposure {
  vacantSf: number;
  expiring12Sf: number;
  expiring24Sf: number;
  rentableSf: number;
  /** (vacant + expiring within 12 months) / rentable */
  exposure12: number | null;
  exposure24: number | null;
}

/** Space that is vacant now or rolls within 12 / 24 months (office). */
export function vacancyExposure(units: UnitRecord[], leases: LeaseRecord[], asOf: ISODate): VacancyExposure {
  const snap = occupancyOn(units, leases, asOf);
  const sfByUnit = new Map(units.map((u) => [u.id, u.rentableSf]));
  const in12 = addMonths(`${asOf.slice(0, 7)}-01`, 12);
  const in24 = addMonths(`${asOf.slice(0, 7)}-01`, 24);
  let e12 = 0, e24 = 0;
  for (const l of leases) {
    if (!isCurrentLease(l, asOf)) continue;
    const sf = l.unitIds.reduce((acc, u) => acc + (sfByUnit.get(u) ?? 0), 0);
    const end = l.status === "month_to_month" ? asOf : l.endDate;
    if (!end) continue;
    if (end < in12) e12 += sf;
    if (end < in24) e24 += sf;
  }
  const vacant = snap.rentableSf - snap.occupiedSf;
  return {
    vacantSf: vacant, expiring12Sf: e12, expiring24Sf: e24, rentableSf: snap.rentableSf,
    exposure12: ratio(vacant + e12, snap.rentableSf), exposure24: ratio(vacant + e24, snap.rentableSf),
  };
}

/**
 * Unit availability: vacant (not down or model) units are available now;
 * units on notice become available when their lease ends.
 */
export function unitAvailability(unit: UnitRecord, currentLease: LeaseRecord | null, asOf: ISODate): { available: boolean; availableOn: ISODate | null; reason: string } {
  if (unit.status === "down") return { available: false, availableOn: null, reason: "Down for repairs" };
  if (unit.status === "model") return { available: false, availableOn: null, reason: "Model unit" };
  if (!currentLease) return { available: true, availableOn: asOf, reason: "Vacant" };
  if (currentLease.status === "month_to_month") return { available: false, availableOn: null, reason: "Month-to-month" };
  // A lease runs through its end date, so the space is free the following day.
  const freeFrom = currentLease.endDate ? addDays(currentLease.endDate, 1) : null;
  if (unit.status === "notice" && freeFrom) return { available: false, availableOn: freeFrom, reason: "On notice" };
  return { available: false, availableOn: freeFrom, reason: "Leased" };
}
