import "server-only";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { getDb, must } from "./db";

export async function getSettings() {
  const { supabase, orgId, session } = await getDb();
  const count = async (table: string) => {
    const r = await supabase.from(table).select("id", { count: "exact", head: true }).eq("organization_id", orgId);
    return r.count ?? 0;
  };
  const [org, members, roles, permissions, portfolios, properties, units, leases, vendors] = await Promise.all([
    supabase.from("organizations").select("name, legal_name, slug, base_currency, fiscal_year_start_month, timezone, is_sample").eq("id", orgId).single(),
    supabase.from("organization_members").select("user_id, status, profiles(full_name, email, title), roles(key, name)").eq("organization_id", orgId).order("created_at"),
    supabase.from("roles").select("id, key, name, description, is_system, organization_id, role_permissions(permission_code)").or(`is_system.eq.true,organization_id.eq.${orgId}`).order("created_at"),
    supabase.from("permissions").select("code, module, description").order("module").order("code"),
    count("portfolios"), count("properties"), count("units"), count("leases"), count("vendors"),
  ]);
  const o = must("organization", org) as Record<string, unknown>;
  const env = getSupabasePublicEnv();
  let host: string | null = null;
  try { host = env ? new URL(env.url).host : null; } catch { host = null; }
  return {
    organization: {
      name: String(o.name), legalName: (o.legal_name as string | null) ?? null, slug: String(o.slug), baseCurrency: String(o.base_currency ?? "USD"),
      fiscalYearStartMonth: Number(o.fiscal_year_start_month ?? 1), timezone: String(o.timezone ?? "UTC"), isSample: Boolean(o.is_sample),
    },
    counts: { portfolios, properties, units, leases, vendors },
    members: (must("members", members) as unknown as Array<Record<string, unknown> & { profiles: { full_name: string | null; email: string; title: string | null } | null; roles: { key: string; name: string } | null }>).map((m) => ({
      id: String(m.user_id), status: String(m.status), fullName: m.profiles?.full_name ?? m.profiles?.email ?? "Unknown",
      email: m.profiles?.email ?? "", title: m.profiles?.title ?? null, roleName: m.roles?.name ?? "", roleKey: m.roles?.key ?? "",
      isYou: m.user_id === session.user.id,
    })),
    roles: (must("roles", roles) as Array<Record<string, unknown> & { role_permissions: Array<{ permission_code: string }> }>).map((r) => ({
      key: String(r.key), name: String(r.name), description: (r.description as string | null) ?? "", permissions: r.role_permissions.map((p) => p.permission_code),
    })),
    permissions: (must("permissions", permissions) as Array<Record<string, unknown>>).map((p) => ({ code: String(p.code), module: String(p.module), description: String(p.description) })),
    connection: { configured: Boolean(env), host },
    canAudit: session.active.permissions.includes("audit.read"),
  };
}
