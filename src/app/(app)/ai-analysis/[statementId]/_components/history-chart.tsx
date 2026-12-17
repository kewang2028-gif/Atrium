"use client";

import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartCard, ChartLegend, ChartTooltipBox } from "@/components/charts/chart-card";
import { formatCurrency, formatCurrencyAxis } from "@/lib/format";

export interface HistoryDatum {
  label: string;
  revenue: number | null;
  opex: number | null;
  noi: number | null;
  isCurrent: boolean;
}

const CURRENT = "var(--series-1)";
const HISTORY = "var(--series-context)";

/**
 * NOI of this statement next to the same-length periods before it, from the
 * ledger. Periods without complete recorded actuals show no bar (never zero).
 */
export function HistoryChart({ data, description }: { data: HistoryDatum[]; description: string }) {
  const table = (
    <table className="w-full text-[12px]">
      <thead>
        <tr className="border-b border-border text-left text-[11px] text-navy-600 uppercase">
          <th className="py-1.5 font-semibold">Period</th>
          <th className="py-1.5 text-right font-semibold">Revenue</th>
          <th className="py-1.5 text-right font-semibold">Expenses</th>
          <th className="py-1.5 text-right font-semibold">NOI</th>
        </tr>
      </thead>
      <tbody>
        {data.map((d) => (
          <tr key={d.label} className="border-b border-border/60">
            <td className="py-1.5">{d.label}</td>
            <td className="py-1.5 text-right">{d.revenue === null ? "Incomplete" : formatCurrency(d.revenue)}</td>
            <td className="py-1.5 text-right">{d.opex === null ? "Incomplete" : formatCurrency(d.opex)}</td>
            <td className="py-1.5 text-right">{d.noi === null ? "Incomplete" : formatCurrency(d.noi)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <ChartCard
      title="NOI history"
      description={description}
      table={table}
      legend={<ChartLegend items={[{ label: "This statement", color: CURRENT }, { label: "Recorded actuals", color: HISTORY }]} />}
    >
      <div style={{ height: 240 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 4 }} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke="#e8edf1" />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "#d3dae1" }} tick={{ fontSize: 11, fill: "#5c6b79" }} interval={0} />
            <YAxis tickFormatter={formatCurrencyAxis} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#5c6b79" }} width={56} />
            <Tooltip
              cursor={{ fill: "rgb(23 45 64 / 0.04)" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0]?.payload as HistoryDatum | undefined;
                if (!d) return null;
                return (
                  <ChartTooltipBox
                    title={d.label}
                    rows={[
                      { label: "Revenue", value: d.revenue === null ? "Incomplete" : formatCurrency(d.revenue), color: "transparent" },
                      { label: "Expenses", value: d.opex === null ? "Incomplete" : formatCurrency(d.opex), color: "transparent" },
                      { label: "NOI", value: d.noi === null ? "Incomplete" : formatCurrency(d.noi), color: d.isCurrent ? CURRENT : HISTORY },
                    ]}
                  />
                );
              }}
            />
            <Bar dataKey="noi" name="NOI" radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false}>
              {data.map((d) => <Cell key={d.label} fill={d.isCurrent ? CURRENT : HISTORY} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}
