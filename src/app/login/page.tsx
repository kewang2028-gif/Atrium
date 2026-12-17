import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { SetupRequired } from "@/components/feedback/setup-required";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  if (!isSupabaseConfigured()) return <SetupRequired />;
  return (
    <AuthCard title="Sign in" description="Use the email and password for your organization account. Accounts are created by invitation.">
      <Suspense fallback={<LoginForm next="/" />}>
        <LoginFormWithNext searchParams={searchParams} />
      </Suspense>
      <p className="text-center text-[13px]">
        <Link href="/login/forgot" className="font-medium text-navy-700 underline-offset-4 hover:underline">Forgot your password?</Link>
      </p>
    </AuthCard>
  );
}

async function LoginFormWithNext({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : "/";
  return (
    <>
      {params.signed_out === "all" ? (
        <p role="status" className="rounded-lg bg-success-soft px-3 py-2 text-[13px] text-success">You were signed out on every device.</p>
      ) : null}
      <LoginForm next={next} />
    </>
  );
}
