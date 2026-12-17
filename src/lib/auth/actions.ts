"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { newPasswordPair, PASSWORD_RULES, siteUrl } from "./password";
import { ACTIVE_ORG_COOKIE, getSession } from "./session";

export interface SignInState {
  ok: boolean;
  message: string | null;
  email?: string;
}

const signInSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
  next: z.string().optional(),
});

/** Only same-site relative paths are accepted as a post-login destination. */
function safeNext(next: string | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  return next;
}

export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    next: formData.get("next") ?? undefined,
  });
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form.", email };
  }
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, message: "Supabase is not configured for this deployment.", email };

  const { error } = await supabase.auth.signInWithPassword({ email: parsed.data.email, password: parsed.data.password });
  if (error) {
    // Do not reveal whether the account exists.
    const message = error.code === "email_not_confirmed"
      ? "Confirm your email address before signing in."
      : "The email or password is incorrect.";
    return { ok: false, message, email };
  }
  redirect(safeNext(parsed.data.next));
}

export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase?.auth.signOut();
  (await cookies()).delete(ACTIVE_ORG_COOKIE);
  redirect("/login");
}

/** Ends every session of this user on every device (revokes all refresh tokens). */
export async function signOutEverywhere(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase?.auth.signOut({ scope: "global" });
  (await cookies()).delete(ACTIVE_ORG_COOKIE);
  redirect("/login?signed_out=all");
}

export interface PasswordState {
  ok: boolean;
  message: string | null;
  fieldErrors?: Record<string, string>;
}

function firstErrors(issues: z.core.$ZodIssue[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of issues) {
    const key = String(i.path[0] ?? "form");
    out[key] ??= i.message;
  }
  return out;
}

/**
 * Sends a reset link. The answer is the same whether or not the account
 * exists, so the form cannot be used to discover accounts. Supabase Auth
 * rate-limits these emails.
 */
export async function requestPasswordReset(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const email = z.string().trim().email().safeParse(formData.get("email"));
  if (!email.success) return { ok: false, message: "Enter a valid email address.", fieldErrors: { email: "Enter a valid email address." } };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, message: "Supabase is not configured for this deployment." };
  const { error } = await supabase.auth.resetPasswordForEmail(email.data, {
    redirectTo: `${siteUrl()}/auth/callback?next=/auth/update-password`,
  });
  if (error && error.status === 429) return { ok: false, message: "Too many requests. Wait a few minutes and try again." };
  return { ok: true, message: "If an account uses that address, a reset link is on its way. The link works once and expires after an hour." };
}

/** Sets a new password for the user signed in by a reset link, then ends their other sessions. */
export async function completePasswordReset(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const parsed = newPasswordPair.safeParse({ password: formData.get("password"), confirm: formData.get("confirm") });
  if (!parsed.success) return { ok: false, message: "Check the highlighted fields.", fieldErrors: firstErrors(parsed.error.issues) };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, message: "Supabase is not configured for this deployment." };
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return { ok: false, message: "The reset link has expired. Request a new one." };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { ok: false, message: describePasswordError(error) };
  await supabase.auth.signOut({ scope: "others" });
  redirect("/?password=updated");
}

/** Changes the password of the signed-in user after re-checking the current one. */
export async function changePassword(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const current = String(formData.get("current") ?? "");
  const parsed = newPasswordPair.safeParse({ password: formData.get("password"), confirm: formData.get("confirm") });
  const fieldErrors = parsed.success ? {} : firstErrors(parsed.error.issues);
  if (!current) fieldErrors.current = "Enter your current password.";
  if (!parsed.success || !current) return { ok: false, message: "Check the highlighted fields.", fieldErrors };
  if (current === parsed.data.password) return { ok: false, message: "Choose a password you have not just used.", fieldErrors: { password: "Must differ from the current password." } };

  const session = await getSession();
  if (!session) redirect("/login");
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, message: "Supabase is not configured for this deployment." };
  // Re-authenticate: a stolen session alone cannot change the password.
  const reauth = await supabase.auth.signInWithPassword({ email: session.user.email, password: current });
  if (reauth.error) return { ok: false, message: "The current password is incorrect.", fieldErrors: { current: "Incorrect password." } };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { ok: false, message: describePasswordError(error) };
  await supabase.auth.signOut({ scope: "others" });
  return { ok: true, message: "Password changed. Your other sessions were signed out." };
}

function describePasswordError(error: { code?: string; message: string }): string {
  if (error.code === "weak_password") return `The password does not meet the policy. ${PASSWORD_RULES}`;
  if (error.code === "same_password") return "Choose a password you have not just used.";
  if (error.code === "reauthentication_needed") return "Sign in again, then change your password.";
  return "The password could not be changed. Try again.";
}

/** Switches the active organization after checking the user is a member of it. */
export async function switchOrganization(organizationId: string): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.memberships.some((m) => m.organization.id === organizationId)) {
    throw new Error("You are not a member of that organization.");
  }
  (await cookies()).set(ACTIVE_ORG_COOKIE, organizationId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  redirect("/");
}
