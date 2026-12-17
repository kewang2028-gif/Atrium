import { connection } from "next/server";
import { getSupabasePublicEnv } from "@/lib/supabase/env";

/**
 * Uptime check for monitoring (no sign-in needed). Reports whether the app is
 * serving and whether Supabase Auth answers. It returns no data, versions or
 * configuration details.
 */
export async function GET() {
  await connection();
  const env = getSupabasePublicEnv();
  let supabase: "ok" | "unreachable" | "not_configured" = "not_configured";
  if (env) {
    try {
      const res = await fetch(`${env.url}/auth/v1/health`, {
        headers: { apikey: env.publishableKey },
        cache: "no-store",
        signal: AbortSignal.timeout(3000),
      });
      supabase = res.ok ? "ok" : "unreachable";
    } catch {
      supabase = "unreachable";
    }
  }
  const healthy = supabase === "ok";
  return Response.json(
    { status: healthy ? "ok" : "degraded", supabase, time: new Date().toISOString() },
    { status: healthy ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
