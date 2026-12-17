import type { ReactNode } from "react";
import { formatPercent } from "@/lib/format";

export interface MeterRow {
  key: string;
  label: ReactNode;
  /** 0..1 */
  value: number;
  color: string;
  caption?: string;
}

/**
 * Horizontal meters for bounded ratios (occupancy, LTV). Plain HTML so the
 * label and value are always readable text; the bar is supplementary.
 */
export function MeterList({ rows, target }: { rows: MeterRow[]; target?: { value: number; label: string } }) {
  return (
    <ul className="space-y-3.5">
      {rows.map((r) => (
        <li key={r.key} className="space-y-1.5">
          <div className="flex items-center justify-between gap-3 text-[13px]">
            <span className="min-w-0 truncate text-navy-800">{r.label}</span>
            <span className="tabular flex items-baseline gap-2">
              {r.caption ? <span className="text-[12px] text-muted-foreground">{r.caption}</span> : null}
              <span className="font-semibold text-navy-900">{formatPercent(r.value)}</span>
            </span>
          </div>
          <div
            className="relative h-2 overflow-hidden rounded-full bg-navy-50"
            role="meter"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(r.value * 1000) / 10}
            aria-label={typeof r.label === "string" ? r.label : undefined}
          >
            <div className="h-full rounded-full" style={{ width: `${Math.min(100, r.value * 100)}%`, backgroundColor: r.color }} />
            {target ? (
              <div
                className="absolute top-0 h-full w-0.5 bg-navy-900/50"
                style={{ left: `${target.value * 100}%` }}
                title={target.label}
                aria-hidden
              />
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
