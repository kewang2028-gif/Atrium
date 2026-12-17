import {
  AlertTriangle, ArrowLeft, Bot, CheckCircle2, CircleAlert, Download, FileText, Info, Scale, ShieldCheck, Sparkles,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ComparisonBarChart } from "@/components/charts/comparison-bar-chart";
import { AssetClassBadge, StatusBadge } from "@/components/data/badges";
import { StatementTable } from "@/components/data/statement-table";
import { EmptyState, PageSkeleton } from "@/components/feedback/states";
import { ActionForm, CheckboxField, ConfirmAction, FieldGrid, FormDialog, Hidden, SelectField, TextField } from "@/components/forms/form-kit";
import { PageHeader, Section } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { loadStatementReview, type StatementReview } from "@/lib/data/statement-review";
import { formatAccounting, formatBytes, formatCurrency, formatDate, formatPercent, formatSignedPercent, titleCase } from "@/lib/format";
import { monthsInPeriod } from "@/lib/statements/validation";
import { VARIANCE_THRESHOLDS } from "@/lib/statements/variance";
import { cn } from "@/lib/utils";
import {
  approveStatement, deleteStatement, discardStatement, markAnalysisReviewed, restoreStatement, runAnalysis, runExtraction, updateStatementDetails,
} from "../actions";
import { AiStatusNotice, AiStatusSkeleton } from "../_components/ai-status";
import { AnalysisStatus, StatementStatus } from "../_components/status";
import { HistoryChart } from "./_components/history-chart";
import { LineReviewTable, type LineView } from "./_components/line-review";

export const metadata: Metadata = { title: "Statement review" };

type Props = PageProps<"/ai-analysis/[statementId]">;

export default function StatementPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StatementView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const TOPIC_LABEL: Record<string, string> = {
  noi_performance: "NOI performance", revenue_reduction: "Revenue reduction", expense_increase: "Expense increase",
  margin_change: "Margin change", budget_difference: "Budget difference", unusual_movement: "Unusual movement",
  expense_control: "Expense control", needs_attention: "Needs attention",
};

async function StatementView({ params, searchParams }: Props) {
  const { statementId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(statementId)) notFound();
  const review = await loadStatementReview(statementId, await searchParams);
  if (!review) notFound();
  const { header: h, validation: v, can } = review;
  const editable = can.write && h.status === "processed";
  const isUpload = h.source === "uploaded";
  if (!isUpload) notFound();

  const lineIssues = new Map<string, number>();
  // Per-line problems only; review status is already shown by the status badge.
  const STATUS_CODES = new Set(["needs_review", "unapproved_suggestions"]);
  for (const i of v.issues) {
    if (i.severity === "info" || STATUS_CODES.has(i.code)) continue;
    for (const id of i.lineIds ?? []) lineIds(lineIssues, id);
  }
  const lines: LineView[] = review.lines.map((l) => ({
    id: l.id, lineOrder: l.lineOrder, label: l.label, sourceLabel: l.sourceLabel, sourceAccountCode: l.sourceAccountCode,
    sourceLocation: l.sourceLocation, section: l.section, rowType: l.rowType, sourceAmount: l.sourceAmount, actualAmount: l.actualAmount,
    budgetAmount: l.budgetAmount, priorAmount: l.priorAmount, monthsCount: l.periodAmounts?.length ?? 0, glAccountId: l.glAccountId,
    category: l.category, suggestedCategory: l.suggestedCategory, mappingConfidence: l.mappingConfidence, mappingSource: l.mappingSource,
    mappingStatus: l.mappingStatus, mappingReason: l.mappingReason, amountEdited: l.amountEdited, notes: l.notes, reviewedBy: l.reviewedBy,
    issueCount: lineIssues.get(l.id) ?? 0,
  }));
  const categoryNames = Object.fromEntries(review.categories.map((c) => [c.code, c.name]));
  const statementClass = h.assetClass ?? h.propertyAssetClass;
  const accounts = review.accounts.filter((a) => a.isActive && (a.assetClass === null || a.assetClass === statementClass)).map((a) => {
    const c = review.categories.find((x) => x.code === a.category);
    return { id: a.id, label: `${a.accountNumber} ${a.name}`, category: a.category, categoryName: c?.name ?? a.category, section: c?.section ?? "" };
  }).sort((a, b) => a.label.localeCompare(b.label));

  const itemLines = review.lines.filter((l) => l.rowType === "line");
  const openCount = itemLines.filter((l) => l.mappingStatus === "suggested" || l.mappingStatus === "needs_review").length;
  const periodText = `${formatDate(h.periodStart)} – ${formatDate(h.periodEnd)}`;

  const steps: Array<{ label: string; state: "done" | "current" | "todo" | "problem"; detail: string }> = [
    { label: "Upload", state: "done", detail: h.document?.fileName ?? "" },
    {
      label: "Extract",
      state: h.status === "failed" ? "problem" : h.meta ? "done" : h.status === "processing" ? "current" : "todo",
      detail: h.status === "failed" ? "Failed" : h.meta ? `${itemLines.length} lines` : h.status === "processing" ? "Running" : "Not started",
    },
    { label: "Review mappings", state: !h.meta ? "todo" : openCount ? "current" : "done", detail: !h.meta ? "—" : openCount ? `${openCount} open` : "Complete" },
    { label: "Validate", state: !h.meta ? "todo" : v.counts.errors ? "problem" : "done", detail: !h.meta ? "—" : `${v.counts.errors} errors · ${v.counts.warnings} warnings` },
    { label: "Compare", state: !h.meta ? "todo" : review.variance.hasComparison ? "done" : "current", detail: !h.meta ? "—" : review.variance.hasComparison ? review.comparison.window?.label ?? "" : "No comparison data" },
    { label: "AI analysis", state: h.analysisStatus === "completed" ? (h.analysisReviewedAt ? "done" : "current") : h.analysisStatus === "failed" ? "problem" : "todo", detail: h.analysisStatus === "completed" ? (h.analysisReviewedAt ? "Reviewed" : "Awaiting review") : titleCase(h.analysisStatus) },
    { label: "Approve", state: h.status === "approved" ? "done" : v.canApprove && h.status === "processed" ? "current" : "todo", detail: h.status === "approved" ? "Approved" : h.status === "discarded" ? "Discarded" : v.canApprove ? "Ready" : "Blocked" },
  ];

  return (
    <div className="space-y-5">
      <div>
        <Link href="/ai-analysis" className="inline-flex items-center gap-1 text-[12.5px] font-medium text-navy-600 hover:text-navy-900">
          <ArrowLeft className="size-3.5" aria-hidden /> Statement center
        </Link>
      </div>
      <PageHeader
        eyebrow={<><AssetClassBadge assetClass={h.propertyAssetClass} /><StatementStatus value={h.status} /><StatusBadge label={h.basis === "budget" ? "Budget" : "Actuals"} tone="neutral" dot={false} /></>}
        title={`${h.propertyName} · ${titleCase(h.statementType)} statement`}
        description={`${periodText}. Uploaded ${formatDate(h.createdAt.slice(0, 10))}${h.uploadedBy ? ` by ${h.uploadedBy}` : ""}.`}
        actions={
          <>
            {h.document && can.documentsRead ? (
              <Button asChild size="sm" variant="ghost"><a href={`/api/documents/${h.document.id}`}><Download aria-hidden /> Original file</a></Button>
            ) : null}
            {can.write && ["pending", "processed", "failed"].includes(h.status) ? (
              <ConfirmAction
                trigger={<Button size="sm" variant="ghost">Discard</Button>}
                title="Discard this statement?"
                description={<p>Nothing has been posted from it. The file and its extracted rows are kept for the record, and you can restore it later.</p>}
                confirmLabel="Discard" destructive={false} action={discardStatement} fields={{ statement_id: h.id }}
              />
            ) : null}
            {can.write && h.status === "discarded" ? (
              <ConfirmAction trigger={<Button size="sm" variant="ghost">Restore</Button>} title="Restore this statement?" description={<p>It returns to review.</p>} confirmLabel="Restore" destructive={false} action={restoreStatement} fields={{ statement_id: h.id }} />
            ) : null}
            {can.write && can.documentsWrite && h.status !== "approved" && h.status !== "processing" ? (
              <ConfirmAction
                trigger={<Button size="sm" variant="ghost" className="text-danger">Delete</Button>}
                title="Delete this upload?"
                description={<><p>This permanently deletes the stored file, the statement and its extracted rows. It cannot be undone; the deletion is recorded in the audit history.</p><p>Nothing was posted from this statement, so the ledger is not affected.</p></>}
                action={deleteStatement} fields={{ statement_id: h.id }}
              />
            ) : null}
          </>
        }
      />

      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7" aria-label="Workflow progress">
        {steps.map((s, i) => (
          <li key={s.label} className={cn(
            "rounded-xl border px-3 py-2",
            s.state === "done" && "border-success/20 bg-success-soft/50",
            s.state === "current" && "border-gold-500/40 bg-gold-100/60",
            s.state === "problem" && "border-danger/25 bg-danger-soft/50",
            s.state === "todo" && "border-border bg-white/70",
          )}>
            <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase"><span className="tabular">{i + 1}</span> · {s.label}</p>
            <p className="mt-0.5 truncate text-[12.5px] text-navy-900" title={s.detail}>
              <span className="sr-only">{s.state === "done" ? "Done: " : s.state === "problem" ? "Problem: " : s.state === "current" ? "In progress: " : "Not started: "}</span>
              {s.detail}
            </p>
          </li>
        ))}
      </ol>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <DetailsSection review={review} />
        <ExtractionSection review={review} />
      </div>

      {h.meta ? (
        <Section
          title="Extracted rows and mapping"
          description="Every row read from the document, in order. Account lines need an approved mapping before approval; subtotals and totals are kept to check the figures but are never posted."
        >
          <LineReviewTable
            statementId={h.id} lines={lines} accounts={accounts} categoryNames={categoryNames} editable={editable}
            canCreateAccount={editable && can.financialsWrite} assetClass={h.assetClass ?? h.propertyAssetClass}
          />
        </Section>
      ) : null}

      {h.meta ? <ValidationSection review={review} /> : null}
      {h.meta ? <ComparisonSection review={review} /> : null}
      {h.meta ? <CommentarySection review={review} /> : null}
      <ApprovalSection review={review} />
    </div>
  );
}

function lineIds(map: Map<string, number>, id: string) {
  map.set(id, (map.get(id) ?? 0) + 1);
}

// ---------------------------------------------------------------------------

function DetailsSection({ review }: { review: StatementReview }) {
  const h = review.header;
  const canEdit = review.can.write && ["pending", "processed", "failed"].includes(h.status);
  return (
    <Section
      title="Statement"
      description="As identified at upload"
      actions={canEdit ? (
        <FormDialog trigger={<Button size="sm" variant="outline">Edit</Button>} title="Edit statement details" description="Correct the identification if it was entered wrongly. Validation runs again." action={updateStatementDetails}>
          <Hidden name="statement_id" value={h.id} />
          <FieldGrid>
            <SelectField name="asset_class" label="Asset class" defaultValue={h.assetClass ?? h.propertyAssetClass} options={[{ value: "multifamily", label: "Multifamily" }, { value: "retail", label: "Retail" }, { value: "office", label: "Office" }]} />
            <SelectField name="statement_type" label="Statement type" defaultValue={h.statementType} options={[{ value: "monthly", label: "Monthly" }, { value: "quarterly", label: "Quarterly" }, { value: "annual", label: "Annual" }]} />
            <TextField name="period" label="First month" type="month" required defaultValue={h.periodStart.slice(0, 7)} />
            <SelectField name="basis" label="Figures" defaultValue={h.basis} options={[{ value: "actual", label: "Actuals" }, { value: "budget", label: "Budget" }]} />
          </FieldGrid>
        </FormDialog>
      ) : undefined}
      bodyClassName="px-5 py-4"
    >
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[13px]">
        <dt className="text-muted-foreground">Property</dt>
        <dd className="text-navy-900"><Link href={`/asset-management/${h.propertyId}`} className="underline-offset-2 hover:underline">{h.propertyName}</Link> <span className="text-muted-foreground">({h.propertyCode})</span></dd>
        <dt className="text-muted-foreground">Asset class</dt><dd className="text-navy-900">{titleCase(h.assetClass ?? h.propertyAssetClass)}</dd>
        <dt className="text-muted-foreground">Type</dt><dd className="text-navy-900">{titleCase(h.statementType)} · {monthsInPeriod(h.periodStart, h.periodEnd)} month(s)</dd>
        <dt className="text-muted-foreground">Period</dt><dd className="text-navy-900">{formatDate(h.periodStart)} – {formatDate(h.periodEnd)}</dd>
        <dt className="text-muted-foreground">Figures</dt><dd className="text-navy-900">{h.basis === "budget" ? "Budget" : "Actuals"}</dd>
        {h.document ? (
          <>
            <dt className="text-muted-foreground">File</dt>
            <dd className="flex min-w-0 items-center gap-1.5 text-navy-900"><FileText className="size-3.5 shrink-0 text-navy-500" aria-hidden /><span className="truncate" title={h.document.fileName}>{h.document.fileName}</span><span className="shrink-0 text-muted-foreground">{formatBytes(h.document.sizeBytes)}</span></dd>
            <dt className="text-muted-foreground">SHA-256</dt><dd className="truncate font-mono text-[11.5px] text-navy-700" title={h.document.checksum ?? undefined}>{h.document.checksum?.slice(0, 16) ?? "—"}…</dd>
          </>
        ) : null}
      </dl>
    </Section>
  );
}

function ExtractionSection({ review }: { review: StatementReview }) {
  const h = review.header;
  const meta = h.meta;
  const canRun = review.can.write && ["pending", "failed", "processed", "processing"].includes(h.status);
  return (
    <Section
      title="Extraction"
      description="Claude reads the file on the server and returns rows in a fixed, validated structure"
      className="xl:col-span-2"
      actions={<Bot className="size-4 text-navy-500" aria-hidden />}
      bodyClassName="space-y-4 px-5 py-4"
    >
      <Suspense fallback={<AiStatusSkeleton />}>
        <AiStatusNotice compact />
      </Suspense>
      {h.status === "failed" && h.extractionError ? (
        <p role="alert" className="flex items-start gap-2 rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />{h.extractionError}</p>
      ) : null}
      {h.status === "processing" ? (
        <p className="flex items-start gap-2 rounded-lg bg-info-soft px-3 py-2 text-[13px] text-info"><Info className="mt-0.5 size-4 shrink-0" aria-hidden />Extraction started {h.extractionStartedAt ? new Date(h.extractionStartedAt).toLocaleTimeString("en-US") : ""}. Large files can take a few minutes; refresh to see the result.</p>
      ) : null}
      {meta ? (
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-[12.5px] sm:grid-cols-2">
          <Fact label="Property named in document" value={meta.document.property_name_stated ?? "Not stated"} />
          <Fact label="Period stated" value={meta.document.period_stated ?? "Not stated"} />
          <Fact label="Primary column" value={meta.document.columns.find((c) => c.key === meta.document.primary_column_key)?.header ?? "Not identified"} />
          <Fact label="Other columns" value={meta.document.columns.filter((c) => c.key !== meta.document.primary_column_key).map((c) => c.header).join(", ") || "None"} />
          <Fact label="Units and signs" value={`${meta.document.units === "thousands" ? "Thousands" : "Dollars"}; expenses printed ${meta.document.expense_sign}`} />
          <Fact label="Read by" value={`${h.extractionModel ?? "Claude"} · ${h.extractedAt ? new Date(h.extractedAt).toLocaleString("en-US") : ""}`} />
          {meta.usage ? <Fact label="Tokens" value={`${meta.usage.input_tokens.toLocaleString()} in · ${meta.usage.output_tokens.toLocaleString()} out`} /> : null}
          {meta.input.redactions ? <Fact label="Removed before sending" value={`${meta.input.redactions} contact detail(s)`} /> : null}
        </dl>
      ) : h.status !== "processing" ? (
        <p className="text-[13px] text-muted-foreground">Not extracted yet. Extraction reads every row with its original label and value, suggests a standard category for each account line and flags uncertain ones for review.</p>
      ) : null}
      {canRun ? (
        <ActionForm action={runExtraction} submitLabel={meta ? "Extract again" : "Extract with Claude"} pendingLabel="Reading the statement…" submitVariant={meta ? "outline" : "default"} inlineSuccess className="space-y-2">
          <Hidden name="statement_id" value={h.id} />
          {meta ? <p className="text-[12px] text-muted-foreground">Extracting again replaces the rows and your review decisions on this statement. Saved mapping preferences are kept and applied again.</p> : null}
        </ActionForm>
      ) : null}
    </Section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="break-words text-navy-900">{value}</dd>
    </div>
  );
}

// ---------------------------------------------------------------------------

function ValidationSection({ review }: { review: StatementReview }) {
  const v = review.validation;
  const icon = { error: CircleAlert, warning: AlertTriangle, info: Info } as const;
  const tone = { error: "text-danger", warning: "text-warning", info: "text-info" } as const;
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
      <Section
        title="Validation"
        description="Rule-based checks, run again on every change and before approval (not AI)"
        className="xl:col-span-2"
        actions={<span className="flex gap-1.5"><StatusBadge label={`${v.counts.errors} errors`} tone={v.counts.errors ? "danger" : "success"} /><StatusBadge label={`${v.counts.warnings} warnings`} tone={v.counts.warnings ? "warning" : "neutral"} /></span>}
      >
        {v.issues.length ? (
          <ul className="max-h-[420px] divide-y divide-border overflow-auto">
            {v.issues.map((i, idx) => {
              const Icon = icon[i.severity];
              return (
                <li key={`${i.code}-${idx}`} className="flex items-start gap-3 px-5 py-2.5">
                  <Icon className={cn("mt-0.5 size-4 shrink-0", tone[i.severity])} aria-hidden />
                  <p className="text-[13px] text-navy-800"><span className="sr-only">{i.severity}: </span>{i.message}</p>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon={CheckCircle2} title="No issues found" className="py-8" />
        )}
      </Section>
      <Section title="Reconciliation" description="Mapped lines against the totals printed in the document" actions={<Scale className="size-4 text-navy-500" aria-hidden />}>
        <table className="tabular w-full text-[12.5px]">
          <caption className="sr-only">Reconciliation of computed and reported totals</caption>
          <thead className="bg-navy-50/70 text-[11px] font-semibold tracking-wide text-navy-600 uppercase">
            <tr><th scope="col" className="px-4 py-2 text-left">Total</th><th scope="col" className="px-2 py-2 text-right">Lines</th><th scope="col" className="px-2 py-2 text-right">Document</th><th scope="col" className="px-4 py-2 text-right">Diff.</th></tr>
          </thead>
          <tbody>
            {v.reconciliation.map((r) => (
              <tr key={r.key} className="border-t border-border/60">
                <th scope="row" className="px-4 py-2 text-left font-normal text-navy-800">{r.label}</th>
                <td className="px-2 py-2 text-right text-navy-900">{formatAccounting(r.computed)}</td>
                <td className="px-2 py-2 text-right text-navy-700">{r.reported === null ? "Not printed" : formatAccounting(r.reported)}</td>
                <td className={cn("px-4 py-2 text-right", r.matches === false && "font-semibold text-danger", r.matches === true && "text-success")}>
                  {r.difference === null ? "—" : r.matches ? "✓" : formatAccounting(r.difference)}
                  <span className="sr-only">{r.matches === true ? " matches within rounding" : r.matches === false ? " does not match" : ""}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="border-t border-border px-4 py-2.5 text-[11.5px] text-muted-foreground">
          NOI = operating revenue − operating expenses. {review.validation.totals.belowNoi ? `Below-NOI items (${formatAccounting(review.validation.totals.belowNoi)}) are excluded. ` : ""}Differences within whole-dollar rounding are accepted.
        </p>
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------

function ComparisonSection({ review }: { review: StatementReview }) {
  const { comparison: c, variance: vr, header: h } = review;
  const has = vr.hasComparison;
  const cmpLabel = c.window?.label ?? "Comparison";
  const [rev, opex, noi] = vr.summary;
  const chartData = vr.lines
    .filter((l) => l.kind === "line" && (l.actual !== 0 || (l.budget ?? 0) !== 0))
    .map((l) => ({ label: l.label, a: l.actual, b: l.budget ?? 0 }));
  const historyDesc = review.can.financialsRead
    ? "Same-length periods before this statement, from approved ledger records. Periods without complete records show no bar."
    : "Your role cannot view recorded actuals; only this statement is shown.";
  return (
    <Section
      title="Comparison and variance"
      description="Variance = this statement − comparison. Favourable: revenue or NOI higher, expenses lower."
      actions={
        <form method="get" className="glass flex flex-wrap items-end gap-2 rounded-xl px-2.5 py-1.5" aria-label="Choose comparison">
          <label className="flex items-center gap-1.5 text-[12px] font-medium text-navy-700">
            Compare with
            <select name="compare" defaultValue={c.selected} className="h-8 rounded-lg border border-input bg-white px-2 text-[13px]">
              {c.options.map((o) => <option key={o.kind} value={o.kind}>{o.label}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-[12px] font-medium text-navy-700">
            From
            <input type="month" name="from" defaultValue={c.customFrom?.slice(0, 7) ?? ""} className="h-8 rounded-lg border border-input bg-white px-2 text-[13px]" aria-describedby="from-hint" />
          </label>
          <span id="from-hint" className="sr-only">Only used when choosing a period</span>
          <Button type="submit" size="sm" variant="secondary">Compare</Button>
        </form>
      }
      bodyClassName="space-y-4 p-5"
    >
      {!has ? (
        <p role="status" className="flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2 text-[13px] text-navy-800">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          {c.unavailable ?? "No comparison data."} Variances are not shown rather than compared with zero.
        </p>
      ) : null}
      {review.omitted.count ? (
        <p className="text-[12.5px] text-warning">{review.omitted.count} unmapped line(s) totalling {formatAccounting(review.omitted.total)} are not included until they are mapped.</p>
      ) : null}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border lg:grid-cols-4">
        {[rev!, opex!, noi!].map((s) => (
          <div key={s.key} className="bg-card px-4 py-3">
            <p className="text-[12px] text-muted-foreground">{s.label}</p>
            <p className="tabular text-lg font-semibold text-navy-900">{formatCurrency(s.current)}</p>
            <p className={cn("tabular text-[12px]", s.favourable === true && "text-success", s.favourable === false && "text-danger", s.favourable === null && "text-muted-foreground")}>
              {s.comparison === null ? "No comparison" : `${formatAccounting(s.amount)} (${formatSignedPercent(s.pct)}) vs ${formatCurrency(s.comparison, { compact: true })}`}
              {s.favourable !== null ? <span className="sr-only">{s.favourable ? ", favourable" : ", unfavourable"}</span> : null}
            </p>
          </div>
        ))}
        <div className="bg-card px-4 py-3">
          <p className="text-[12px] text-muted-foreground">NOI margin</p>
          <p className="tabular text-lg font-semibold text-navy-900">{formatPercent(vr.margins.noiMarginCurrent)}</p>
          <p className="tabular text-[12px] text-muted-foreground">
            {vr.margins.noiMarginChange === null ? "No comparison" : `${vr.margins.noiMarginChange >= 0 ? "+" : ""}${(vr.margins.noiMarginChange * 100).toFixed(1)} pp vs ${formatPercent(vr.margins.noiMarginComparison)}`}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {has ? (
          <ComparisonBarChart title="By category" description={`This statement vs ${cmpLabel}`} data={chartData} aLabel="This statement" bLabel={c.selected === "budget" ? "Budget" : "Comparison"} />
        ) : (
          <ComparisonBarChart title="By category" description="This statement (no comparison available)" data={chartData} aLabel="This statement" bLabel="Comparison" />
        )}
        <HistoryChart
          description={historyDesc}
          data={review.history.map((p) => ({ label: p.label, revenue: p.revenue, opex: p.opex, noi: p.noi, isCurrent: p.isCurrent }))}
        />
      </div>
      <div className="overflow-hidden rounded-xl border border-border">
        <StatementTable lines={vr.lines} showBudget={has} showPrior={false} caption={`Statement vs ${cmpLabel}`} actualLabel="This statement" budgetLabel={c.selected === "budget" ? "Budget" : "Comparison"} />
      </div>
      {has ? (
        <div>
          <h3 className="text-[13px] font-semibold text-navy-900">Significant changes</h3>
          <p className="text-[12px] text-muted-foreground">At least {formatPercent(VARIANCE_THRESHOLDS.pct, 0)} and {formatCurrency(VARIANCE_THRESHOLDS.amount)} either way (rule-based).</p>
          {vr.significant.length ? (
            <ul className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
              {vr.significant.map((l) => (
                <li key={l.key} className="flex items-start justify-between gap-3 rounded-lg border border-border px-3 py-2 text-[12.5px]">
                  <span className="text-navy-900">{l.label}</span>
                  <span className={cn("tabular text-right", l.variance!.favourable ? "text-success" : "text-danger")}>
                    {formatAccounting(l.variance!.amount)} ({formatSignedPercent(l.variance!.pct)})
                    <span className="block text-[11px]">{l.variance!.favourable ? "Favourable" : "Unfavourable"}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-[12.5px] text-muted-foreground">No category moved by more than both thresholds.</p>}
        </div>
      ) : null}
      {h.basis === "budget" ? <p className="text-[12px] text-muted-foreground">This is an uploaded budget; the variance shows the budget against the selected comparison.</p> : null}
    </Section>
  );
}

// ---------------------------------------------------------------------------

function CommentarySection({ review }: { review: StatementReview }) {
  const { analysis: a, header: h, can } = review;
  const facts = new Map((a?.facts.facts ?? []).map((f) => [f.id, f]));
  const blocked = h.status !== "approved" && !review.validation.canApprove;
  return (
    <Section
      title="AI commentary"
      description="Written by Claude from the computed figures only; every observation cites the figures it uses and is checked against them"
      actions={<span className="flex items-center gap-2"><AnalysisStatus value={h.analysisStatus} /><Sparkles className="size-4 text-gold-600" aria-hidden /></span>}
      bodyClassName="space-y-4 p-5"
    >
      {h.analysisStatus === "failed" && h.analysisError ? (
        <p role="alert" className="flex items-start gap-2 rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />{h.analysisError}</p>
      ) : null}
      {can.analyze ? (
        blocked ? (
          <p className="text-[13px] text-muted-foreground">Commentary can be generated once the mapping review is complete and there are no blocking validation issues, so it describes reviewed figures.</p>
        ) : (
          <ActionForm action={runAnalysis} submitLabel={a ? "Regenerate commentary" : "Generate commentary"} pendingLabel="Writing commentary…" submitVariant={a ? "outline" : "default"} inlineSuccess className="space-y-2">
            <Hidden name="statement_id" value={h.id} />
            <Hidden name="compare" value={review.comparison.selected} />
            <Hidden name="from" value={review.comparison.customFrom?.slice(0, 7) ?? ""} />
            <p className="text-[12px] text-muted-foreground">
              Uses the comparison selected above ({review.variance.hasComparison ? review.comparison.window?.label : "none available"}). Sent: category totals, variances, margins and line labels with amounts. Not sent: the file, names of people or tenant records.
            </p>
          </ActionForm>
        )
      ) : (
        <p className="text-[13px] text-muted-foreground">Your role can read commentary but not generate it.</p>
      )}

      {a ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
            <StatusBadge label="AI-generated" tone="gold" />
            <span>{a.model} · {new Date(a.generatedAt).toLocaleString("en-US")} · compared with {a.comparison?.label ?? "nothing (no comparison data)"}</span>
            {h.analysisReviewedAt ? <StatusBadge label={`Reviewed by ${h.analysisReviewedBy ?? "a user"}`} tone="success" /> : <StatusBadge label="Not yet reviewed" tone="warning" />}
          </div>
          {review.analysisStale ? (
            <p role="status" className="flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2 text-[13px] text-navy-800"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />The figures have changed since this commentary was written (mapping or extraction changes). Regenerate it before relying on it.</p>
          ) : null}
          <div className="rounded-xl border border-border bg-navy-50/40 px-4 py-3">
            <h3 className="text-[13px] font-semibold text-navy-900">Executive summary</h3>
            <p className="mt-1 text-[13.5px] leading-relaxed text-navy-800">{a.commentary.executive_summary}</p>
            {!a.verification.summaryVerified ? (
              <ul className="mt-2 space-y-0.5 text-[12px] text-warning">{a.verification.summaryProblems.map((p) => <li key={p}>Unverified: {p}</li>)}</ul>
            ) : <p className="mt-2 flex items-center gap-1 text-[12px] text-success"><ShieldCheck className="size-3.5" aria-hidden /> Every figure matches the computed values.</p>}
          </div>
          <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {a.commentary.observations.map((o, i) => {
              const check = a.verification.observations[i];
              return (
                <li key={i} className="space-y-2 rounded-xl border border-border px-4 py-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge label={TOPIC_LABEL[o.topic] ?? o.topic} tone="neutral" dot={false} />
                    <StatusBadge label={`${titleCase(o.materiality)} materiality`} tone={o.materiality === "high" ? "danger" : o.materiality === "medium" ? "warning" : "neutral"} dot={false} />
                    {check?.verified ? <StatusBadge label="Figures verified" tone="success" /> : <StatusBadge label="Check needed" tone="warning" />}
                  </div>
                  <h3 className="text-[13.5px] font-semibold text-navy-900">{o.title}</h3>
                  <div>
                    <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">Observed</p>
                    <p className="text-[13px] text-navy-800">{o.fact}</p>
                  </div>
                  {o.possible_explanations.length ? (
                    <div>
                      <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">Possible explanations, not verified</p>
                      <ul className="list-disc space-y-0.5 pl-5 text-[13px] text-navy-700">{o.possible_explanations.map((e) => <li key={e}>{e}</li>)}</ul>
                    </div>
                  ) : null}
                  <div>
                    <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">Based on</p>
                    <ul className="mt-1 flex flex-wrap gap-1.5">
                      {o.references.map((r, j) => {
                        const f = facts.get(r.ref);
                        const val = f ? (r.period === "comparison" ? f.comparison : f.current) : null;
                        return (
                          <li key={`${r.ref}-${j}`} className="rounded-md border border-border bg-white px-2 py-0.5 text-[11.5px] text-navy-700">
                            {f ? `${f.label}: ${f.unit === "ratio" ? formatPercent(val) : formatAccounting(val)} (${r.period === "comparison" ? a.comparison?.label ?? "comparison" : "this statement"})` : `Unknown reference ${r.ref}`}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                  {check && !check.verified ? <ul className="space-y-0.5 text-[12px] text-warning">{check.problems.map((p) => <li key={p}>{p}</li>)}</ul> : null}
                </li>
              );
            })}
          </ul>
          {a.commentary.data_limitations.length ? (
            <div>
              <h3 className="text-[13px] font-semibold text-navy-900">Data limitations</h3>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[12.5px] text-navy-700">{a.commentary.data_limitations.map((d) => <li key={d}>{d}</li>)}</ul>
            </div>
          ) : null}
          {can.analyze && !h.analysisReviewedAt ? (
            <ActionForm action={markAnalysisReviewed} submitLabel="Mark commentary as reviewed" submitVariant="outline" inlineSuccess className="space-y-2">
              <Hidden name="statement_id" value={h.id} />
              <p className="text-[12px] text-muted-foreground">Confirm you have read the commentary against the figures. It remains AI-generated and is labelled as such.</p>
            </ActionForm>
          ) : null}
        </div>
      ) : (
        <EmptyState icon={Sparkles} title="No commentary yet" description="Nothing on this page has been written by AI yet. The checks, variances and charts above are calculated, not AI." className="py-6" />
      )}
    </Section>
  );
}

// ---------------------------------------------------------------------------

function ApprovalSection({ review }: { review: StatementReview }) {
  const { header: h, validation: v, can, conflicts } = review;
  if (h.status === "approved") {
    const target = h.postingTarget === "ledger"
      ? `Posted to the ledger as source "statement upload"${h.replacedRecordCount ? `, replacing ${h.replacedRecordCount} earlier record(s)` : ""}. The figures now appear in Asset Management, Portfolio Management and the Portfolio Overview, each linked to this statement and its file.`
      : h.postingTarget === "budget_draft"
        ? "Created a draft budget version from this upload. It becomes the budget of record only after approval in the budget workflow."
        : "Approved as a statement of record. The figures were not posted month by month (no complete monthly breakdown).";
    return (
      <Section title="Approved" actions={<CheckCircle2 className="size-4 text-success" aria-hidden />} bodyClassName="space-y-2 px-5 py-4 text-[13px] text-navy-800">
        <p>Approved by {h.approvedBy ?? "a user"} on {h.approvedAt ? new Date(h.approvedAt).toLocaleString("en-US") : ""}.</p>
        <p>{target}</p>
        <p><Link href={`/asset-management/${h.propertyId}`} className="font-medium text-navy-700 underline-offset-2 hover:underline">Open {h.propertyName} in Asset Management</Link></p>
      </Section>
    );
  }
  if (h.status === "discarded") {
    return <Section title="Discarded" bodyClassName="px-5 py-4 text-[13px] text-muted-foreground"><p>This statement was discarded. Nothing was posted.</p></Section>;
  }
  if (h.status !== "processed") return null;

  const postPerm = h.basis === "actual" ? can.financialsWrite : can.budgetsWrite;
  const months = monthsInPeriod(h.periodStart, h.periodEnd);
  const posted = review.lines.filter((l) => l.rowType === "line" && l.mappingStatus !== "excluded" && l.glAccountId);
  const accountsCount = new Set(posted.map((l) => l.glAccountId).filter(Boolean)).size;
  const multiMonthIncomplete = months > 1 && v.issues.some((i) => i.code === "no_monthly_breakdown");
  const plan = h.basis === "actual"
    ? multiMonthIncomplete
      ? "Keep the figures with the statement as a statement of record (no complete monthly breakdown to post)."
      : `Post ${accountsCount} account(s) × ${months} month(s) to the ledger for ${h.propertyName}, linked to this statement.`
    : months === 12 && !multiMonthIncomplete
      ? "Create a new draft budget version for the fiscal year. It still needs approval in the budget workflow."
      : "Keep the budget with the statement for comparison (a draft budget needs a full year with monthly amounts).";

  return (
    <Section title="Approve and save" description="Approval writes the reviewed figures. It is recorded in the audit history." actions={<ShieldCheck className="size-4 text-navy-500" aria-hidden />} bodyClassName="space-y-4 px-5 py-4">
      <p className="text-[13px] text-navy-800"><span className="font-medium">On approval:</span> {plan}</p>
      {conflicts && conflicts.length ? (
        <div className="space-y-2">
          <p className="flex items-start gap-2 text-[13px] text-navy-800">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            <span>
              The ledger already holds {conflicts.length} account-month(s) for {h.propertyName} in this statement&apos;s months
              {conflicts.some((c) => c.newAmount === null) ? `, including ${conflicts.filter((c) => c.newAmount === null).length} on accounts this statement does not use` : ""}.
              Nothing is overwritten unless you choose to replace them. Replacing removes all of them, so the ledger for these months equals the approved statement.
            </span>
          </p>
          <div className="max-h-[260px] overflow-auto rounded-xl border border-border">
            <table className="tabular w-full text-[12.5px]">
              <caption className="sr-only">Existing ledger records that would be replaced</caption>
              <thead className="sticky top-0 bg-navy-50 text-[11px] font-semibold tracking-wide text-navy-600 uppercase">
                <tr><th scope="col" className="px-3 py-2 text-left">Account</th><th scope="col" className="px-3 py-2 text-left">Month</th><th scope="col" className="px-3 py-2 text-right">Existing</th><th scope="col" className="px-3 py-2 text-left">Source</th><th scope="col" className="px-3 py-2 text-right">This statement</th></tr>
              </thead>
              <tbody>
                {conflicts.map((c) => (
                  <tr key={`${c.glAccountId}-${c.period}`} className="border-t border-border/60">
                    <td className="px-3 py-1.5">{c.accountLabel}</td>
                    <td className="px-3 py-1.5">{formatDate(c.period)}</td>
                    <td className="px-3 py-1.5 text-right">{formatAccounting(c.existingAmount, { cents: true })}{c.existingCount > 1 ? ` (${c.existingCount} records)` : ""}</td>
                    <td className="px-3 py-1.5">{c.sources.map((s) => titleCase(s)).join(", ")}</td>
                    <td className="px-3 py-1.5 text-right">{c.newAmount === null ? <span className="text-warning">Not on statement (removed)</span> : formatAccounting(c.newAmount, { cents: true })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : review.lines.some((l) => l.rowType === "line" && (l.mappingStatus === "suggested" || l.mappingStatus === "needs_review")) ? (
        <p className="text-[12.5px] text-muted-foreground">Existing ledger records for these accounts and months are checked once every line has been reviewed.</p>
      ) : review.conflictsHidden ? (
        <p className="text-[12.5px] text-muted-foreground">Your role cannot view ledger records, so existing records cannot be listed here. Approval still refuses to overwrite them.</p>
      ) : h.basis === "actual" ? (
        <p className="text-[12.5px] text-success">No existing ledger records for these accounts and months.</p>
      ) : null}

      {!can.write || !postPerm ? (
        <p className="text-[13px] text-muted-foreground">Your role cannot approve this statement{!postPerm ? ` (it needs permission to ${h.basis === "actual" ? "post financial records" : "edit budgets"})` : ""}.</p>
      ) : !v.canApprove ? (
        <p className="flex items-start gap-2 text-[13px] text-danger"><CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />Resolve the {v.counts.errors} blocking validation issue(s) above before approving.</p>
      ) : (
        <ActionForm action={approveStatement} submitLabel="Approve and save" pendingLabel="Approving…" inlineSuccess>
          <Hidden name="statement_id" value={h.id} />
          {conflicts && conflicts.length ? (
            <CheckboxField name="replace_existing" label={`Replace the ${conflicts.length} existing account-month record set(s) listed above`} hint="All listed records are deleted (each deletion is in the audit history) and the statement is posted in their place. Leave unticked to keep them." />
          ) : null}
          {v.counts.warnings ? (
            <CheckboxField name="acknowledge_warnings" label={`I have reviewed the ${v.counts.warnings} warning(s) and the figures are correct`} />
          ) : null}
        </ActionForm>
      )}
    </Section>
  );
}
