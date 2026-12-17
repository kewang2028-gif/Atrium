"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ACTIVE_ORG_COOKIE, getSession } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface CreateOrgState {
  message: string | null;
  fieldErrors?: Record<string, string>;
  values?: { name: string };
}

const schema = z.object({
  name: z.string().trim().min(2, "Use at least 2 characters.").max(160, "Use at most 160 characters."),
});

function slugify(name: string): string {
  const base = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
  return base.length >= 2 ? base : `org-${base}`;
}

export async function createOrganization(_prev: CreateOrgState, formData: FormData): Promise<CreateOrgState> {
  const session = await getSession();
  if (!session) redirect("/login");
  const parsed = schema.safeParse({ name: formData.get("name") });
  const values = { name: String(formData.get("name") ?? "") };
  if (!parsed.success) {
    return { message: null, fieldErrors: { name: parsed.error.issues[0]!.message }, values };
  }
  const supabase = (await createSupabaseServerClient())!;
  const base = slugify(parsed.data.name);
  // The slug must be globally unique; add a short suffix on collision.
  for (let attempt = 0; attempt < 4; attempt++) {
    const slug = attempt === 0 ? base : `${base}-${Math.random().toString(36).slice(2, 6)}`;
    const { data, error } = await supabase.rpc("create_organization", { p_name: parsed.data.name, p_slug: slug });
    if (!error && data) {
      (await cookies()).set(ACTIVE_ORG_COOKIE, String(data), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 31536000, secure: process.env.NODE_ENV === "production" });
      redirect("/");
    }
    if (error && error.code !== "23505") {
      return { message: `The organization could not be created: ${error.message}`, values };
    }
  }
  return { message: "That name is taken. Try a different one.", values };
}
