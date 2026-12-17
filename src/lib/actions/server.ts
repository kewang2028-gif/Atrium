import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PermissionCode } from "@/lib/auth/permissions";
import { getSession, type OrgSession } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { fail, type ActionResult } from "./result";

export interface ActionContext {
  supabase: SupabaseClient;
  session: OrgSession;
  orgId: string;
  userId: string;
}

/**
 * Re-authenticates inside the action (never trusts the client), checks the
 * role has the permission, and returns a Supabase client acting as the user.
 * The database enforces the same rules through RLS; this check gives a clear
 * message before a query is attempted.
 */
export async function authorize(permission: PermissionCode): Promise<ActionContext | ActionResult> {
  const session = await getSession();
  if (!session) return fail("Your session has ended. Sign in again.");
  if (!session.active) return fail("You are not a member of an organization.");
  if (!session.active.permissions.includes(permission)) {
    return fail(`Your role (${session.active.roleName}) cannot make this change.`);
  }
  const supabase = await createSupabaseServerClient();
  if (!supabase) return fail("Supabase is not configured.");
  return { supabase, session: session as OrgSession, orgId: session.active.organization.id, userId: session.user.id };
}

export function isFailure(value: ActionContext | ActionResult): value is ActionResult {
  return "ok" in value;
}

export { f, isActionResult, parseForm } from "./fields";
