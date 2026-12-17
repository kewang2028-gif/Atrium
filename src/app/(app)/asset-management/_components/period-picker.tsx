"use client";

import { Loader2 } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

const selectClass =
  "h-8 rounded-lg border border-border/80 bg-white/70 px-2 pr-7 text-[12.5px] text-navy-900 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none";

/** Reporting window for a single property: preset and as-of month, kept in the URL. */
export function PeriodPicker({ preset, asOf, max }: { preset: string; asOf: string; max: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const update = (k: string, v: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (v) next.set(k, v);
    else next.delete(k);
    start(() => router.replace(`${pathname}?${next}`, { scroll: false }));
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="sr-only" htmlFor="pp-preset">Reporting period</label>
      <select id="pp-preset" className={selectClass} value={preset} onChange={(e) => update("period", e.target.value === "t12" ? null : e.target.value)}>
        <option value="t12">Trailing 12 months</option>
        <option value="ytd">Calendar year to date</option>
        <option value="month">Single month</option>
      </select>
      <label className="text-[12px] text-navy-600" htmlFor="pp-asof">Through</label>
      <input
        id="pp-asof" type="month" className={`${selectClass} pr-2`} value={asOf.slice(0, 7)} max={max.slice(0, 7)}
        onChange={(e) => e.target.value && update("asOf", e.target.value)}
      />
      {pending ? <Loader2 className="size-4 animate-spin text-navy-500" aria-label="Updating" /> : null}
    </div>
  );
}
