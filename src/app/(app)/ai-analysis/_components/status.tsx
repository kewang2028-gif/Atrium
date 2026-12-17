import { StatusBadge, type Tone } from "@/components/data/badges";

const STATEMENT: Record<string, { label: string; tone: Tone }> = {
  pending: { label: "Uploaded", tone: "neutral" },
  processing: { label: "Extracting", tone: "info" },
  processed: { label: "In review", tone: "gold" },
  failed: { label: "Extraction failed", tone: "danger" },
  approved: { label: "Approved", tone: "success" },
  discarded: { label: "Discarded", tone: "neutral" },
  reviewed: { label: "Reviewed", tone: "success" },
};

const ANALYSIS: Record<string, { label: string; tone: Tone }> = {
  not_started: { label: "Not generated", tone: "neutral" },
  queued: { label: "Queued", tone: "info" },
  running: { label: "Generating", tone: "info" },
  completed: { label: "Generated", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
};

export function StatementStatus({ value, source = "uploaded" }: { value: string; source?: string }) {
  if (source === "generated") return <StatusBadge label="From ledger" tone="info" />;
  const s = STATEMENT[value] ?? { label: value, tone: "neutral" as Tone };
  return <StatusBadge label={s.label} tone={s.tone} />;
}

export function AnalysisStatus({ value }: { value: string }) {
  const s = ANALYSIS[value] ?? { label: value, tone: "neutral" as Tone };
  return <StatusBadge label={s.label} tone={s.tone} />;
}

export const MAPPING_STATUS: Record<string, { label: string; tone: Tone }> = {
  suggested: { label: "Suggested", tone: "info" },
  needs_review: { label: "Needs review", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  excluded: { label: "Not posted", tone: "neutral" },
};
