import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { SetupRequired } from "@/components/feedback/setup-required";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { UpdatePasswordForm } from "./update-password-form";

export const metadata: Metadata = { title: "Choose a new password" };

export default function UpdatePasswordPage() {
  if (!isSupabaseConfigured()) return <SetupRequired />;
  return (
    <AuthCard title="Choose a new password" description="Your other sessions are signed out when the password changes.">
      <Suspense fallback={null}>
        <Gate />
      </Suspense>
    </AuthCard>
  );
}

/** The page is reached through a reset link, which signs the user in for this step. */
async function Gate() {
  const supabase = await createSupabaseServerClient();
  const { data } = (await supabase?.auth.getClaims()) ?? { data: null };
  if (!data?.claims?.sub) {
    return (
      <div className="space-y-4">
        <p role="alert" className="rounded-lg bg-warning-soft px-3 py-2 text-[13px] text-navy-800">
          The reset link has expired or was already used.
        </p>
        <Link href="/login/forgot" className="block text-center text-[13px] font-medium text-navy-700 underline-offset-4 hover:underline">
          Request a new link
        </Link>
      </div>
    );
  }
  return <UpdatePasswordForm />;
}
