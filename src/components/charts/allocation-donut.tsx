"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { formatCurrency, formatPercent } from "@/lib/format";
import { ChartCard, ChartTooltipBox } from "./chart-card";

export interface AllocationSlice {
  key: string;
  label: string;
  value: number;
  /** CSS colour; use series tokens in fixed order. */
  color: string;
  detail?: string;
}

/**
 * Share-of-total donut with a direct-labelled legend (name, value, share), so
 * identity never relies on colour alone. 2px surface gaps between slices.
 */
export function AllocationDonut({
  title,
  description,
  slices,
  centerLabel = "Total",
  height = 200,
}: {
  title: string;
  description?: string;
  slices: AllocationSlice[];
  centerLabel?: string;
  height?: number;
}) {
  const total = slices.reduce((s, x) => s + x.value, 0);
  const visible = slices.filter((s) => s.value > 0);
  return (
    <ChartCard title={title} description={description}>
      <div className="flex flex-col items-center gap-4 px-2 sm:flex-row sm:items-center xl:flex-col 2xl:flex-row">
        <div className="relative shrink-0" style={{ width: height, height }}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={visible}
                dataKey="value"
                nameKey="label"
                innerRadius="64%"
                outerRadius="100%"
                paddingAngle={0}
                stroke="#ffffff"
                strokeWidth={2}
                startAngle={90}
                endAngle={-270}
                isAnimationActive={false}
              >
                {visible.map((s) => (
                  <Cell key={s.key} fill={s.color} />
                ))}
              </Pie>
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const s = payload[0]?.payload as AllocationSlice | undefined;
                  if (!s) return null;
                  return (
                    <ChartTooltipBox
                      title={s.label}
                      rows={[
                        { label: "Value", value: formatCurrency(s.value, { compact: true }), color: s.color },
                        { label: "Share", value: formatPercent(total ? s.value / total : 0), color: "transparent" },
                      ]}
                    />
                  );
                }}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[11px] text-muted-foreground">{centerLabel}</span>
            <span className="tabular text-lg font-semibold text-navy-900">{formatCurrency(total, { compact: true })}</span>
          </div>
        </div>
        <ul className="w-full min-w-0 space-y-2">
          {slices.map((s) => (
            <li key={s.key} className="flex items-center justify-between gap-3 text-[13px]">
              <span className="inline-flex min-w-0 items-center gap-2 text-navy-800">
                <span className="size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: s.color }} aria-hidden />
                <span className="truncate">{s.label}</span>
              </span>
              <span className="tabular flex shrink-0 items-baseline gap-2">
                <span className="font-medium text-navy-900">{formatCurrency(s.value, { compact: true })}</span>
                <span className="w-12 text-right text-[12px] text-muted-foreground">{formatPercent(total ? s.value / total : 0)}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </ChartCard>
  );
}
