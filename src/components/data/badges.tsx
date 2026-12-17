import { Building, Building2, Store, type LucideIcon } from "lucide-react";
import { titleCase } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AssetClass } from "@/types/domain";

export const ASSET_CLASS_META: Record<AssetClass, { label: string; icon: LucideIcon; color: string; series: string }> = {
  multifamily: { label: "Multifamily", icon: Building, color: "var(--series-1)", series: "series-1" },
  retail: { label: "Retail", icon: Store, color: "var(--series-2)", series: "series-2" },
  office: { label: "Office", icon: Building2, color: "var(--series-3)", series: "series-3" },
};

/** Asset-class indicator: icon + colour swatch + label, never colour alone. */
export function AssetClassBadge({
  assetClass,
  compact = false,
  className,
}: {
  assetClass: AssetClass;
  compact?: boolean;
  className?: string;
}) {
  const meta = ASSET_CLASS_META[assetClass];
  const Icon = meta.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border border-border bg-white px-1.5 py-0.5 text-[12px] font-medium whitespace-nowrap text-navy-800",
        className,
      )}
      title={meta.label}
    >
      <span className="size-2 rounded-full" style={{ backgroundColor: meta.color }} aria-hidden />
      <Icon className="size-3.5 text-navy-600" aria-hidden />
      {compact ? <span className="sr-only">{meta.label}</span> : meta.label}
    </span>
  );
}

export type Tone = "neutral" | "success" | "warning" | "danger" | "info" | "gold";

const TONE_CLASSES: Record<Tone, string> = {
  neutral: "bg-muted text-navy-700 border-border",
  success: "bg-success-soft text-success border-success/20",
  warning: "bg-warning-soft text-warning border-warning/25",
  danger: "bg-danger-soft text-danger border-danger/20",
  info: "bg-info-soft text-info border-info/20",
  gold: "bg-gold-100 text-gold-700 border-gold-500/30",
};

export function StatusBadge({
  label,
  tone = "neutral",
  dot = true,
  className,
}: {
  label: string;
  tone?: Tone;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[12px] font-medium whitespace-nowrap",
        TONE_CLASSES[tone],
        className,
      )}
    >
      {dot ? <span className="size-1.5 rounded-full bg-current" aria-hidden /> : null}
      {label}
    </span>
  );
}

const STATUS_TONES: Record<string, Tone> = {
  // units
  occupied: "success", vacant: "warning", notice: "gold", down: "danger", model: "info",
  // leases
  active: "success", month_to_month: "gold", expired: "danger", terminated: "neutral", pending: "info", draft: "neutral",
  // maintenance
  open: "warning", assigned: "info", in_progress: "info", on_hold: "neutral", completed: "success", cancelled: "neutral",
  // priorities
  low: "neutral", medium: "info", high: "warning", emergency: "danger",
  // statements / analysis
  processing: "info", processed: "success", failed: "danger", reviewed: "success",
  not_started: "neutral", queued: "info", running: "info",
  // budgets
  approved: "success", submitted: "info", archived: "neutral",
  // properties
  stabilized: "success", lease_up: "info", under_renovation: "gold", planned: "neutral", under_contract: "info",
  in_development: "gold", disposed: "neutral",
  // capital projects
  in_construction: "info", on_track: "success", over_budget: "danger",
  // tenants
  current: "success", future: "info", former: "neutral",
};

/** Maps a domain status value to a consistently toned badge. */
const STATUS_LABELS: Record<string, string> = { month_to_month: "Month-to-month", lease_up: "Lease-up" };

export function DomainStatus({ value, className }: { value: string; className?: string }) {
  return <StatusBadge label={STATUS_LABELS[value] ?? titleCase(value)} tone={STATUS_TONES[value] ?? "neutral"} className={className} />;
}
