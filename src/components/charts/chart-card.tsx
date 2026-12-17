"use client";

import { BarChart3, Table2 } from "lucide-react";
import { type ReactNode, useState } from "react";
import { SampleDataBadge } from "@/components/feedback/sample-data";
import { cn } from "@/lib/utils";

/**
 * Solid surface for a chart, with an optional chart/table toggle so every
 * chart has an accessible tabular view of the same data.
 */
export function ChartCard({
  title,
  description,
  children,
  table,
  legend,
  sample = false,
  actions,
  className,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  table?: ReactNode;
  legend?: ReactNode;
  sample?: boolean;
  actions?: ReactNode;
  className?: string;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  return (
    <section className={cn("surface flex flex-col", className)} aria-label={title}>
      <header className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4">
        <div className="min-w-0 space-y-0.5">
          <h2 className="text-[15px] font-semibold text-navy-900">{title}</h2>
          {description ? <p className="text-[12px] text-muted-foreground">{description}</p> : null}
        </div>
        <div className="flex items-center gap-2">
          {sample ? <SampleDataBadge /> : null}
          {actions}
          {table ? (
            <div className="inline-flex rounded-md bg-muted p-0.5" role="group" aria-label="View">
              <button
                type="button"
                onClick={() => setView("chart")}
                aria-pressed={view === "chart"}
                className={cn("rounded p-1 text-navy-600", view === "chart" && "bg-white text-navy-900 shadow-sm")}
                title="Chart view"
              >
                <BarChart3 className="size-3.5" aria-hidden />
                <span className="sr-only">Chart view</span>
              </button>
              <button
                type="button"
                onClick={() => setView("table")}
                aria-pressed={view === "table"}
                className={cn("rounded p-1 text-navy-600", view === "table" && "bg-white text-navy-900 shadow-sm")}
                title="Table view"
              >
                <Table2 className="size-3.5" aria-hidden />
                <span className="sr-only">Table view</span>
              </button>
            </div>
          ) : null}
        </div>
      </header>
      {legend && view === "chart" ? <div className="px-5 pt-3">{legend}</div> : null}
      <div className="flex-1 px-3 pt-2 pb-4">{view === "chart" || !table ? children : <div className="px-2">{table}</div>}</div>
    </section>
  );
}

export interface LegendItem {
  label: string;
  color: string;
  dashed?: boolean;
  value?: string;
}

export function ChartLegend({ items }: { items: LegendItem[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-navy-700">
      {items.map((item) => (
        <li key={item.label} className="inline-flex items-center gap-1.5">
          <svg width="16" height="8" aria-hidden className="shrink-0">
            <line
              x1="0" y1="4" x2="16" y2="4"
              stroke={item.color} strokeWidth="2.5" strokeLinecap="round"
              strokeDasharray={item.dashed ? "3 3" : undefined}
            />
          </svg>
          {item.label}
          {item.value ? <span className="tabular font-medium text-navy-900">{item.value}</span> : null}
        </li>
      ))}
    </ul>
  );
}

/** Glass tooltip body shared by Recharts charts. */
export function ChartTooltipBox({ title, rows }: { title: string; rows: Array<{ label: string; value: string; color: string; dashed?: boolean }> }) {
  return (
    <div className="glass min-w-44 rounded-lg px-3 py-2 text-[12px]">
      <p className="mb-1 font-semibold text-navy-900">{title}</p>
      <ul className="space-y-0.5">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-navy-700">
              <span
                className="inline-block h-0.5 w-3 rounded-full"
                style={{ backgroundColor: r.dashed ? "transparent" : r.color, borderTop: r.dashed ? `2px dashed ${r.color}` : undefined }}
                aria-hidden
              />
              {r.label}
            </span>
            <span className="tabular font-medium text-navy-900">{r.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
