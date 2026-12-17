import { ArrowLeft, Mail, Phone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DomainStatus, StatusBadge } from "@/components/data/badges";
import { DataNote } from "@/components/data/financial-cells";
import { PageSkeleton } from "@/components/feedback/states";
import { Section } from "@/components/layout/page-header";
import { requireOrgSession } from "@/lib/auth/session";
import { getTenantDetail } from "@/lib/data/operations";
import { formatCurrency, formatDate, formatMonthLong, formatPercent, formatSF, titleCase } from "@/lib/format";
import { TenantFormDialog } from "../../_components/pm-forms";

export const metadata: Metadata = { title: "Tenant" };

type Props = PageProps<"/property-management/tenants/[tenantId]">;

export default function TenantPage({ params }: Props) {
  return (
    <div className="space-y-5">
      <Link href="/property-management?tab=tenants" className="inline-flex items-center gap-1 text-[12.5px] text-navy-600 hover:text-navy-900">
        <ArrowLeft className="size-3.5" aria-hidden /> Tenants
      </Link>
      <Suspense fallback={<PageSkeleton />}>
        <TenantDetail params={params} />
      </Suspense>
    </div>
  );
}

const STATUS = { current: ["Current tenant", "success"], future: ["Future tenant", "info"], former: ["Former tenant", "neutral"], no_lease: ["No lease", "warning"] } as const;

async function TenantDetail({ params }: Pick<Props, "params">) {
  const [{ tenantId }, session] = await Promise.all([params, requireOrgSession()]);
  const perms = session.active.permissions as readonly string[];
  const d = await getTenantDetail(tenantId, (p) => perms.includes(p));
  const t = d.tenant;
  const billed = d.receivables.reduce((s, r) => s + Math.round(r.billed * 100), 0) / 100;
  const collected = d.receivables.reduce((s, r) => s + Math.round(r.collected * 100), 0) / 100;
  const leaseNo = new Map(d.leases.map((l) => [l.id, l.leaseNumber]));

  return (
    <>
      <header className="surface flex flex-wrap items-start justify-between gap-4 px-5 py-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge label={STATUS[d.status][0]} tone={STATUS[d.status][1]} />
            <span className="text-[12px] text-muted-foreground">{titleCase(t.tenantType)}{t.industry ? ` · ${t.industry}` : ""}</span>
          </div>
          <h2 className="text-[22px] leading-tight font-semibold tracking-tight text-navy-900">{t.displayName}</h2>
          {t.legalName && t.legalName !== t.displayName ? <p className="text-[13px] text-muted-foreground">{t.legalName}</p> : null}
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-navy-700">
            {[t.contactFirstName, t.contactLastName].some(Boolean) ? <span>{[t.contactFirstName, t.contactLastName].filter(Boolean).join(" ")}</span> : null}
            {t.email ? <a className="inline-flex items-center gap-1 hover:underline" href={`mailto:${t.email}`}><Mail className="size-3.5" aria-hidden />{t.email}</a> : null}
            {t.phone ? <a className="inline-flex items-center gap-1 hover:underline" href={`tel:${t.phone}`}><Phone className="size-3.5" aria-hidden />{t.phone}</a> : null}
          </div>
        </div>
        <TenantFormDialog tenant={t} />
      </header>

      {t.notes ? <p className="surface px-5 py-3 text-[13px] whitespace-pre-line text-navy-800">{t.notes}</p> : null}

      <Section title="Lease history" description={`${d.leases.length} lease${d.leases.length === 1 ? "" : "s"}, newest first`}>
        {perms.includes("leasing.read") ? (
          d.leases.length ? (
            <div className="overflow-x-auto">
              <table className="tabular w-full min-w-[720px] text-[13px]">
                <thead className="bg-navy-50/70 text-[11px] font-semibold tracking-wide text-navy-600 uppercase">
                  <tr>
                    <th className="px-5 py-2 text-left">Lease</th>
                    <th className="px-3 py-2 text-left">Property / space</th>
                    <th className="px-3 py-2 text-left">Term</th>
                    <th className="px-3 py-2 text-right">Base rent</th>
                    <th className="px-3 py-2 text-right">Current rent</th>
                    <th className="px-3 py-2 text-right">Deposit</th>
                    <th className="px-5 py-2 text-left">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {d.leases.map((l) => (
                    <tr key={l.id}>
                      <td className="px-5 py-2">{l.leaseNumber}{l.isRenewal ? <span className="block text-[11px] text-muted-foreground">Renewal</span> : null}</td>
                      <td className="px-3 py-2">
                        <Link className="hover:underline" href={`/property-management?tab=leases&property=${l.propertyId}`}>{l.propertyName}</Link>
                        <span className="block text-[12px] text-muted-foreground">{l.unitNumbers}{l.tenantType === "commercial" ? ` · ${formatSF(l.rentableSf)}` : ""}</span>
                      </td>
                      <td className="px-3 py-2">{formatDate(l.startDate)} – {l.status === "month_to_month" ? "MTM" : formatDate(l.endDate)}{l.moveOutDate ? <span className="block text-[11px] text-muted-foreground">Moved out {formatDate(l.moveOutDate)}</span> : null}</td>
                      <td className="px-3 py-2 text-right">{formatCurrency(l.baseRentMonthly)}{l.escalationPct ? <span className="block text-[11px] text-muted-foreground">+{l.escalationPct}%/yr</span> : null}</td>
                      <td className="px-3 py-2 text-right">{l.currentRent === null ? "—" : formatCurrency(l.currentRent)}</td>
                      <td className="px-3 py-2 text-right">{formatCurrency(l.securityDeposit)}</td>
                      <td className="px-5 py-2"><DomainStatus value={l.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="px-5 py-4 text-[13px] text-muted-foreground">No leases recorded for this tenant.</p>
        ) : <p className="px-5 py-4 text-[13px] text-muted-foreground">Your role cannot view lease records.</p>}
      </Section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {perms.includes("financials.read") ? (
          <Section title="Rent billed vs collected" description={d.receivables.length ? `Contractual rent billed and amounts received · collection rate ${formatPercent(billed ? collected / billed : null)}` : undefined}>
            {d.receivables.length ? (
              <>
                <table className="tabular w-full text-[13px]">
                  <thead className="bg-navy-50/70 text-[11px] font-semibold tracking-wide text-navy-600 uppercase">
                    <tr><th className="px-5 py-2 text-left">Month</th><th className="px-3 py-2 text-left">Lease</th><th className="px-3 py-2 text-right">Billed</th><th className="px-3 py-2 text-right">Collected</th><th className="px-5 py-2 text-right">Outstanding</th></tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {d.receivables.map((r) => (
                      <tr key={`${r.leaseId}-${r.period}`}>
                        <td className="px-5 py-2">{formatMonthLong(r.period)}</td>
                        <td className="px-3 py-2 text-muted-foreground">{leaseNo.get(r.leaseId)}</td>
                        <td className="px-3 py-2 text-right">{formatCurrency(r.billed, { cents: true })}</td>
                        <td className="px-3 py-2 text-right">{formatCurrency(r.collected, { cents: true })}</td>
                        <td className={`px-5 py-2 text-right ${r.billed > r.collected ? "font-medium text-danger" : ""}`}>{formatCurrency(Math.max(0, r.billed - r.collected), { cents: true })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <DataNote className="border-t border-border px-5 py-2">Contract rent is what the lease requires; collected rent is what was received.</DataNote>
              </>
            ) : <p className="px-5 py-4 text-[13px] text-muted-foreground">No rent receivables recorded.</p>}
          </Section>
        ) : null}
        {perms.includes("operations.read") ? (
          <Section title="Maintenance requests" description={`${d.requests.length} request${d.requests.length === 1 ? "" : "s"} linked to this tenant`}>
            {d.requests.length ? (
              <ul className="divide-y divide-border/70">
                {d.requests.slice(0, 15).map((w) => (
                  <li key={w.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-navy-900">{w.title}</p>
                      <p className="text-[12px] text-muted-foreground">{w.requestNumber} · {w.propertyName}{w.unitNumber ? ` · ${w.unitNumber}` : ""} · {formatDate(w.reportedAt)}</p>
                    </div>
                    <div className="flex shrink-0 gap-1.5"><DomainStatus value={w.priority} /><DomainStatus value={w.status} /></div>
                  </li>
                ))}
              </ul>
            ) : <p className="px-5 py-4 text-[13px] text-muted-foreground">No maintenance requests linked to this tenant.</p>}
          </Section>
        ) : null}
      </div>
    </>
  );
}
