/**
 * Form validation shared by every server action: FormData strings in, typed
 * values out. Pure (no server-only imports) so it can be unit tested.
 */
import { z } from "zod";
import { fail, type ActionResult } from "./result.ts";

/** Validates FormData against a schema; returns the parsed value or a failure with field errors. */
export function parseForm<T extends z.ZodType>(schema: T, formData: FormData): z.infer<T> | ActionResult {
  const raw: Record<string, unknown> = {};
  for (const key of new Set(formData.keys())) {
    const all = formData.getAll(key);
    raw[key] = all.length > 1 ? all : all[0];
  }
  const parsed = schema.safeParse(raw);
  if (parsed.success) return parsed.data;
  const fieldErrors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path.join(".") || "form";
    fieldErrors[key] ??= issue.message;
  }
  return fail("Check the highlighted fields.", fieldErrors);
}

export function isActionResult(value: unknown): value is ActionResult {
  return typeof value === "object" && value !== null && "ok" in value && "message" in value && Object.keys(value).every((k) => ["ok", "message", "fieldErrors", "nonce"].includes(k));
}

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

/** True for a real calendar date in YYYY-MM-DD form (rejects 2026-02-30). */
export function isCalendarDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d && y >= 1900 && y <= 2200;
}

const MONEY = /^\d{1,14}(\.\d{1,2})?$/;
const SIGNED_MONEY = /^-?\d{1,14}(\.\d{1,2})?$/;
const stripMoney = (v: unknown) => (typeof v === "string" ? v.replace(/[$,\s]/g, "") : v);

export const f = {
  text: (max = 200, label = "This field") =>
    z.string({ error: `${label} is required.` }).trim().min(1, `${label} is required.`).max(max, `Use at most ${max} characters.`),
  optionalText: (max = 2000) =>
    z.preprocess(blankToUndefined, z.string().trim().max(max, `Use at most ${max} characters.`).optional()).transform((v) => v ?? null),
  uuid: (label = "Selection") => z.string({ error: `${label} is required.` }).uuid(`${label} is required.`),
  optionalUuid: () => z.preprocess((v) => (v === "" || v === "none" ? undefined : v), z.string().uuid().optional()).transform((v) => v ?? null),
  /** Money: up to 2 decimals, commas and $ allowed in input. */
  money: (label = "Amount", { min = 0, allowNegative = false } = {}) =>
    z.preprocess(
      stripMoney,
      z.string({ error: `${label} is required.` })
        .min(1, `${label} is required.`)
        .regex(allowNegative ? SIGNED_MONEY : MONEY, `${label} must be a number with at most 2 decimals.`)
        .transform(Number)
        .refine((n) => allowNegative || n >= min, `${label} must be at least ${min}.`),
    ),
  optionalMoney: (label = "Amount", opts: { allowNegative?: boolean } = {}) =>
    z.preprocess(
      (v) => (typeof v === "string" ? (stripMoney(v) as string) || undefined : v),
      z.string()
        .regex(opts.allowNegative ? SIGNED_MONEY : MONEY, `${label} must be a number with at most 2 decimals.`)
        .transform(Number)
        .optional(),
    ).transform((v) => v ?? null),
  optionalNumber: (label: string, min: number, max: number, integer = false) =>
    z.preprocess(
      (v) => (typeof v === "string" ? (v.trim() === "" ? undefined : Number(v.replace(/,/g, ""))) : v),
      z.number({ error: `${label} must be a number.` }).min(min, `${label} must be at least ${min}.`).max(max, `${label} must be at most ${max}.`)
        .refine((n) => !integer || Number.isInteger(n), `${label} must be a whole number.`)
        .optional(),
    ).transform((v) => v ?? null),
  date: (label = "Date") =>
    z.string({ error: `${label} is required.` }).refine(isCalendarDate, `${label} must be a valid date.`),
  optionalDate: (label = "Date") =>
    z.preprocess(blankToUndefined, z.string().refine(isCalendarDate, `${label} must be a valid date.`).optional()).transform((v) => v ?? null),
  /** <input type="month"> value "YYYY-MM" -> first-of-month date. */
  month: (label = "Month") =>
    z.string({ error: `${label} is required.` }).regex(/^\d{4}-(0[1-9]|1[0-2])$/, `${label} is required.`).transform((v) => `${v}-01`),
  checkbox: () => z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
};
