/**
 * Reporting periods. A period is the first day of a month, "YYYY-MM-01",
 * matching financial_records.period in the database. Dates are handled as
 * plain ISO strings (no time zones).
 */

export type Period = string;
export type ISODate = string;

const PERIOD_RE = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/;

export function isPeriod(value: unknown): value is Period {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])-01$/.test(value);
}

/** "2026-11", "2026-11-01" or "2026-11-17" -> "2026-11-01"; null if invalid. */
export function toPeriod(value: string | null | undefined): Period | null {
  if (!value) return null;
  const m = PERIOD_RE.exec(value.trim());
  if (!m) return null;
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  return `${m[1]}-${m[2]}-01`;
}

export function periodParts(p: Period): { year: number; month: number } {
  return { year: Number(p.slice(0, 4)), month: Number(p.slice(5, 7)) };
}

export function makePeriod(year: number, month: number): Period {
  const y = year + Math.floor((month - 1) / 12);
  const m = ((((month - 1) % 12) + 12) % 12) + 1;
  return `${y}-${String(m).padStart(2, "0")}-01`;
}

export function addMonths(p: Period, n: number): Period {
  const { year, month } = periodParts(p);
  return makePeriod(year, month + n);
}

/** Whole months from a to b (b later is positive). Days are ignored. */
export function monthsBetween(a: string, b: string): number {
  return (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + (Number(b.slice(5, 7)) - Number(a.slice(5, 7)));
}

/** Inclusive list of periods from `from` to `to`. Empty if from > to. */
export function periodRange(from: Period, to: Period): Period[] {
  const out: Period[] = [];
  const n = monthsBetween(from, to);
  for (let i = 0; i <= n; i++) out.push(addMonths(from, i));
  return out;
}

/** The `count` periods ending with `end` (inclusive). */
export function trailingPeriods(end: Period, count: number): Period[] {
  return periodRange(addMonths(end, -(count - 1)), end);
}

export function fiscalYearOf(p: Period, fiscalYearStartMonth = 1): number {
  const { year, month } = periodParts(p);
  // A fiscal year is named after the calendar year in which it ends.
  if (fiscalYearStartMonth === 1) return year;
  return month >= fiscalYearStartMonth ? year + 1 : year;
}

export function fiscalYearPeriods(fy: number, fiscalYearStartMonth = 1): Period[] {
  const first = fiscalYearStartMonth === 1 ? makePeriod(fy, 1) : makePeriod(fy - 1, fiscalYearStartMonth);
  return periodRange(first, addMonths(first, 11));
}

/** Fiscal year-to-date periods ending at `end`. */
export function ytdPeriods(end: Period, fiscalYearStartMonth = 1): Period[] {
  const fy = fiscalYearOf(end, fiscalYearStartMonth);
  return fiscalYearPeriods(fy, fiscalYearStartMonth).filter((p) => p <= end);
}

/** Last calendar day of the period's month. */
export function endOfMonth(p: Period): ISODate {
  const { year, month } = periodParts(p);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${p.slice(0, 7)}-${String(last).padStart(2, "0")}`;
}

export function addDays(date: ISODate, days: number): ISODate {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(a: ISODate, b: ISODate): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export function addMonthsToDate(date: ISODate, months: number): ISODate {
  const d = new Date(`${date}T00:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}

/**
 * Resolved reporting window used by dashboards: an as-of period plus an
 * inclusive range. Defaults to the trailing twelve months ending at the
 * latest closed period.
 */
export interface ReportingWindow {
  asOf: Period;
  from: Period;
  to: Period;
  periods: Period[];
  /** Same-length window one year earlier, for historical comparison. */
  priorPeriods: Period[];
}

export function resolveWindow(opts: {
  latestClosed: Period;
  asOf?: string | null;
  from?: string | null;
  to?: string | null;
  maxMonths?: number;
}): ReportingWindow {
  const latest = opts.latestClosed;
  let asOf = toPeriod(opts.asOf) ?? latest;
  if (asOf > latest) asOf = latest;
  let to = toPeriod(opts.to) ?? asOf;
  if (to > asOf) to = asOf;
  let from = toPeriod(opts.from) ?? addMonths(to, -11);
  if (from > to) from = to;
  const max = opts.maxMonths ?? 60;
  if (monthsBetween(from, to) + 1 > max) from = addMonths(to, -(max - 1));
  const periods = periodRange(from, to);
  return { asOf, from, to, periods, priorPeriods: periods.map((p) => addMonths(p, -12)) };
}
