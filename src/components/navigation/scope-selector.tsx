"use client";

import { Briefcase, Check, ChevronsUpDown, Layers } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ASSET_CLASS_META } from "@/components/data/badges";
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { ScopeOption } from "@/lib/data/shell";
import { cn } from "@/lib/utils";

/**
 * Portfolio / property selector. Selecting a portfolio opens it in Portfolio
 * Management; selecting a property opens it in Property Management. The
 * current scope is read from the URL, so it is shareable and survives reloads.
 */
export function ScopeSelector({ options }: { options: ScopeOption[] }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const portfolios = options.filter((o) => o.kind === "portfolio");
  const properties = options.filter((o) => o.kind === "property");

  const assetMatch = /^\/asset-management\/([^/]+)/.exec(pathname);
  const currentId =
    assetMatch?.[1] ??
    (pathname.startsWith("/property-management")
      ? params.get("property")
      : pathname.startsWith("/portfolio-management") || pathname === "/"
        ? params.get("portfolio") ?? params.get("property")
        : null);
  const current = options.find((o) => o.id === currentId) ?? null;

  function select(option: ScopeOption | null) {
    setOpen(false);
    if (!option) router.push("/");
    else if (option.kind === "portfolio") router.push(`/portfolio-management?portfolio=${option.id}`);
    else if (pathname.startsWith("/property-management")) router.push(`/property-management?property=${option.id}`);
    else router.push(`/asset-management/${option.id}`);
  }
  const groups = [
    ...portfolios.map((pf) => ({ id: pf.id, name: pf.name, items: properties.filter((p) => p.portfolioId === pf.id) })),
    { id: "unassigned", name: "Not in a portfolio", items: properties.filter((p) => !p.portfolioId) },
  ].filter((g) => g.items.length > 0);

  const CurrentIcon = current?.kind === "property" && current.assetClass
    ? ASSET_CLASS_META[current.assetClass].icon
    : current?.kind === "portfolio" ? Briefcase : Layers;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "flex h-9 max-w-[260px] min-w-0 items-center gap-2 rounded-xl border border-white/70 bg-white/55 px-2.5 text-left shadow-[inset_0_1px_0_rgb(255_255_255/0.8)] transition-colors hover:bg-white/80",
            "focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none",
          )}
        >
          <CurrentIcon className="size-4 shrink-0 text-navy-600" aria-hidden />
          {/* Accessible name = the visible label and value, plus what the button does. */}
          <span className="sr-only sm:hidden">Scope: {current?.name ?? "All portfolios"}</span>
          <span className="hidden min-w-0 flex-col leading-tight sm:flex">
            <span className="text-[10px] font-medium tracking-wide text-navy-500 uppercase">
              {current ? (current.kind === "portfolio" ? "Portfolio" : "Property") : "Scope"}
            </span>
            <span className="truncate text-[13px] font-medium text-navy-900">{current?.name ?? "All portfolios"}</span>
          </span>
          <span className="sr-only">, select portfolio or property</span>
          <ChevronsUpDown className="ml-auto size-3.5 shrink-0 text-navy-500" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[320px] p-0">
        <Command>
          <CommandInput placeholder="Find a portfolio or propertyâ€¦" />
          <CommandList className="max-h-[380px]">
            <CommandEmpty>No match.</CommandEmpty>
            <CommandGroup>
              <CommandItem value="all portfolios overview" onSelect={() => select(null)}>
                <Layers className="text-navy-500" aria-hidden />
                All portfolios
                {current === null && <Check className="ml-auto" aria-hidden />}
              </CommandItem>
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup heading="Portfolios">
              {portfolios.map((o) => (
                <CommandItem key={o.id} value={`${o.name} portfolio`} onSelect={() => select(o)}>
                  <Briefcase className="text-navy-500" aria-hidden />
                  <span className="truncate">{o.name}</span>
                  <span className="ml-auto pl-2 text-[11px] text-muted-foreground">{o.subtitle}</span>
                  {current?.id === o.id && <Check aria-hidden />}
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandSeparator />
            {groups.map((pf) => (
              <CommandGroup key={pf.id} heading={pf.name}>
                {pf.items
                  .map((o) => {
                    const meta = o.assetClass ? ASSET_CLASS_META[o.assetClass] : null;
                    const Icon = meta?.icon ?? Briefcase;
                    return (
                      <CommandItem key={o.id} value={`${o.name} ${o.subtitle} ${meta?.label ?? ""}`} onSelect={() => select(o)}>
                        <Icon className="text-navy-500" aria-hidden />
                        <span className="truncate">{o.name}</span>
                        <span className="ml-auto pl-2 text-[11px] whitespace-nowrap text-muted-foreground">{o.subtitle}</span>
                        {current?.id === o.id && <Check aria-hidden />}
                      </CommandItem>
                    );
                  })}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Static placeholder shown while search params resolve. */
export function ScopeSelectorFallback() {
  return (
    <div className="flex h-9 w-[200px] items-center gap-2 rounded-xl border border-white/70 bg-white/55 px-2.5">
      <Layers className="size-4 text-navy-500" aria-hidden />
      <span className="text-[13px] text-navy-500">Loading scopeâ€¦</span>
    </div>
  );
}
