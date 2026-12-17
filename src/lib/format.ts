/**
 * Number and date formatting. All financial values render through these so
 * precision, compaction and sign conventions stay consistent.
 */

const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const usd2 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usdCompact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });
const int = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

export function formatCurrency(value: number | null | undefined, opts: { compact?: boolean; cents?: boolean } = {}): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  if (opts.compact) return usdCompact.format(value);
  return opts.cents ? usd2.format(value) : usd0.format(value);
}

const usdAxis = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 });

/** Compact currency for chart axes; two decimals so close ticks stay distinct ($1.75M). */
export function formatCurrencyAxis(value: number): string {
  return Number.isFinite(value) ? usdAxis.format(value) : "";
}

/** Accounting style for statements: negatives in parentheses. */
export function formatAccounting(value: number | null | undefined, opts: { cents?: boolean } = {}): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const abs = (opts.cents ? usd2 : usd0).format(Math.abs(value));
  return value < 0 ? `(${abs})` : abs;
}

export function formatNumber(value: number | null | undefined, opts: { compact?: boolean } = {}): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return opts.compact ? compact.format(value) : int.format(value);
}

/** `ratio` is a fraction (0.952 → "95.2%"). */
export function formatPercent(ratio: number | null | undefined, digits = 1): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return "—";
  return `${(ratio * 100).toFixed(digits)}%`;
}

export function formatSignedPercent(ratio: number | null | undefined, digits = 1): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return "—";
  const sign = ratio > 0 ? "+" : ratio < 0 ? "−" : "";
  return `${sign}${Math.abs(ratio * 100).toFixed(digits)}%`;
}

export function formatSF(value: number | null | undefined, opts: { compact?: boolean } = {}): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${opts.compact ? compact.format(value) : int.format(value)} SF`;
}

export function formatYears(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${value.toFixed(1)} yrs`;
}

const dateFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const monthFmt = new Intl.DateTimeFormat("en-US", { month: "short", year: "2-digit", timeZone: "UTC" });
const monthLongFmt = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

function toDate(value: string): Date {
  return new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  return dateFmt.format(toDate(value));
}

/** "Nov 26" */
export function formatMonth(value: string): string {
  return monthFmt.format(toDate(value));
}

/** "November 2026" */
export function formatMonthLong(value: string): string {
  return monthLongFmt.format(toDate(value));
}

export function formatRelativeDays(value: string, asOf: string): string {
  const days = Math.round((toDate(asOf).getTime() - toDate(value).getTime()) / 86400000);
  if (days <= 0) return "today";
  if (days === 1) return "1 day ago";
  if (days < 30) return `${days} days ago`;
  const months = Math.round(days / 30);
  return months === 1 ? "1 month ago" : `${months} months ago`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function titleCase(value: string): string {
  return value.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Lower-cases only the first character ("Trailing 12 months to Nov 2026" -> "trailing 12 months to Nov 2026"). */
export function lowerFirst(value: string): string {
  return value ? value[0]!.toLowerCase() + value.slice(1) : value;
}
