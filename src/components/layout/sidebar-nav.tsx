"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { NAV_ITEMS, type NavItem, findNavItem } from "@/lib/config/navigation";
import { cn } from "@/lib/utils";

function NavLink({ item, collapsed, active, onNavigate }: { item: NavItem; collapsed: boolean; active: boolean; onNavigate?: () => void }) {
  const Icon = item.icon;
  const link = (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] leading-snug font-medium transition-colors",
        "focus-visible:ring-2 focus-visible:ring-gold-500/70 focus-visible:outline-none",
        active ? "bg-white/[0.12] text-white" : "text-navy-100/80 hover:bg-white/[0.06] hover:text-white",
        collapsed && "justify-center px-0",
      )}
    >
      {active && (
        <span className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full bg-gold-500" aria-hidden />
      )}
      <Icon className={cn("size-[18px] shrink-0", active ? "text-gold-500" : "text-navy-300 group-hover:text-white")} aria-hidden />
      {collapsed ? <span className="sr-only">{item.title}</span> : <span className="min-w-0">{item.title}</span>}
    </Link>
  );
  if (!collapsed) return link;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={12}>
        {item.title}
      </TooltipContent>
    </Tooltip>
  );
}

export function SidebarNav({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const activeHref = findNavItem(pathname)?.href;
  const primary = NAV_ITEMS.filter((i) => i.group === "primary");
  const secondary = NAV_ITEMS.filter((i) => i.group === "secondary");
  return (
    <nav aria-label="Main" className="flex flex-1 flex-col gap-6 overflow-y-auto">
      <div className="space-y-1">
        {!collapsed && (
          <p className="px-3 pb-1 text-[10.5px] font-semibold tracking-[0.08em] text-navy-300/80 uppercase">Workspace</p>
        )}
        {primary.map((item) => (
          <NavLink key={item.href} item={item} collapsed={collapsed} active={activeHref === item.href} onNavigate={onNavigate} />
        ))}
      </div>
      <div className="mt-auto space-y-1">
        {secondary.map((item) => (
          <NavLink key={item.href} item={item} collapsed={collapsed} active={activeHref === item.href} onNavigate={onNavigate} />
        ))}
      </div>
    </nav>
  );
}
