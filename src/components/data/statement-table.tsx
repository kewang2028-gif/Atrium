import type { StatementLine } from "@/lib/finance/statements";
import { formatAccounting, formatSignedPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Operating statement by standardized category. Budget and prior columns are
 * shown only when that data exists; a missing figure is never shown as zero.
 */
export function StatementTable({
  lines, showBudget, showPrior, caption, actualLabel = "Actual", budgetLabel = "Budget", priorLabel = "Prior year",
}: {
  lines: StatementLine[];
  showBudget: boolean;
  showPrior: boolean;
  caption: string;
  actualLabel?: string;
  budgetLabel?: string;
  priorLabel?: string;
}) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[640px] text-[13px]">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-navy-50/70 text-[11px] font-semibold tracking-wide text-navy-600 uppercase">
          <tr>
            <th scope="col" className="px-5 py-2 text-left">Line</th>
            <th scope="col" className="px-3 py-2 text-right">{actualLabel}</th>
            {showBudget ? (
              <>
                <th scope="col" className="px-3 py-2 text-right">{budgetLabel}</th>
                <th scope="col" className="px-3 py-2 text-right">Variance</th>
                <th scope="col" className="px-3 py-2 text-right">Var %</th>
              </>
            ) : null}
            {showPrior ? (
              <>
                <th scope="col" className="px-3 py-2 text-right">{priorLabel}</th>
                <th scope="col" className="px-5 py-2 text-right">YoY</th>
              </>
            ) : null}
          </tr>
        </thead>
        <tbody className="tabular">
          {lines.map((l) => {
            if (l.kind === "heading") {
              return (
                <tr key={l.key} className="border-t border-border">
                  <th scope="rowgroup" colSpan={7} className="bg-white px-5 pt-4 pb-1 text-left text-[11px] font-semibold tracking-wide text-navy-500 uppercase">
                    {l.label}
                  </th>
                </tr>
              );
            }
            const strong = l.kind !== "line";
            const fav = l.variance?.favourable;
            return (
              <tr
                key={l.key}
                className={cn(
                  "border-t border-border/60",
                  l.kind === "subtotal" && "bg-navy-50/40",
                  l.kind === "total" && "border-t-2 border-navy-900/20 bg-navy-50/70",
                )}
              >
                <th scope="row" className={cn("px-5 py-2 text-left font-normal text-navy-800", strong && "font-semibold text-navy-900", l.kind === "line" && "pl-8")}>
                  {l.label}
                </th>
                <td className={cn("px-3 py-2 text-right", strong && "font-semibold")}>{formatAccounting(l.actual)}</td>
                {showBudget ? (
                  <>
                    <td className="px-3 py-2 text-right text-navy-700">{formatAccounting(l.budget)}</td>
                    <td className={cn("px-3 py-2 text-right", fav === true && "text-success", fav === false && "text-danger")}>
                      {l.budget === null ? "—" : formatAccounting(l.variance?.amount ?? null)}
                    </td>
                    <td className={cn("px-3 py-2 text-right", fav === true && "text-success", fav === false && "text-danger")}>
                      {formatSignedPercent(l.variance?.pct ?? null)}
                      {fav !== null && fav !== undefined ? <span className="sr-only">{fav ? " favourable" : " unfavourable"}</span> : null}
                    </td>
                  </>
                ) : null}
                {showPrior ? (
                  <>
                    <td className="px-3 py-2 text-right text-navy-700">{formatAccounting(l.prior)}</td>
                    <td className="px-5 py-2 text-right text-navy-700">{formatSignedPercent(l.priorChangePct)}</td>
                  </>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
