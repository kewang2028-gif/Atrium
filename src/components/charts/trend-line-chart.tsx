"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatCurrency, formatCurrencyAxis, formatMonth, formatMonthLong, formatPercent } from "@/lib/format";
import { ChartCard, ChartLegend, ChartTooltipBox } from "./chart-card";

export interface TrendSeries {
  key: string;
  label: string;
  /** CSS colour, e.g. "var(--series-1)". Assign in fixed order per entity. */
  color: string;
  dashed?: boolean;
}

export type TrendPoint = { period: string } & Record<string, number | null | string>;

/**
 * Monthly trend lines on one shared y-axis (all series share a unit).
 * Gaps (null) are drawn as breaks, never as zero.
 */
export function TrendLineChart({
  title, description, series, data, format, height = 240, domain,
}: {
  title: string;
  description?: string;
  series: TrendSeries[];
  data: TrendPoint[];
  format: "currency" | "percent";
  height?: number;
  domain?: [number | "auto", number | "auto"];
}) {
  const fmt = (v: number | null | undefined) => (format === "currency" ? formatCurrency(v ?? null) : formatPercent(v ?? null));
  const axis = (v: number) => (format === "currency" ? formatCurrencyAxis(v) : `${Math.round(v * 100)}%`);
  const table = (
    <table className="w-full text-[12px]">
      <thead>
        <tr className="border-b border-border text-left text-[11px] text-navy-600 uppercase">
          <th className="py-1.5 font-semibold">Month</th>
          {series.map((s) => <th key={s.key} className="py-1.5 text-right font-semibold">{s.label}</th>)}
        </tr>
      </thead>
      <tbody>
        {data.map((d) => (
          <tr key={d.period} className="border-b border-border/60">
            <td className="py-1.5">{formatMonthLong(d.period)}</td>
            {series.map((s) => <td key={s.key} className="py-1.5 text-right">{fmt(d[s.key] as number | null)}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <ChartCard
      title={title}
      description={description}
      table={table}
      legend={series.length > 1 ? <ChartLegend items={series.map((s) => ({ label: s.label, color: s.color, dashed: s.dashed }))} /> : undefined}
    >
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 4 }}>
            <CartesianGrid vertical={false} stroke="#e8edf1" />
            <XAxis
              dataKey="period" tickFormatter={formatMonth} tickLine={false} axisLine={{ stroke: "#d3dae1" }}
              tick={{ fontSize: 11, fill: "#5c6b79" }} interval="preserveStartEnd" minTickGap={16}
            />
            <YAxis
              tickFormatter={axis} tickCount={5} tickLine={false} axisLine={false}
              tick={{ fontSize: 11, fill: "#5c6b79" }} width={56} domain={domain ?? ["auto", "auto"]}
            />
            <Tooltip
              cursor={{ stroke: "#9fb2c2", strokeWidth: 1 }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const point = payload[0]?.payload as TrendPoint | undefined;
                if (!point) return null;
                return (
                  <ChartTooltipBox
                    title={formatMonthLong(String(label))}
                    rows={series.map((s) => ({ label: s.label, value: point[s.key] === null ? "No data" : fmt(point[s.key] as number), color: s.color, dashed: s.dashed }))}
                  />
                );
              }}
            />
            {series.map((s) => (
              <Line
                key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={s.color} strokeWidth={2}
                strokeDasharray={s.dashed ? "4 4" : undefined} dot={false}
                activeDot={{ r: 4.5, strokeWidth: 2, stroke: "#fff" }} connectNulls={false} isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}
