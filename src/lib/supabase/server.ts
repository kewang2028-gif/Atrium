import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { getSupabasePublicEnv } from "./env";

/**
 * Supabase client for Server Components, Server Actions and Route Handlers.
 * Acts as the signed-in user, so Row Level Security applies to every query.
 * Returns null when Supabase is not configured.
 */
export async function createSupabaseServerClient() {
  // Read the request cookies first, even when Supabase is not configured, so
  // pages that use this client always render per request and never bake a
  // build-time "signed out" result into static HTML.
  const cookieStore = await cookies();
  // Supabase Auth reads the clock (token expiry), so wait for the actual
  // request: session data is never part of a prerender or runtime prefetch.
  await connection();
  const env = getSupabasePublicEnv();
  if (!env) return null;

  return createServerClient(env.url, env.publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component, where cookies are read-only. The
          // proxy refreshes the session, so this is safe to ignore.
        }
      },
    },
  });
}
