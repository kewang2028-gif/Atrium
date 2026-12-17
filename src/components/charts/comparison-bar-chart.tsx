"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatCurrency, formatCurrencyAxis, formatSignedPercent } from "@/lib/format";
import { ChartCard, ChartLegend, ChartTooltipBox } from "./chart-card";

export interface ComparisonDatum {
  /** Short axis label */
  label: string;
  /** Full name for tooltip and table; defaults to label */
  title?: string;
  /** Primary measure (e.g. actual, current value) */
  a: number;
  /** Reference measure (e.g. budget, cost basis) */
  b: number;
}

const PRIMARY = "var(--series-1)";
const REFERENCE = "var(--series-context)";

/**
 * Grouped bars comparing a primary measure with a reference measure per
 * category, on one shared currency axis. The reference is drawn in the
 * context gray so the primary series carries the emphasis.
 */
export function ComparisonBarChart({
  title,
  description,
  data,
  aLabel = "Actual",
  bLabel = "Budget",
  changeLabel = "Variance",
  height = 260,
}: {
  title: string;
  description?: string;
  data: ComparisonDatum[];
  aLabel?: string;
  bLabel?: string;
  changeLabel?: string;
  height?: number;
}) {
  const change = (d: ComparisonDatum) => (d.b ? formatSignedPercent((d.a - d.b) / Math.abs(d.b)) : "—");
  const table = (
    <table className="w-full text-[12px]">
      <thead>
        <tr className="border-b border-border text-left text-[11px] text-navy-600 uppercase">
          <th className="py-1.5 font-semibold">Name</th>
          <th className="py-1.5 text-right font-semibold">{aLabel}</th>
          <th className="py-1.5 text-right font-semibold">{bLabel}</th>
          <th className="py-1.5 text-right font-semibold">{changeLabel}</th>
        </tr>
      </thead>
      <tbody>
        {data.map((d) => (
          <tr key={d.label} className="border-b border-border/60">
            <td className="py-1.5">{d.title ?? d.label}</td>
            <td className="py-1.5 text-right">{formatCurrency(d.a)}</td>
            <td className="py-1.5 text-right">{formatCurrency(d.b)}</td>
            <td className="py-1.5 text-right">{change(d)}</td>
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
      legend={<ChartLegend items={[{ label: aLabel, color: PRIMARY }, { label: bLabel, color: REFERENCE }]} />}
    >
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 4 }} barGap={2} barCategoryGap="24%">
            <CartesianGrid vertical={false} stroke="#e8edf1" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={{ stroke: "#d3dae1" }}
              tick={{ fontSize: 11, fill: "#5c6b79" }}
              interval={0}
              tickFormatter={(v: string) => (v.length > 14 ? `${v.slice(0, 13)}…` : v)}
            />
            <YAxis
              tickFormatter={formatCurrencyAxis}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: "#5c6b79" }}
              width={56}
            />
            <Tooltip
              cursor={{ fill: "rgb(23 45 64 / 0.04)" }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0]?.payload as ComparisonDatum | undefined;
                if (!d) return null;
                return (
                  <ChartTooltipBox
                    title={d.title ?? String(label)}
                    rows={[
                      { label: aLabel, value: formatCurrency(d.a), color: PRIMARY },
                      { label: bLabel, value: formatCurrency(d.b), color: REFERENCE },
                      { label: changeLabel, value: change(d), color: "transparent" },
                    ]}
                  />
                );
              }}
            />
            <Bar dataKey="a" name={aLabel} fill={PRIMARY} radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false} />
            <Bar dataKey="b" name={bLabel} fill={REFERENCE} radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}
