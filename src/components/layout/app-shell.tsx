"use client";

import { type ReactNode, useState } from "react";
import { SampleOrganizationBanner } from "@/components/feedback/sample-data";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import type { ShellData } from "@/lib/data/shell";
import { cn } from "@/lib/utils";
import { BrandMark } from "./brand-mark";
import { OrganizationSwitcher } from "./organization-switcher";
import { Sidebar } from "./sidebar";
import { SidebarNav } from "./sidebar-nav";
import { TopBar } from "./top-bar";
import { useSidebarCollapsed } from "./use-sidebar-collapsed";

export function AppShell({ shell, children }: { shell: ShellData; children: ReactNode }) {
  const [collapsed, setCollapsed] = useSidebarCollapsed();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:shadow"
      >
        Skip to content
      </a>

      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} shell={shell} />

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-[280px] border-none bg-navy-900 p-3 text-white">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SheetDescription className="sr-only">Main navigation</SheetDescription>
          <div className="flex h-12 items-center px-1">
            <BrandMark />
          </div>
          <OrganizationSwitcher shell={shell} className="mx-1 mt-3 mb-4" />
          <SidebarNav collapsed={false} onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      <div
        className={cn(
          "flex min-h-dvh flex-col px-3 pb-6 transition-[padding] duration-200 ease-out sm:px-4",
          collapsed ? "lg:pl-[96px]" : "lg:pl-[272px]",
        )}
      >
        <TopBar shell={shell} onOpenMobileNav={() => setMobileOpen(true)} />
        <main id="main" className="mx-auto w-full max-w-[1600px] flex-1 space-y-5 pt-5 sm:px-1">
          {shell.organization.isSample ? <SampleOrganizationBanner organizationName={shell.organization.name} /> : null}
          {shell.user.propertyScope === "assigned" ? (
            <p role="note" className="rounded-xl border border-border bg-white/70 px-4 py-2 text-[12.5px] text-navy-700">
              <span className="font-semibold text-navy-900">Your view covers the properties you manage.</span>{" "}
              Portfolio totals, occupancy and reports on every page include only those properties.
            </p>
          ) : null}
          {children}
        </main>
      </div>
    </div>
  );
}
