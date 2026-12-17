import { ArrowDownRight, ArrowUpRight, Minus, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type DeltaIntent = "higher-is-better" | "lower-is-better" | "neutral";

/**
 * Financial KPI tile. Solid surface (never glass), tabular numerals.
 * `delta` is a pre-formatted string; `deltaValue` decides direction and tone.
 */
export function KpiCard({
  label,
  value,
  icon: Icon,
  delta,
  deltaValue,
  deltaIntent = "higher-is-better",
  caption,
  footer,
  className,
}: {
  label: string;
  value: ReactNode;
  icon?: LucideIcon;
  delta?: string;
  deltaValue?: number | null;
  deltaIntent?: DeltaIntent;
  caption?: string;
  footer?: ReactNode;
  className?: string;
}) {
  const direction = deltaValue == null || Math.abs(deltaValue) < 0.0005 ? 0 : deltaValue > 0 ? 1 : -1;
  const good =
    deltaIntent === "neutral" || direction === 0
      ? null
      : deltaIntent === "higher-is-better"
        ? direction > 0
        : direction < 0;
  const DeltaIcon = direction > 0 ? ArrowUpRight : direction < 0 ? ArrowDownRight : Minus;

  return (
    <div className={cn("surface flex flex-col gap-2 p-4", className)}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
        {Icon ? <Icon className="size-4 text-navy-500" aria-hidden /> : null}
      </div>
      <div className="tabular text-[26px] leading-8 font-semibold tracking-tight text-navy-900">{value}</div>
      {(delta || caption) && (
        <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
          {delta ? (
            <span
              className={cn(
                "tabular inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-medium",
                good === null && "bg-muted text-muted-foreground",
                good === true && "bg-success-soft text-success",
                good === false && "bg-danger-soft text-danger",
              )}
            >
              <DeltaIcon className="size-3.5" aria-hidden />
              {delta}
              <span className="sr-only">
                {good === null ? "" : good ? " (favourable)" : " (unfavourable)"}
              </span>
            </span>
          ) : null}
          {caption ? <span className="text-muted-foreground">{caption}</span> : null}
        </div>
      )}
      {footer}
    </div>
  );
}
