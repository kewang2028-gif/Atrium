import { CheckCircle2, CircleAlert, KeyRound } from "lucide-react";
import { getAiStatus } from "@/lib/ai/claude";
import { fixtureReplayEnabled } from "@/lib/statements/fixture-replay";
import { cn } from "@/lib/utils";

/**
 * Whether the server can reach the Claude API. Checked with the Models API
 * (no tokens billed) and cached for five minutes on the server.
 */
export async function AiStatusNotice({ compact = false }: { compact?: boolean }) {
  const status = await getAiStatus();
  const Icon = status.state === "configured" ? CheckCircle2 : status.state === "not_configured" ? KeyRound : CircleAlert;
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-2.5 rounded-xl border px-4 py-3 text-[13px]",
        status.state === "configured" ? "border-success/20 bg-success-soft text-success" : "border-warning/25 bg-warning-soft text-navy-800",
      )}
    >
      <Icon className={cn("mt-0.5 size-4 shrink-0", status.state === "configured" ? "text-success" : "text-warning")} aria-hidden />
      <div className="min-w-0">
        <p className="font-medium">
          {status.state === "configured" ? "Claude API connected" : status.state === "not_configured" ? "Claude API not configured" : "Claude API unavailable"}
        </p>
        {!compact || status.state !== "configured" ? <p className="mt-0.5 text-[12.5px] opacity-90">{status.message}</p> : null}
        {fixtureReplayEnabled() ? (
          <p className="mt-1 text-[12px] font-medium text-navy-800">
            Test mode is on (STATEMENT_FIXTURE_REPLAY): the fictional test files in tests/fixtures/statements are read from their recorded ground truth, not by Claude. Other files are unaffected.
          </p>
        ) : null}
        {status.state !== "configured" ? (
          <p className="mt-1 text-[12px] text-muted-foreground">
            Files can still be uploaded and stored. Reading a statement (extraction) and AI commentary need it; mapping, validation and approval follow extraction.
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function AiStatusSkeleton() {
  return <div className="h-[62px] animate-pulse rounded-xl border border-border bg-muted/50" aria-hidden />;
}
