"use client";

import { Briefcase, Building2, CornerDownLeft, LayoutGrid, Search, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from "@/components/ui/command";
import type { SearchEntry } from "@/lib/data/shell";
import { cn } from "@/lib/utils";

const GROUP_ICON = {
  Navigation: LayoutGrid,
  Portfolios: Briefcase,
  Properties: Building2,
  Tenants: Users,
} as const;

const GROUP_ORDER: SearchEntry["group"][] = ["Navigation", "Portfolios", "Properties", "Tenants"];

/**
 * Word-prefix matching instead of cmdk's default fuzzy subsequence match,
 * which ranked unrelated pages above exact names (e.g. "magnolia" matched
 * "Portfolio Management"). Value format: "label|hint group|id"; the id is
 * only there to keep values unique and is never matched.
 */
function scoreMatch(value: string, search: string): number {
  const terms = search.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return 1;
  const [label = "", rest = ""] = value.toLowerCase().split("|");
  const words = `${label} ${rest}`.split(/[\s,·\-–]+/);
  if (!terms.every((t) => words.some((w) => w.startsWith(t)))) return 0;
  if (label.startsWith(terms.join(" "))) return 1;
  return terms.every((t) => label.split(/\s+/).some((w) => w.startsWith(t))) ? 0.8 : 0.4;
}

/**
 * Global search (Ctrl/⌘ K). Searches navigation, portfolios, properties and
 * commercial tenants client-side. Phase 1 indexes the sample dataset only.
 */
export function GlobalSearch({ index, className }: { index: SearchEntry[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const grouped = useMemo(
    () => GROUP_ORDER.map((g) => ({ group: g, items: index.filter((e) => e.group === g) })),
    [index],
  );

  function go(href: string) {
    setOpen(false);
    router.push(href);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "flex h-9 items-center gap-2 rounded-xl border border-white/70 bg-white/55 px-3 text-[13px] text-navy-500 shadow-[inset_0_1px_0_rgb(255_255_255/0.8)] transition-colors hover:bg-white/80 hover:text-navy-700",
          "focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none",
          className,
        )}
        aria-keyshortcuts="Control+K Meta+K"
      >
        <Search className="size-4 shrink-0" aria-hidden />
        {/* The visible text is the accessible name; below xl only the icon shows, so the name is screen-reader text. */}
        <span className="sr-only xl:hidden">Search</span>
        <span className="hidden flex-1 truncate text-left xl:inline">Search properties, tenants…</span>
        <kbd className="hidden rounded border border-navy-100 bg-white/80 px-1.5 font-sans text-[10.5px] text-navy-500 xl:inline">
          Ctrl K
        </kbd>
      </button>
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Search"
        description="Search pages, portfolios, properties and tenants"
        className="sm:max-w-xl"
      >
        <Command filter={scoreMatch}>
          <CommandInput placeholder="Search pages, portfolios, properties, tenants…" />
          <CommandList className="max-h-[min(420px,60vh)]">
            <CommandEmpty>No matches in the sample dataset.</CommandEmpty>
            {grouped.map(({ group, items }) => {
              if (items.length === 0) return null;
              const Icon = GROUP_ICON[group];
              return (
                <CommandGroup key={group} heading={group}>
                  {items.map((item) => (
                    <CommandItem key={item.id} value={`${item.label}|${item.hint} ${item.group}|${item.id}`} onSelect={() => go(item.href)}>
                      <Icon className="text-navy-500" aria-hidden />
                      <span className="truncate">{item.label}</span>
                      <span className="ml-auto truncate pl-3 text-[12px] text-muted-foreground">{item.hint}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              );
            })}
          </CommandList>
          <div className="flex items-center justify-between border-t border-border/70 px-3 py-2 text-[11px] text-muted-foreground">
            <span>Searching fictional sample data</span>
            <span className="inline-flex items-center gap-1">
              <CornerDownLeft className="size-3" aria-hidden /> to open
            </span>
          </div>
        </Command>
      </CommandDialog>
    </>
  );
}
