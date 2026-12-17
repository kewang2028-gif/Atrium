import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { SetupRequired } from "@/components/feedback/setup-required";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPasswordPage({ searchParams }: PageProps<"/login/forgot">) {
  if (!isSupabaseConfigured()) return <SetupRequired />;
  return (
    <AuthCard title="Reset your password" description="Enter the email address of your account. We will send a link to choose a new password.">
      <Suspense fallback={null}>
        <ExpiredNotice searchParams={searchParams} />
      </Suspense>
      <ForgotForm />
      <p className="text-center text-[13px]">
        <Link href="/login" className="font-medium text-navy-700 underline-offset-4 hover:underline">Back to sign in</Link>
      </p>
    </AuthCard>
  );
}

async function ExpiredNotice({ searchParams }: { searchParams: PageProps<"/login/forgot">["searchParams"] }) {
  const params = await searchParams;
  if (params.link !== "expired") return null;
  return (
    <p role="alert" className="rounded-lg bg-warning-soft px-3 py-2 text-[13px] text-navy-800">
      That link is invalid or has expired. Links work once, for an hour, in the browser that requested them. Request a new one below.
    </p>
  );
}
