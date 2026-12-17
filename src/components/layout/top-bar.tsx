"use client";

import { ChevronRight, Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { GlobalSearch } from "@/components/navigation/global-search";
import { NotificationsMenu } from "@/components/navigation/notifications-menu";
import { ScopeSelector, ScopeSelectorFallback } from "@/components/navigation/scope-selector";
import { UserMenu } from "@/components/navigation/user-menu";
import { findNavItem } from "@/lib/config/navigation";
import type { ShellData } from "@/lib/data/shell";

/** Sticky Liquid Glass top bar: breadcrumbs, page title, search, scope, alerts, account. */
export function TopBar({ shell, onOpenMobileNav }: { shell: ShellData; onOpenMobileNav: () => void }) {
  const pathname = usePathname();
  const item = findNavItem(pathname);
  const title = item?.title ?? "Not found";

  return (
    <header className="glass sticky top-3 z-30 flex h-[60px] items-center gap-2 rounded-2xl sm:gap-3 px-3 sm:px-4">
      <button
        type="button"
        onClick={onOpenMobileNav}
        className="flex size-9 items-center justify-center rounded-xl text-navy-800 hover:bg-white/70 lg:hidden"
        aria-label="Open navigation"
      >
        <Menu className="size-5" aria-hidden />
      </button>

      <div className="min-w-0 flex-1">
        <nav aria-label="Breadcrumb" className="hidden sm:block">
          <ol className="flex min-w-0 items-center gap-1 text-[11.5px] whitespace-nowrap text-navy-500">
            <li className="min-w-0 truncate">
              <Link href="/" className="hover:text-navy-900">
                {shell.organization.name}
              </Link>
            </li>
            {item && item.href !== "/" && (
              <>
                <li aria-hidden>
                  <ChevronRight className="size-3" />
                </li>
                <li aria-current="page" className="truncate text-navy-700">
                  {item.shortTitle}
                </li>
              </>
            )}
          </ol>
        </nav>
        <h1 className="truncate text-[17px] leading-tight font-semibold tracking-tight text-navy-900">
          <span className="sm:hidden">{item?.shortTitle ?? title}</span>
          <span className="hidden sm:inline">{title}</span>
        </h1>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2">
        <GlobalSearch index={shell.searchIndex} className="xl:w-[280px] 2xl:w-[320px]" />
        <Suspense fallback={<ScopeSelectorFallback />}>
          <ScopeSelector options={shell.scopeOptions} />
        </Suspense>
        <div className="mx-0.5 hidden h-6 w-px bg-navy-900/10 sm:block" aria-hidden />
        <NotificationsMenu items={shell.notifications} asOf={shell.today} />
        <UserMenu user={shell.user} />
      </div>
    </header>
  );
}
