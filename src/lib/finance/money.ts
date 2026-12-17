/**
 * Decimal-safe money arithmetic.
 *
 * Amounts are stored in PostgreSQL as numeric(…, 2) and aggregated there with
 * exact arithmetic. Anything summed or combined in TypeScript is first
 * converted to integer cents, so additions never drift (0.1 + 0.2 problems).
 * Ratios are computed from cents and only rounded for display.
 *
 * Node loads this file directly in tests and scripts: relative imports only,
 * erasable syntax only.
 */

/** Integer number of cents. */
export type Cents = number;

/**
 * Converts a numeric value (number or numeric string from the database) to
 * integer cents. Strings are parsed digit by digit, so "12345678901.23"
 * converts exactly. Null, undefined and empty values are 0.
 */
export function toCents(value: number | string | null | undefined): Cents {
  if (value === null || value === undefined || value === "") return 0;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new RangeError(`Not a finite amount: ${value}`);
    // Round the shortest decimal representation (what was written, e.g.
    // 1.005) rather than the binary value (1.00499…).
    const text = String(value);
    if (!/e/i.test(text)) return toCents(text);
    const cents = Math.round(value * 100);
    return cents === 0 ? 0 : cents; // normalise -0
  }
  const match = /^\s*(-)?(\d*)(?:\.(\d*))?\s*$/.exec(value);
  if (!match || (match[2] === "" && (match[3] ?? "") === "")) {
    const n = Number(value);
    if (!Number.isFinite(n)) throw new RangeError(`Not a numeric amount: ${value}`);
    return toCents(n);
  }
  const negative = match[1] === "-";
  const whole = match[2] || "0";
  const frac = (match[3] ?? "").padEnd(3, "0");
  // Round half away from zero on the third decimal.
  let cents = Number(whole) * 100 + Number(frac.slice(0, 2));
  if (Number(frac[2]) >= 5) cents += 1;
  if (cents === 0) return 0;
  return negative ? -cents : cents;
}

/** Cents back to a dollar number with at most two decimals. */
export function fromCents(cents: Cents): number {
  return cents / 100;
}

/** Exact sum of amounts. Returns dollars (two decimals). */
export function sumMoney(values: Iterable<number | string | null | undefined>): number {
  let total = 0;
  for (const v of values) total += toCents(v);
  return fromCents(total);
}

/** Exact a + b - c ... on amounts. */
export function addMoney(...values: Array<number | string | null | undefined>): number {
  return sumMoney(values);
}

export function subtractMoney(a: number | string | null | undefined, b: number | string | null | undefined): number {
  return fromCents(toCents(a) - toCents(b));
}

/** Rounds a money value to cents (half away from zero). */
export function roundMoney(value: number): number {
  return fromCents(toCents(value));
}

/**
 * Multiplies an amount by a factor and rounds the result to cents, half away
 * from zero (so -0.5 cent becomes -1 cent, mirroring +0.5 -> +1).
 */
export function scaleMoney(value: number | string, factor: number): number {
  const raw = toCents(value) * factor;
  const cents = Math.sign(raw) * Math.round(Math.abs(raw) + 1e-9);
  return fromCents(cents === 0 ? 0 : cents);
}

/** numerator / denominator, or null when the denominator is zero or missing. */
export function ratio(numerator: number | null | undefined, denominator: number | null | undefined): number | null {
  if (numerator === null || numerator === undefined || denominator === null || denominator === undefined) return null;
  if (denominator === 0) return null;
  return numerator / denominator;
}

/** (value - base) / |base|, or null when base is zero. */
export function changeRatio(value: number, base: number): number | null {
  if (base === 0) return null;
  return (value - base) / Math.abs(base);
}

/** Rounds to n decimals, half away from zero. */
export function roundTo(value: number, decimals: number): number {
  const f = 10 ** decimals;
  const r = Math.round(Math.abs(value) * f + Number.EPSILON) / f;
  return value < 0 ? -r : r;
}
