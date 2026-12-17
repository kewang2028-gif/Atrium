/**
 * Lease calculations: contract rent with escalations, lease coverage on a
 * date, expirations, weighted average lease term and rollover.
 *
 * Contractual rent is what the lease says is owed (starting base rent stepped
 * up by the annual escalation on each lease anniversary). Collected rent is
 * what was actually received (rent_receivables.collected_amount). The two are
 * never mixed: delinquency is their difference.
 */
import { fromCents, toCents } from "./money.ts";
import { daysBetween, monthsBetween, type ISODate } from "./periods.ts";

export type LeaseStatus = "draft" | "pending" | "active" | "month_to_month" | "expired" | "terminated";

export interface LeaseTerms {
  startDate: ISODate;
  endDate: ISODate | null;
  moveOutDate?: ISODate | null;
  status: LeaseStatus;
  baseRentMonthly: number;
  escalationPct: number | null;
}

/** Full lease years completed on `date` (anniversaries passed). */
export function anniversariesElapsed(startDate: ISODate, date: ISODate): number {
  if (date < startDate) return 0;
  let months = monthsBetween(startDate, date);
  if (Number(date.slice(8, 10)) < Number(startDate.slice(8, 10))) months -= 1;
  return Math.max(0, Math.floor(months / 12));
}

/**
 * Monthly contract rent in force on `date`: starting base rent compounded by
 * the annual escalation for each completed lease year, rounded to cents.
 */
export function contractRentOn(lease: Pick<LeaseTerms, "startDate" | "baseRentMonthly" | "escalationPct">, date: ISODate): number {
  if (!lease.escalationPct) return fromCents(toCents(lease.baseRentMonthly));
  const years = anniversariesElapsed(lease.startDate, date);
  return fromCents(Math.round(toCents(lease.baseRentMonthly) * Math.pow(1 + lease.escalationPct / 100, years)));
}

/**
 * Whether the lease occupies its space on `date`. Draft and pending leases
 * have not commenced. Month-to-month leases run until terminated. Ended
 * leases (expired, terminated) count for the dates they covered, which lets
 * occupancy history be rebuilt from lease records.
 */
export function leaseCoversDate(lease: Pick<LeaseTerms, "startDate" | "endDate" | "moveOutDate" | "status">, date: ISODate): boolean {
  if (lease.status === "draft" || lease.status === "pending") return false;
  if (lease.startDate > date) return false;
  if (lease.status === "month_to_month") return !lease.moveOutDate || lease.moveOutDate >= date;
  const last = lease.moveOutDate ?? lease.endDate;
  return last === null || last >= date;
}

/** Current = in an occupying status and covering the as-of date. */
export function isCurrentLease(lease: Pick<LeaseTerms, "startDate" | "endDate" | "moveOutDate" | "status">, asOf: ISODate): boolean {
  return (lease.status === "active" || lease.status === "month_to_month") && leaseCoversDate(lease, asOf);
}

/** Months of term left on `asOf`. Month-to-month and lapsed leases have 0. */
export function remainingTermMonths(lease: Pick<LeaseTerms, "endDate" | "status">, asOf: ISODate): number {
  if (lease.status === "month_to_month" || !lease.endDate || lease.endDate < asOf) return 0;
  return Math.max(0, daysBetween(asOf, lease.endDate) / (365.25 / 12));
}

export interface WeightedLease extends LeaseTerms {
  /** Weight basis: rentable square feet of the lease's suites. */
  rentableSf: number;
}

/**
 * Weighted average lease term remaining, in years. Weighted by annualized
 * contract rent (default) or by square feet. Null when no current leases.
 */
export function walt(leases: WeightedLease[], asOf: ISODate, weight: "rent" | "sf" = "rent"): number | null {
  let w = 0, acc = 0;
  for (const l of leases) {
    if (!isCurrentLease(l, asOf)) continue;
    const wt = weight === "rent" ? contractRentOn(l, asOf) * 12 : l.rentableSf;
    if (wt <= 0) continue;
    w += wt;
    acc += wt * (remainingTermMonths(l, asOf) / 12);
  }
  return w === 0 ? null : acc / w;
}

export interface RolloverBucket {
  label: string;
  /** Inclusive start, exclusive end (ISO dates). Null end = later. */
  from: ISODate;
  to: ISODate | null;
  leases: number;
  rentableSf: number;
  annualRent: number;
}

/**
 * Lease expirations of current leases by year from asOf, plus a bucket for
 * month-to-month leases (already past their term).
 */
export function rolloverSchedule(leases: WeightedLease[], asOf: ISODate, years = 5): RolloverBucket[] {
  const year = Number(asOf.slice(0, 4));
  const buckets: RolloverBucket[] = [{ label: "MTM", from: asOf, to: asOf, leases: 0, rentableSf: 0, annualRent: 0 }];
  for (let i = 0; i < years; i++) {
    const from = i === 0 ? asOf : `${year + i}-01-01`;
    buckets.push({ label: String(year + i), from, to: `${year + i + 1}-01-01`, leases: 0, rentableSf: 0, annualRent: 0 });
  }
  buckets.push({ label: `${year + years}+`, from: `${year + years}-01-01`, to: null, leases: 0, rentableSf: 0, annualRent: 0 });
  const rentCents = new Map<RolloverBucket, number>();
  for (const l of leases) {
    if (!isCurrentLease(l, asOf)) continue;
    let b: RolloverBucket | undefined;
    if (l.status === "month_to_month" || !l.endDate) b = buckets[0];
    else b = buckets.slice(1).find((x) => l.endDate! >= x.from && (x.to === null || l.endDate! < x.to));
    if (!b) continue;
    b.leases++;
    b.rentableSf += l.rentableSf;
    rentCents.set(b, (rentCents.get(b) ?? 0) + toCents(contractRentOn(l, asOf)) * 12);
  }
  for (const b of buckets) b.annualRent = fromCents(rentCents.get(b) ?? 0);
  return buckets;
}

/** Current leases whose term ends within `days` of asOf (MTM excluded). */
export function expiringWithin<T extends Pick<LeaseTerms, "startDate" | "endDate" | "moveOutDate" | "status">>(leases: T[], asOf: ISODate, days: number): T[] {
  return leases
    .filter((l) => l.status === "active" && isCurrentLease(l, asOf) && l.endDate !== null)
    .filter((l) => daysBetween(asOf, l.endDate!) <= days)
    .sort((a, b) => (a.endDate! < b.endDate! ? -1 : 1));
}
