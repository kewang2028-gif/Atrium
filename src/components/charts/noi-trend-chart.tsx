"use client";

import {
  CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { formatCurrency, formatCurrencyAxis, formatMonth, formatMonthLong, formatSignedPercent } from "@/lib/format";
import { ChartCard, ChartLegend, ChartTooltipBox } from "./chart-card";

export interface NoiPoint {
  period: string;
  actual: number;
  budget: number | null;
}

const ACTUAL = "var(--series-1)";
const BUDGET = "var(--series-context)";

/** Monthly NOI, actual vs budget. One y-axis; budget is a dashed context line. */
export function NoiTrendChart({
  data,
  title = "Net operating income",
  description = "Monthly NOI, actual vs approved budget",
  height = 260,
}: {
  data: NoiPoint[];
  title?: string;
  description?: string;
  height?: number;
}) {
  const totalActual = data.reduce((s, d) => s + d.actual, 0);
  const table = (
    <table className="w-full text-[12px]">
      <thead>
        <tr className="border-b border-border text-left text-[11px] text-navy-600 uppercase">
          <th className="py-1.5 font-semibold">Month</th>
          <th className="py-1.5 text-right font-semibold">Actual</th>
          <th className="py-1.5 text-right font-semibold">Budget</th>
          <th className="py-1.5 text-right font-semibold">Variance</th>
        </tr>
      </thead>
      <tbody>
        {data.map((d) => (
          <tr key={d.period} className="border-b border-border/60">
            <td className="py-1.5">{formatMonthLong(d.period)}</td>
            <td className="py-1.5 text-right">{formatCurrency(d.actual)}</td>
            <td className="py-1.5 text-right">{d.budget === null ? "No budget" : formatCurrency(d.budget)}</td>
            <td className="py-1.5 text-right">
              {d.budget ? formatSignedPercent((d.actual - d.budget) / Math.abs(d.budget)) : "—"}
            </td>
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
      legend={
        <ChartLegend
          items={[
            { label: "Actual", color: ACTUAL, value: `${formatCurrency(totalActual, { compact: true })} total` },
            { label: "Budget", color: BUDGET, dashed: true },
          ]}
        />
      }
    >
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 4 }}>
            <CartesianGrid vertical={false} stroke="#e8edf1" />
            <XAxis
              dataKey="period"
              tickFormatter={formatMonth}
              tickLine={false}
              axisLine={{ stroke: "#d3dae1" }}
              tick={{ fontSize: 11, fill: "#5c6b79" }}
              interval="preserveStartEnd"
              minTickGap={16}
            />
            <YAxis
              tickFormatter={formatCurrencyAxis}
              tickCount={5}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: "#5c6b79" }}
              width={56}
              domain={["auto", "auto"]}
            />
            <Tooltip
              cursor={{ stroke: "#9fb2c2", strokeWidth: 1 }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const point = payload[0]?.payload as NoiPoint | undefined;
                if (!point) return null;
                const rows = [{ label: "Actual", value: formatCurrency(point.actual), color: ACTUAL }];
                if (point.budget !== null) {
                  rows.push({ label: "Budget", value: formatCurrency(point.budget), color: BUDGET });
                  rows.push({
                    label: "Variance",
                    value: formatSignedPercent((point.actual - point.budget) / Math.abs(point.budget)),
                    color: "transparent",
                  });
                }
                return <ChartTooltipBox title={formatMonthLong(String(label))} rows={rows} />;
              }}
            />
            <Line
              type="monotone"
              dataKey="budget"
              name="Budget"
              stroke={BUDGET}
              strokeWidth={2}
              strokeDasharray="4 4"
              dot={false}
              activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }}
              connectNulls={false}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="actual"
              name="Actual"
              stroke={ACTUAL}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4.5, strokeWidth: 2, stroke: "#fff" }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}
