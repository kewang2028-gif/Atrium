import { z } from "zod";

/**
 * Password policy. It mirrors supabase/config.toml
 * (minimum_password_length = 12, password_requirements =
 * "lower_upper_letters_digits"); set the same values for the hosted project in
 * Dashboard -> Authentication -> Providers -> Email. Supabase Auth enforces the
 * policy itself; this check gives clearer messages before the request.
 * 72 bytes is the bcrypt input limit used by Supabase Auth.
 */
export const PASSWORD_RULES = "At least 12 characters, with an uppercase letter, a lowercase letter and a digit.";

export const newPassword = z
  .string()
  .min(12, "Use at least 12 characters.")
  .max(72, "Use at most 72 characters.")
  .refine((v) => /[a-z]/.test(v) && /[A-Z]/.test(v) && /\d/.test(v), "Include an uppercase letter, a lowercase letter and a digit.");

export const newPasswordPair = z
  .object({ password: newPassword, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "The passwords do not match." });

/** Base URL for links in auth emails. Configure it per deployment; never derived from request headers. */
export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3100").replace(/\/+$/, "");
}
