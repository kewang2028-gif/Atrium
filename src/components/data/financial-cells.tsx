import { formatSignedPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Variance percentage coloured by favourability. Revenue and NOI above
 * budget are favourable; expenses above budget are not.
 */
export function VarianceText({
  actual, budget, kind = "revenue", className,
}: {
  actual: number;
  budget: number | null | undefined;
  kind?: "revenue" | "expense";
  className?: string;
}) {
  if (budget === null || budget === undefined || budget === 0) {
    return <span className={cn("text-muted-foreground", className)} title="No approved budget for this selection">No budget</span>;
  }
  const pct = (actual - budget) / Math.abs(budget);
  const favourable = Math.abs(pct) < 0.0005 ? null : kind === "revenue" ? pct > 0 : pct < 0;
  return (
    <span
      className={cn(
        "tabular font-medium",
        favourable === null ? "text-navy-700" : favourable ? "text-success" : "text-danger",
        className,
      )}
    >
      {formatSignedPercent(pct)}
      <span className="sr-only">{favourable === null ? "" : favourable ? " favourable" : " unfavourable"}</span>
    </span>
  );
}

/** Placeholder for a metric that cannot be calculated from the available data. */
export function Unavailable({ reason, className }: { reason: string; className?: string }) {
  return (
    <span className={cn("text-[13px] font-normal text-muted-foreground", className)} title={reason}>
      Not available
      <span className="sr-only">: {reason}</span>
    </span>
  );
}

/** Small explanatory note about data coverage or methodology. */
export function DataNote({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("text-[11.5px] leading-snug text-muted-foreground", className)}>{children}</p>;
}
