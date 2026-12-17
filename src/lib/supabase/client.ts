"use client";

import { createBrowserClient } from "@supabase/ssr";
import { getSupabasePublicEnv } from "./env";

/**
 * Supabase client for Client Components. Uses the publishable key only; all
 * access is governed by Row Level Security. Returns null when Supabase is not
 * configured.
 */
export function createSupabaseBrowserClient() {
  const env = getSupabasePublicEnv();
  if (!env) return null;
  return createBrowserClient(env.url, env.publishableKey);
}
