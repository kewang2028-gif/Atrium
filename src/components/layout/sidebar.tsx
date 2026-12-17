"use client";

import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import type { ShellData } from "@/lib/data/shell";
import { cn } from "@/lib/utils";
import { BrandMark } from "./brand-mark";
import { OrganizationSwitcher } from "./organization-switcher";
import { SidebarNav } from "./sidebar-nav";

/** Desktop sidebar: a floating dark Liquid Glass panel, collapsible to icons. */
export function Sidebar({
  collapsed,
  onToggle,
  shell,
}: {
  collapsed: boolean;
  onToggle: () => void;
  shell: ShellData;
}) {
  return (
    <aside
      className={cn(
        "glass-dark fixed inset-y-3 left-3 z-40 hidden flex-col rounded-[22px] p-3 transition-[width] duration-200 ease-out lg:flex",
        collapsed ? "w-[72px]" : "w-[248px]",
      )}
      aria-label="Sidebar"
    >
      <div className={cn("flex h-12 items-center", collapsed ? "justify-center" : "px-1")}>
        <BrandMark collapsed={collapsed} />
      </div>

      {!collapsed && <OrganizationSwitcher shell={shell} className="mx-1 mt-3 mb-4" />}
      {collapsed && <div className="my-3 h-px bg-white/10" />}

      <SidebarNav collapsed={collapsed} />

      <button
        type="button"
        onClick={onToggle}
        className={cn(
          "mt-3 flex h-9 items-center gap-2 rounded-xl px-3 text-[12.5px] text-navy-300 transition-colors hover:bg-white/[0.06] hover:text-white",
          "focus-visible:ring-2 focus-visible:ring-gold-500/70 focus-visible:outline-none",
          collapsed && "justify-center px-0",
        )}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-expanded={!collapsed}
      >
        {collapsed ? <PanelLeftOpen className="size-4" aria-hidden /> : <PanelLeftClose className="size-4" aria-hidden />}
        {!collapsed && <span>Collapse</span>}
      </button>
    </aside>
  );
}
