"use client";

import { Bell, FileText, PiggyBank, ScrollText, Settings2, Wrench } from "lucide-react";
import Link from "next/link";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatRelativeDays } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { NotificationItem } from "@/types/domain";

const KIND_ICON = {
  lease: ScrollText,
  maintenance: Wrench,
  budget: PiggyBank,
  document: FileText,
  system: Settings2,
} as const;

/**
 * Alerts dropdown. Items are derived from current database records on each
 * page load (emergency work orders, upcoming expirations, draft budgets);
 * there is no notification service or stored read state yet.
 */
export function NotificationsMenu({ items, asOf }: { items: NotificationItem[]; asOf: string }) {
  const unread = items.filter((i) => !i.read).length;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="relative flex size-9 items-center justify-center rounded-xl text-navy-700 transition-colors hover:bg-white/70 focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
          aria-label={`Alerts, ${unread} need attention`}
        >
          <Bell className="size-[18px]" aria-hidden />
          {unread > 0 && (
            <span className="tabular absolute top-1.5 right-1.5 flex min-w-4 items-center justify-center rounded-full bg-gold-500 px-1 text-[10px] leading-4 font-semibold text-navy-900">
              {unread}
            </span>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[360px] p-1">
        <DropdownMenuLabel className="flex items-center justify-between">
          <span className="text-[13px] font-semibold text-navy-900">Alerts</span>
          <span className="text-[11px] font-normal text-muted-foreground">From current records</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          {items.length === 0 ? <p className="px-2 py-4 text-center text-[12.5px] text-muted-foreground">Nothing needs attention.</p> : null}
          {items.map((n) => {
            const Icon = KIND_ICON[n.kind];
            const body = (
              <>
                <span
                  className={cn(
                    "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg",
                    n.read ? "bg-muted text-navy-500" : "bg-navy-900 text-gold-500",
                  )}
                >
                  <Icon className="size-3.5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="flex items-center justify-between gap-2">
                    <span className={cn("truncate text-[13px]", n.read ? "text-navy-700" : "font-semibold text-navy-900")}>{n.title}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">{formatRelativeDays(n.createdAt, asOf)}</span>
                  </span>
                  <span className="line-clamp-2 block text-[12px] text-muted-foreground">{n.body}</span>
                </span>
              </>
            );
            return n.href ? (
              <DropdownMenuItem key={n.id} className="items-start gap-3 py-2" asChild>
                <Link href={n.href}>{body}</Link>
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem key={n.id} className="items-start gap-3 py-2">
                {body}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <p className="px-2 py-1.5 text-[11px] text-muted-foreground">Alerts are recalculated on each page load. Email delivery is not connected.</p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
