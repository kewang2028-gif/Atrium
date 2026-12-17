"use client";

import { Loader2 } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

/** Property filter for the Property Management tabs, kept in the URL. */
export function PropertyPicker({ properties, value }: { properties: Array<{ id: string; name: string }>; value: string | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  return (
    <div className="flex items-center gap-2">
      <label htmlFor="pm-property" className="text-[12.5px] font-medium text-navy-700">Property</label>
      <select
        id="pm-property"
        value={value ?? ""}
        onChange={(e) => {
          const next = new URLSearchParams(params.toString());
          if (e.target.value) next.set("property", e.target.value);
          else next.delete("property");
          start(() => router.replace(`${pathname}?${next}`, { scroll: false }));
        }}
        className="h-8 max-w-[260px] rounded-lg border border-border/80 bg-white/80 px-2 pr-7 text-[13px] text-navy-900 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none"
      >
        <option value="">All properties</option>
        {properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      {pending ? <Loader2 className="size-4 animate-spin text-navy-500" aria-label="Updating" /> : null}
    </div>
  );
}
