import "server-only";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { requireOrgSession, type OrgSession } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** A database read failed; the message is safe to show. */
export class DataError extends Error {
  constructor(what: string, cause?: PostgrestError | Error | null) {
    super(`Could not load ${what}${cause?.message ? `: ${cause.message}` : "."}`);
    this.name = "DataError";
  }
}

export interface Db {
  supabase: SupabaseClient;
  session: OrgSession;
  /** Active organization. Every query filters on it, so users in several organizations never see figures mixed or double counted. */
  orgId: string;
}

export async function getDb(): Promise<Db> {
  const session = await requireOrgSession();
  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new DataError("data", new Error("Supabase is not configured"));
  return { supabase, session, orgId: session.active.organization.id };
}

type PageResult<T> = PromiseLike<{ data: T[] | null; error: PostgrestError | null }>;

/**
 * Reads every row of a query in pages. PostgREST caps responses (1,000 rows by
 * default), so large tables must be paged or aggregated in SQL; never assume
 * one response is complete. The query must have a stable order.
 */
export async function fetchAll<T>(what: string, page: (from: number, to: number) => PageResult<T>, pageSize = 1000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await page(from, from + pageSize - 1);
    if (error) throw new DataError(what, error);
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < pageSize) return out;
    if (from > 500_000) throw new DataError(what, new Error("result too large"));
  }
}

export function must<T>(what: string, res: { data: T | null; error: PostgrestError | null }): T {
  if (res.error) throw new DataError(what, res.error);
  if (res.data === null) throw new DataError(what, new Error("no data returned"));
  return res.data;
}

/** numeric columns arrive as numbers or strings depending on the client; normalise. */
export const num = (v: unknown): number => (v === null || v === undefined || v === "" ? 0 : Number(v));
export const numOrNull = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));

/** The calendar date in a time zone as YYYY-MM-DD (falls back to UTC for an unknown zone). */
export function dateInTimeZone(timeZone: string, at: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
  } catch {
    return at.toISOString().slice(0, 10);
  }
}

/** A stored timestamp as the organization-local calendar date (YYYY-MM-DD). */
export function localDate(timestamp: string, timeZone: string): string {
  const at = new Date(timestamp);
  return Number.isNaN(at.getTime()) ? timestamp.slice(0, 10) : dateInTimeZone(timeZone, at);
}

/** A stored timestamp as an organization-local date and time label. */
export function localDateTime(timestamp: string, timeZone: string): string {
  const at = new Date(timestamp);
  if (Number.isNaN(at.getTime())) return timestamp;
  const opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" };
  try {
    return new Intl.DateTimeFormat("en-US", { ...opts, timeZone }).format(at);
  } catch {
    return new Intl.DateTimeFormat("en-US", { ...opts, timeZone: "UTC" }).format(at);
  }
}

/**
 * Today's date in the active organization's time zone, as YYYY-MM-DD. Lease
 * alerts, "today" occupancy and the open reporting month all use it, so they
 * do not roll over to tomorrow in the evening as UTC would.
 */
export async function todayIso(): Promise<string> {
  const session = await requireOrgSession();
  return dateInTimeZone(session.active.organization.timezone);
}
