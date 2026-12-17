"use client";

import { LogOut, Settings } from "lucide-react";
import Link from "next/link";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { signOut } from "@/lib/auth/actions";
import type { ShellData } from "@/lib/data/shell";

/** Signed-in user: name, role in the active organization, settings and sign out. */
export function UserMenu({ user }: { user: ShellData["user"] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex items-center gap-2 rounded-xl p-1 pr-2 transition-colors hover:bg-white/70 focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
        >
          <Avatar className="size-7" aria-hidden>
            <AvatarFallback className="bg-navy-900 text-[11px] font-semibold text-gold-500">{user.initials}</AvatarFallback>
          </Avatar>
          {/* Accessible name "Account menu for <name>" contains the visible name (and role at xl). */}
          <span className="sr-only">Account menu for </span>
          <span className="sr-only xl:hidden">{user.name}</span>
          <span className="hidden text-left leading-tight xl:block">
            <span className="block max-w-36 truncate text-[12.5px] font-medium text-navy-900">{user.name}</span>
            <span className="block text-[11px] text-navy-500">{user.roleName}</span>
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="space-y-0.5">
          <p className="truncate text-[13px] font-semibold text-navy-900">{user.name}</p>
          <p className="truncate text-[11.5px] font-normal text-muted-foreground">{user.email}</p>
          <p className="text-[11.5px] font-normal text-muted-foreground">
            {user.roleName}
            {user.title ? ` · ${user.title}` : ""}
          </p>
          {user.propertyScope === "assigned" ? (
            <p className="text-[11.5px] font-normal text-muted-foreground">Access: properties you manage</p>
          ) : null}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/settings">
            <Settings aria-hidden />
            Settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <form action={signOut}>
          <DropdownMenuItem asChild>
            <button type="submit" className="w-full">
              <LogOut aria-hidden />
              Sign out
            </button>
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
