"use client";

import { Check, ChevronsUpDown, FlaskConical } from "lucide-react";
import { useTransition } from "react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { switchOrganization } from "@/lib/auth/actions";
import type { ShellData } from "@/lib/data/shell";
import { cn } from "@/lib/utils";

/** Organization card in the sidebar; a menu when the user belongs to several organizations. */
export function OrganizationSwitcher({ shell, className }: { shell: ShellData; className?: string }) {
  const [pending, start] = useTransition();
  const many = shell.organizations.length > 1;
  const card = (
    <div className={cn("w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-left", many && "transition-colors hover:bg-white/[0.08]", className)}>
      <p className="text-[10.5px] font-semibold tracking-[0.08em] text-navy-300/80 uppercase">Organization</p>
      <p className="flex items-center gap-1.5 text-[13px] font-medium text-white">
        <span className="truncate">{pending ? "Switching…" : shell.organization.name}</span>
        {shell.organization.isSample ? <FlaskConical className="size-3.5 shrink-0 text-gold-500" aria-label="Sample organization" /> : null}
        {many ? <ChevronsUpDown className="ml-auto size-3.5 shrink-0 text-navy-300" aria-hidden /> : null}
      </p>
    </div>
  );
  if (!many) return card;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="block w-full rounded-xl focus-visible:ring-2 focus-visible:ring-gold-500/70 focus-visible:outline-none" aria-label="Switch organization">
          {card}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="text-[12px]">Switch organization</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {shell.organizations.map((o) => (
          <DropdownMenuItem
            key={o.id}
            disabled={pending}
            onSelect={() => {
              if (o.id !== shell.organization.id) start(() => switchOrganization(o.id));
            }}
          >
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 truncate text-[13px] text-navy-900">
                {o.name}
                {o.isSample ? <FlaskConical className="size-3.5 text-gold-600" aria-label="Sample organization" /> : null}
              </span>
              <span className="block text-[11px] text-muted-foreground">{o.roleName}</span>
            </span>
            {o.id === shell.organization.id ? <Check aria-hidden /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
