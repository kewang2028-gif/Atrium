import { AlertTriangle, ArrowRight, FileSpreadsheet, FileText, ListChecks, UploadCloud } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AssetClassBadge } from "@/components/data/badges";
import { StatementTable } from "@/components/data/statement-table";
import { EmptyState, PageSkeleton } from "@/components/feedback/states";
import { PageHeader, Section } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { todayIso } from "@/lib/data/db";
import { getStatementCenter, UPLOAD_STATUSES, VARIANCE_THRESHOLDS } from "@/lib/data/statements";
import { addMonths, toPeriod } from "@/lib/finance/periods";
import { formatAccounting, formatCurrency, formatDate, formatPercent, formatSignedPercent, titleCase } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AiStatusNotice, AiStatusSkeleton } from "./_components/ai-status";
import { AnalysisStatus, StatementStatus } from "./_components/status";
import { UploadForm } from "./_components/upload-form";

export const metadata: Metadata = { title: "AI Operating Statement Analysis" };

type Props = PageProps<"/ai-analysis">;

export default function AiAnalysisPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AiAnalysisView searchParams={searchParams} />
    </Suspense>
  );
}

const STATUS_LABEL: Record<string, string> = {
  pending: "Uploaded", processing: "Extracting", processed: "In review", failed: "Extraction failed", approved: "Approved", discarded: "Discarded",
};

const WORKFLOW = ["Upload", "Extract", "Review mappings", "Validate", "Compare", "AI analysis", "Approve"];

async function AiAnalysisView({ searchParams }: Pick<Props, "searchParams">) {
  const center = await getStatementCenter(await searchParams);
  const { canRead, canUpload, properties, filters, uploads, generated, detail } = center;
  const defaultMonth = addMonths(toPeriod((await todayIso()).slice(0, 7))!, -1).slice(0, 7);
  const noi = detail?.lines.find((l) => l.key === "noi");
  const revenue = detail?.lines.find((l) => l.key === "total_revenue");
  const opex = detail?.lines.find((l) => l.key === "total_opex");

  return (
    <div className="space-y-5">
      <PageHeader description="Upload operating statements, let Claude read them, review the mapped figures, compare them with prior periods or the budget and approve them into the ledger. Nothing is saved to the ledger until a person approves it." />

      <ol className="flex flex-wrap items-center gap-1.5 text-[12px] text-navy-600" aria-label="Workflow">
        {WORKFLOW.map((step, i) => (
          <li key={step} className="flex items-center gap-1.5">
            <span className="rounded-full border border-border bg-white px-2 py-0.5 font-medium text-navy-800"><span className="tabular text-navy-500">{i + 1}</span> {step}</span>
            {i < WORKFLOW.length - 1 ? <ArrowRight className="size-3 text-navy-400" aria-hidden /> : null}
          </li>
        ))}
      </ol>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Section title="Upload a statement" description="Monthly, quarterly or annual; actuals or budget" actions={<UploadCloud className="size-4 text-navy-500" aria-hidden />} bodyClassName="p-5">
          {canUpload ? (
            <UploadForm properties={properties.map((p) => ({ id: p.id, name: p.name, code: p.code, assetClass: p.assetClass }))} defaultMonth={defaultMonth} />
          ) : (
            <EmptyState title="Upload is not available to your role" description="Uploading statements requires permission to edit operating statements and documents." className="py-6" />
          )}
        </Section>
        <div className="space-y-4 xl:col-span-2">
          <Suspense fallback={<AiStatusSkeleton />}>
            <AiStatusNotice />
          </Suspense>
          <Section title="How figures are handled" bodyClassName="grid grid-cols-1 gap-x-6 gap-y-2 px-5 py-4 text-[12.5px] text-navy-700 sm:grid-cols-2">
            <p><span className="font-medium text-navy-900">Stored privately.</span> Files go to your organization&apos;s private document storage; the same file cannot be uploaded twice.</p>
            <p><span className="font-medium text-navy-900">Read on the server.</span> The file is sent to the Claude API from the server only. Contact details in spreadsheets are removed first.</p>
            <p><span className="font-medium text-navy-900">Originals kept.</span> Every row keeps its original label and value. Totals are kept for reconciliation, never posted.</p>
            <p><span className="font-medium text-navy-900">Human approval.</span> Mappings are suggestions until reviewed. Approval never overwrites existing ledger records unless you choose to replace them.</p>
          </Section>
        </div>
      </div>

      <Section title="Upload history" description="Uploaded statements, newest first">
        <form method="get" className="glass m-3 flex flex-wrap items-end gap-2 rounded-xl px-3 py-2" role="search" aria-label="Filter uploads">
          <label className="flex flex-col gap-1 text-[11.5px] font-medium text-navy-700">
            Property
            <select name="property" defaultValue={filters.property} className="h-8 rounded-lg border border-input bg-white px-2 text-[13px]">
              <option value="">All properties</option>
              {properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[11.5px] font-medium text-navy-700">
            Period includes
            <input type="month" name="month" defaultValue={filters.month} className="h-8 rounded-lg border border-input bg-white px-2 text-[13px]" />
          </label>
          <label className="flex flex-col gap-1 text-[11.5px] font-medium text-navy-700">
            Status
            <select name="status" defaultValue={filters.status} className="h-8 rounded-lg border border-input bg-white px-2 text-[13px]">
              <option value="">Any status</option>
              {UPLOAD_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          </label>
          <Button type="submit" size="sm" variant="secondary">Apply</Button>
          {filters.property || filters.month || filters.status ? <Button asChild size="sm" variant="ghost"><Link href="/ai-analysis">Clear</Link></Button> : null}
        </form>
        {!canRead ? (
          <EmptyState title="Operating statements are hidden" description="Your role does not include access to operating statements. Ask an administrator if you need them." />
        ) : uploads.length ? (
          <div className="relative overflow-x-auto">
            <table className="tabular w-full text-[13px] whitespace-nowrap">
              <caption className="sr-only">Uploaded operating statements</caption>
              <thead className="bg-navy-50/70 text-left text-[11px] font-semibold tracking-wide text-navy-600 uppercase">
                <tr>
                  <th scope="col" className="px-5 py-2.5">Property</th><th scope="col" className="px-3 py-2.5">File</th>
                  <th scope="col" className="px-3 py-2.5">Period</th><th scope="col" className="px-3 py-2.5">Figures</th>
                  <th scope="col" className="px-3 py-2.5">Status</th><th scope="col" className="px-3 py-2.5">AI analysis</th>
                  <th scope="col" className="px-3 py-2.5">Uploaded</th><th scope="col" className="px-3 py-2.5"><span className="sr-only">Open</span></th>
                </tr>
              </thead>
              <tbody>
                {uploads.map((s) => (
                  <tr key={s.id} className="border-t border-border/60">
                    <td className="px-5 py-2.5"><span className="flex items-center gap-2"><AssetClassBadge assetClass={s.assetClass} compact className="px-1" /><span className="font-medium text-navy-900">{s.propertyName}</span></span></td>
                    <td className="px-3 py-2.5 text-navy-700">
                      <span className="inline-flex max-w-[240px] items-center gap-1.5" title={s.fileName ?? undefined}>
                        {s.fileName?.toLowerCase().endsWith(".pdf") ? <FileText className="size-3.5 shrink-0 text-navy-500" aria-hidden /> : <FileSpreadsheet className="size-3.5 shrink-0 text-navy-500" aria-hidden />}
                        <span className="truncate">{s.fileName ?? "—"}</span>
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-navy-700">{titleCase(s.statementType)} · {formatDate(s.periodStart)} – {formatDate(s.periodEnd)}</td>
                    <td className="px-3 py-2.5 text-navy-700">{s.basis === "budget" ? "Budget" : "Actuals"}</td>
                    <td className="px-3 py-2.5"><StatementStatus value={s.status} /></td>
                    <td className="px-3 py-2.5"><AnalysisStatus value={s.analysisStatus} /></td>
                    <td className="px-3 py-2.5 text-navy-700">{formatDate(s.createdAt.slice(0, 10))}{s.uploadedBy ? <span className="text-muted-foreground"> · {s.uploadedBy}</span> : null}</td>
                    <td className="px-3 py-2.5 text-right"><Link href={`/ai-analysis/${s.id}`} className="text-[12px] font-medium text-navy-700 underline-offset-2 hover:underline">Open<span className="sr-only"> {s.fileName}</span></Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No uploaded statements" description={filters.property || filters.month || filters.status ? "No uploads match these filters." : "Upload a PDF, Excel or CSV operating statement to start."} />
        )}
      </Section>

      <Section title="Statements from recorded actuals" description="Generated from the ledger, compared with the approved budget. No AI is involved.">
        {generated.length ? (
          <div className="relative overflow-x-auto">
            <table className="tabular w-full text-[13px] whitespace-nowrap">
              <caption className="sr-only">Statements generated from recorded actuals</caption>
              <thead className="bg-navy-50/70 text-left text-[11px] font-semibold tracking-wide text-navy-600 uppercase">
                <tr><th scope="col" className="px-5 py-2.5">Property</th><th scope="col" className="px-3 py-2.5">Statement</th><th scope="col" className="px-3 py-2.5">Period</th><th scope="col" className="px-3 py-2.5"><span className="sr-only">Open</span></th></tr>
              </thead>
              <tbody>
                {generated.map((s) => {
                  const selected = detail?.statement.id === s.id;
                  return (
                    <tr key={s.id} className={cn("border-t border-border/60", selected && "bg-navy-50/60")}>
                      <td className="px-5 py-2.5"><span className="flex items-center gap-2"><AssetClassBadge assetClass={s.assetClass} compact className="px-1" /><span className="font-medium text-navy-900">{s.propertyName}</span></span></td>
                      <td className="px-3 py-2.5 text-navy-700">{titleCase(s.statementType)} statement</td>
                      <td className="px-3 py-2.5 text-navy-700">{formatDate(s.periodStart)} – {formatDate(s.periodEnd)}</td>
                      <td className="px-3 py-2.5 text-right">{selected ? <span className="text-[12px] font-medium text-navy-500">Viewing</span> : <Link href={`/ai-analysis?statement=${s.id}`} scroll={false} className="text-[12px] font-medium text-navy-700 underline-offset-2 hover:underline">View</Link>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : canRead ? (
          <EmptyState title="No generated statements" description="Statements generated from recorded actuals appear here." />
        ) : (
          <EmptyState title="Operating statements are hidden" description="Your role does not include access to operating statements." />
        )}
      </Section>

      {detail ? (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <Section title={`${detail.statement.propertyName} · operating statement`} description={`${formatDate(detail.statement.periodStart)} – ${formatDate(detail.statement.periodEnd)} · from recorded actuals${detail.hasBudget ? " vs approved budget" : ""}`} className="xl:col-span-2">
            <StatementTable lines={detail.lines} showBudget={detail.hasBudget} showPrior={false} caption="Operating statement" />
          </Section>
          <div className="space-y-4">
            <Section title="Summary" bodyClassName="grid grid-cols-2 gap-px bg-border">
              <Stat label="NOI actual" value={formatCurrency(noi?.actual, { compact: true })} />
              <Stat label="NOI budget" value={formatCurrency(noi?.budget, { compact: true })} />
              <Stat label="NOI variance" value={formatSignedPercent(noi?.variance?.pct ?? null)} tone={noi?.variance?.favourable === true ? "good" : noi?.variance?.favourable === false ? "bad" : undefined} />
              <Stat label="Expense ratio" value={formatPercent(revenue?.actual ? (opex?.actual ?? 0) / revenue.actual : null)} />
            </Section>
            <Section title="Variance check" description={`Rule-based: unfavourable by at least ${formatPercent(VARIANCE_THRESHOLDS.pct, 0)} and ${formatCurrency(VARIANCE_THRESHOLDS.amount)}`} actions={<ListChecks className="size-4 text-navy-500" aria-hidden />}>
              {!detail.hasBudget ? (
                <p className="px-5 py-4 text-[13px] text-muted-foreground">No approved budget covers this period, so variances cannot be checked.</p>
              ) : detail.flagged.length === 0 ? (
                <EmptyState title="No lines exceed the threshold" className="py-8" />
              ) : (
                <ul className="divide-y divide-border">
                  {detail.flagged.map((l) => (
                    <li key={l.key} className="flex items-start gap-3 px-5 py-3">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-medium text-navy-900">{l.label}</p>
                        <p className="tabular text-[12px] text-muted-foreground">{l.varianceKind === "revenue" ? "Below" : "Over"} budget by {formatAccounting(Math.abs(l.variance!.amount))} ({formatSignedPercent(l.variance!.pct)})</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <p className="border-t border-border px-5 py-2.5 text-[11.5px] text-muted-foreground">This deterministic check is not AI.</p>
            </Section>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" }) {
  return (
    <div className="bg-card px-5 py-3.5">
      <p className="text-[12px] text-muted-foreground">{label}</p>
      <p className={cn("tabular mt-0.5 text-lg font-semibold text-navy-900", tone === "good" && "text-success", tone === "bad" && "text-danger")}>{value}</p>
    </div>
  );
}
