"use client";

import { Search, X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Glass toolbar that hosts search and filter controls above a table or chart grid. */
export function FilterToolbar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      role="toolbar"
      aria-label="Filters"
      className={cn("glass flex flex-wrap items-center gap-2 rounded-xl px-2 py-2", className)}
    >
      {children}
    </div>
  );
}

export interface SegmentOption<V extends string> {
  value: V;
  label: string;
  count?: number;
}

/** Segmented control for a single-choice filter (e.g. asset class). */
export function SegmentedControl<V extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: V;
  onChange: (value: V) => void;
  options: SegmentOption<V>[];
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg bg-navy-900/[0.06] p-0.5">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12px] font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
              active ? "bg-white text-navy-900 shadow-sm" : "text-navy-600 hover:text-navy-900",
            )}
          >
            {opt.label}
            {opt.count !== undefined ? (
              <span className={cn("tabular text-[11px]", active ? "text-navy-500" : "text-navy-500/70")}>{opt.count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** Search field for filtering a list in place. */
export function SearchField({
  value,
  onChange,
  placeholder = "Search",
  label = "Search",
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  className?: string;
}) {
  return (
    <label className={cn("relative flex h-8 min-w-48 items-center", className)}>
      <span className="sr-only">{label}</span>
      <Search className="pointer-events-none absolute left-2.5 size-3.5 text-navy-500" aria-hidden />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-8 w-full rounded-lg border border-border/80 bg-white/70 pr-7 pl-8 text-[13px] text-navy-900 placeholder:text-navy-500/70 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange("")}
          className="absolute right-1.5 rounded p-0.5 text-navy-500 hover:text-navy-900"
          aria-label="Clear search"
        >
          <X className="size-3.5" />
        </button>
      ) : null}
    </label>
  );
}
