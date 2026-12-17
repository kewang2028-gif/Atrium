import { Suspense } from "react";
import { SessionProvider } from "@/components/auth/session-context";
import { PageSkeleton } from "@/components/feedback/states";
import { SetupRequired } from "@/components/feedback/setup-required";
import { AppShell } from "@/components/layout/app-shell";
import { getShellData } from "@/lib/data/shell";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export default function AppLayout({ children }: LayoutProps<"/">) {
  if (!isSupabaseConfigured()) return <SetupRequired />;
  // The session is read per request, so the shell streams in behind Suspense.
  return (
    <Suspense fallback={<ShellFallback />}>
      <AuthenticatedShell>{children}</AuthenticatedShell>
    </Suspense>
  );
}

async function AuthenticatedShell({ children }: { children: React.ReactNode }) {
  const shell = await getShellData();
  return (
    <SessionProvider value={{ organizationId: shell.organization.id, isSample: shell.organization.isSample, permissions: shell.permissions, propertyScope: shell.user.propertyScope }}>
      <AppShell shell={shell}>{children}</AppShell>
    </SessionProvider>
  );
}

function ShellFallback() {
  return (
    <div className="min-h-dvh px-3 pt-3 sm:px-4 lg:pl-[272px]">
      <div className="glass mb-5 h-[60px] rounded-2xl" />
      <PageSkeleton />
    </div>
  );
}
