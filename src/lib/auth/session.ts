import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { PermissionCode } from "./permissions";

/** Cookie holding the organization the user last selected. Validated on every read. */
export const ACTIVE_ORG_COOKIE = "atrium_org";

export interface OrganizationInfo {
  id: string;
  name: string;
  slug: string;
  legalName: string | null;
  isSample: boolean;
  baseCurrency: string;
  fiscalYearStartMonth: number;
  timezone: string;
}

export interface Membership {
  organization: OrganizationInfo;
  roleKey: string;
  roleName: string;
  permissions: PermissionCode[];
  /**
   * "organization": every property in the organization. "assigned": only
   * properties where this member is the property manager (enforced by RLS).
   */
  propertyScope: "organization" | "assigned";
}

export interface AppSession {
  user: { id: string; email: string; fullName: string | null; title: string | null };
  memberships: Membership[];
  /** Active organization membership; null when the user belongs to none. */
  active: Membership | null;
}

export interface OrgSession extends AppSession {
  active: Membership;
}

interface MemberRow {
  organization_id: string;
  organizations: {
    id: string; name: string; slug: string; legal_name: string | null; is_sample: boolean;
    base_currency: string; fiscal_year_start_month: number; timezone: string;
  } | null;
  roles: { key: string; name: string; property_scope: string; role_permissions: Array<{ permission_code: string }> } | null;
}

/**
 * The signed-in user, their memberships and the active organization.
 * Validates the JWT with Supabase Auth (getClaims) on every request; cached
 * per request with React cache so layouts and pages share one lookup.
 * Returns null when signed out or when Supabase is not configured.
 */
export const getSession = cache(async (): Promise<AppSession | null> => {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || !userId) return null;

  const [profileRes, memberRes] = await Promise.all([
    supabase.from("profiles").select("id, email, full_name, title").eq("id", userId).maybeSingle(),
    supabase
      .from("organization_members")
      .select(
        "organization_id, organizations(id, name, slug, legal_name, is_sample, base_currency, fiscal_year_start_month, timezone), roles(key, name, property_scope, role_permissions(permission_code))",
      )
      .eq("user_id", userId)
      .eq("status", "active"),
  ]);
  if (profileRes.error) throw new Error(`Could not load your profile: ${profileRes.error.message}`);
  if (memberRes.error) throw new Error(`Could not load your organizations: ${memberRes.error.message}`);

  const memberships: Membership[] = ((memberRes.data ?? []) as unknown as MemberRow[])
    .filter((m) => m.organizations && m.roles)
    .map((m) => ({
      organization: {
        id: m.organizations!.id,
        name: m.organizations!.name,
        slug: m.organizations!.slug,
        legalName: m.organizations!.legal_name,
        isSample: m.organizations!.is_sample,
        baseCurrency: m.organizations!.base_currency,
        fiscalYearStartMonth: m.organizations!.fiscal_year_start_month,
        timezone: m.organizations!.timezone,
      },
      roleKey: m.roles!.key,
      roleName: m.roles!.name,
      permissions: m.roles!.role_permissions.map((p) => p.permission_code as PermissionCode),
      propertyScope: m.roles!.property_scope === "assigned" ? "assigned" as const : "organization" as const,
    }))
    // Real organizations before sample ones, then by name.
    .sort((a, b) => Number(a.organization.isSample) - Number(b.organization.isSample) || a.organization.name.localeCompare(b.organization.name));

  const preferred = (await cookies()).get(ACTIVE_ORG_COOKIE)?.value;
  const active = memberships.find((m) => m.organization.id === preferred) ?? memberships[0] ?? null;

  const profile = profileRes.data as { email: string; full_name: string | null; title: string | null } | null;
  return {
    user: {
      id: userId,
      email: profile?.email ?? String(claimsData.claims.email ?? ""),
      fullName: profile?.full_name ?? null,
      title: profile?.title ?? null,
    },
    memberships,
    active,
  };
});

/** Session with an active organization, or a redirect to sign-in / onboarding. */
export async function requireOrgSession(): Promise<OrgSession> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.active) redirect("/welcome");
  return session as OrgSession;
}

export function can(session: AppSession | null, permission: PermissionCode): boolean {
  return session?.active?.permissions.includes(permission) ?? false;
}

/** Throws a user-facing error when the active role lacks a permission (server actions). */
export class PermissionError extends Error {
  constructor(permission: PermissionCode) {
    super(`Your role does not have the "${permission}" permission.`);
    this.name = "PermissionError";
  }
}
