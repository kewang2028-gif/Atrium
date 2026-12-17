import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SetupRequired } from "@/components/feedback/setup-required";
import { BrandMark } from "@/components/layout/brand-mark";
import { signOut } from "@/lib/auth/actions";
import { getSession } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { CreateOrganizationForm } from "./create-organization-form";

export const metadata: Metadata = { title: "Create your organization" };

export default function WelcomePage() {
  if (!isSupabaseConfigured()) return <SetupRequired />;
  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex justify-center rounded-2xl bg-navy-900 px-5 py-4">
          <BrandMark />
        </div>
        <Suspense fallback={<div className="surface h-64 animate-pulse" />}>
          <WelcomeContent />
        </Suspense>
      </div>
    </div>
  );
}

async function WelcomeContent() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.active) redirect("/");
  return (
    <div className="surface space-y-5 p-6">
      <div className="space-y-1">
        <h1 className="text-lg font-semibold text-navy-900">Create your organization</h1>
        <p className="text-[13px] text-muted-foreground">
          You are signed in as {session.user.email} but do not belong to an organization yet. Create one to start adding
          portfolios and properties, or ask an administrator to add you to theirs.
        </p>
      </div>
      <CreateOrganizationForm />
      <form action={signOut}>
        <button type="submit" className="text-[12.5px] text-navy-600 underline-offset-2 hover:underline">
          Sign out
        </button>
      </form>
    </div>
  );
}
