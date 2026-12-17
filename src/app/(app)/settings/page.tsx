import { Check, Database, History, KeyRound, Minus, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { StatusBadge } from "@/components/data/badges";
import { AuditList } from "@/components/data/audit-list";
import { PageSkeleton } from "@/components/feedback/states";
import { PageHeader, Section } from "@/components/layout/page-header";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { loadAuditEntries } from "@/lib/data/assets";
import { getSettings } from "@/lib/data/settings";
import { formatNumber } from "@/lib/format";
import { AccountSecurity } from "./account-security";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SettingsView />
    </Suspense>
  );
}

async function SettingsView() {
  const data = await getSettings();
  const audit = data.canAudit ? await loadAuditEntries({ limit: 100 }) : [];
  const modules = [...new Set(data.permissions.map((p) => p.module))];
  const o = data.organization;

  return (
    <div className="space-y-5">
      <PageHeader description="Organization profile, members, roles and the change history. Accounts are created by invitation (public sign-up is off); member invitations and role editing in the app are planned for a later phase." />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Section title="Organization" bodyClassName="px-5 py-4" className="xl:col-span-2" actions={o.isSample ? <StatusBadge label="Fictional sample organization" tone="gold" /> : undefined}>
          <dl className="grid grid-cols-1 gap-x-8 gap-y-4 text-[13px] sm:grid-cols-2">
            <Field label="Name" value={o.name} />
            <Field label="Legal name" value={o.legalName ?? "—"} />
            <Field label="Slug" value={o.slug} mono />
            <Field label="Base currency" value={o.baseCurrency} />
            <Field label="Fiscal year starts" value={new Date(Date.UTC(2026, o.fiscalYearStartMonth - 1, 1)).toLocaleString("en-US", { month: "long", timeZone: "UTC" })} />
            <Field label="Time zone" value={o.timezone} />
          </dl>
          <div className="tabular mt-5 grid grid-cols-2 gap-3 border-t border-border pt-4 text-[13px] sm:grid-cols-5">
            <Count label="Portfolios" value={data.counts.portfolios} />
            <Count label="Properties" value={data.counts.properties} />
            <Count label="Units & suites" value={data.counts.units} />
            <Count label="Leases" value={data.counts.leases} />
            <Count label="Vendors" value={data.counts.vendors} />
          </div>
        </Section>
        <Section title="Data connection" actions={<Database className="size-4 text-navy-500" aria-hidden />} bodyClassName="space-y-3 px-5 py-4 text-[13px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">Supabase</span>
            {data.connection.configured ? <StatusBadge label="Connected" tone="success" /> : <StatusBadge label="Not configured" tone="warning" />}
          </div>
          {data.connection.host ? (
            <div className="flex items-center justify-between gap-2"><span className="text-muted-foreground">Project host</span><span className="truncate font-mono text-[12px]">{data.connection.host}</span></div>
          ) : null}
          <p className="rounded-lg bg-muted px-3 py-2 text-[12px] text-muted-foreground">
            All pages read from and write to this database. Access is enforced by Row Level Security for your role; sample organizations are labelled as fictional.
          </p>
        </Section>
      </div>

      <Section title="Your account" description="Password and sessions for your sign-in. They apply to every organization you belong to." actions={<KeyRound className="size-4 text-navy-500" aria-hidden />} bodyClassName="px-5 py-4">
        <AccountSecurity email={data.members.find((m) => m.isYou)?.email ?? ""} />
      </Section>

      <Section title="Members" description={`${data.members.length} people with access to this organization`}>
        <ul className="divide-y divide-border">
          {data.members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <Avatar className="size-8"><AvatarFallback className="bg-navy-50 text-[11px] font-semibold text-navy-700">{m.fullName.split(" ").map((s) => s[0]).join("").slice(0, 2)}</AvatarFallback></Avatar>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-navy-900">{m.fullName}{m.isYou ? <span className="ml-1.5 text-[11px] text-muted-foreground">(you)</span> : null}</p>
                <p className="truncate text-[12px] text-muted-foreground">{[m.title, m.email].filter(Boolean).join(" · ")}</p>
              </div>
              {m.status !== "active" ? <StatusBadge label={m.status} tone="warning" /> : null}
              <StatusBadge label={m.roleName} tone="info" dot={false} />
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Roles and permissions" description="Read from the database. Enforced by Row Level Security and re-checked by every server action." actions={<ShieldCheck className="size-4 text-navy-500" aria-hidden />}>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[900px] text-[12.5px]">
            <thead>
              <tr className="border-b border-border bg-navy-50/70">
                <th scope="col" className="sticky left-0 bg-navy-50 px-5 py-2.5 text-left text-[11px] font-semibold tracking-wide text-navy-600 uppercase">Permission</th>
                {data.roles.map((r) => <th key={r.key} scope="col" className="px-2 py-2.5 text-center text-[11px] font-semibold text-navy-700" title={r.description}>{r.name}</th>)}
              </tr>
            </thead>
            <tbody>
              {modules.map((mod) => (
                <ModuleRows key={mod} module={mod} data={data} />
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {data.canAudit ? (
        <Section title="Change history" description="The 100 most recent changes across the organization" actions={<History className="size-4 text-navy-500" aria-hidden />}>
          <AuditList entries={audit} />
        </Section>
      ) : null}
    </div>
  );
}

function ModuleRows({ module, data }: { module: string; data: Awaited<ReturnType<typeof getSettings>> }) {
  const perms = data.permissions.filter((p) => p.module === module);
  return (
    <>
      <tr><th colSpan={data.roles.length + 1} scope="colgroup" className="bg-muted/40 px-5 py-1.5 text-left text-[11px] font-semibold tracking-wide text-navy-500 uppercase">{module}</th></tr>
      {perms.map((p) => (
        <tr key={p.code} className="border-b border-border/60">
          <th scope="row" className="sticky left-0 bg-card px-5 py-2 text-left font-normal">
            <span className="font-mono text-[11.5px] text-navy-900">{p.code}</span>
            <span className="ml-2 text-muted-foreground">{p.description}</span>
          </th>
          {data.roles.map((r) => (
            <td key={r.key} className="px-2 py-2 text-center">
              {r.permissions.includes(p.code) ? (
                <><Check className="mx-auto size-4 text-success" aria-hidden /><span className="sr-only">Granted</span></>
              ) : (
                <><Minus className="mx-auto size-3.5 text-navy-100" aria-hidden /><span className="sr-only">Not granted</span></>
              )}
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

function Field({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{label}</dt>
      <dd className={mono ? "mt-0.5 font-mono text-[12.5px] text-navy-900" : "mt-0.5 font-medium text-navy-900"}>{value}</dd>
    </div>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <p className="text-[12px] text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold text-navy-900">{formatNumber(value)}</p>
    </div>
  );
}
