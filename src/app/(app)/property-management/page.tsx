import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState, PageSkeleton } from "@/components/feedback/states";
import { PageHeader } from "@/components/layout/page-header";
import { loadMembers } from "@/lib/data/assets";
import { loadUnits } from "@/lib/data/core";
import {
  getLeaseList, getPmContext, getPmProperties, getTenantList, getUnitList, getVendorList, loadMaintenance, loadTenants, loadVendorOptions,
  type PmTab,
} from "@/lib/data/operations";
import { leasePage, tenantPage, unitPage, workOrderPage } from "@/lib/data/pm-lists";
import { daysBetween } from "@/lib/finance/periods";
import { cn } from "@/lib/utils";
import { LeasesTable, PmPropertiesTable, TenantsTable, UnitsTable, VendorsTable, WorkOrdersTable } from "./_components/pm-tables";
import { PropertyPicker } from "./_components/property-picker";

export const metadata: Metadata = { title: "Property Management" };

type Props = PageProps<"/property-management">;

const TABS: Array<{ id: PmTab; label: string; permission: string | null }> = [
  { id: "properties", label: "Properties", permission: null },
  { id: "tenants", label: "Tenants", permission: "tenants.read" },
  { id: "units", label: "Units & suites", permission: null },
  { id: "leases", label: "Leases", permission: "leasing.read" },
  { id: "maintenance", label: "Maintenance", permission: "operations.read" },
  { id: "vendors", label: "Vendors", permission: "vendors.read" },
];

export default function PropertyManagementPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PropertyManagementView searchParams={searchParams} />
    </Suspense>
  );
}

async function PropertyManagementView({ searchParams }: Pick<Props, "searchParams">) {
  const params = await searchParams;
  const ctx = await getPmContext(params);
  const tabs = TABS.filter((t) => t.permission === null || ctx.can(t.permission));
  const tab = tabs.some((t) => t.id === ctx.tab) ? ctx.tab : "properties";
  const href = (id: PmTab) => {
    const p = new URLSearchParams();
    if (id !== "properties") p.set("tab", id);
    if (ctx.property) p.set("property", ctx.property.id);
    return `/property-management${p.size ? `?${p}` : ""}`;
  };
  const scope = params.scope === "all" ? "all" : "current";

  return (
    <div className="space-y-5">
      <PageHeader description="Day-to-day operations: tenants, units and suites, leases, work orders and vendors. Changes are saved to the database and recorded in the audit history." />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Property management sections" className="glass flex gap-1 overflow-x-auto rounded-xl p-1">
          {tabs.map((t) => (
            <Link
              key={t.id} href={href(t.id)} scroll={false} aria-current={t.id === tab ? "page" : undefined}
              className={cn("shrink-0 rounded-lg px-3 py-1.5 text-[13px] font-medium whitespace-nowrap", t.id === tab ? "bg-white text-navy-900 shadow-sm" : "text-navy-600 hover:bg-white/60 hover:text-navy-900")}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        {tab !== "properties" ? <PropertyPicker properties={ctx.propertyOptions} value={ctx.property?.id ?? null} /> : null}
      </div>
      <Suspense key={`${tab}-${ctx.property?.id ?? "all"}-${scope}`} fallback={<PageSkeleton />}>
        <TabContent tab={tab} ctx={ctx} scope={scope} params={params} />
      </Suspense>
    </div>
  );
}

async function TabContent({ tab, ctx, scope, params }: {
  tab: PmTab;
  ctx: Awaited<ReturnType<typeof getPmContext>>;
  scope: "current" | "all";
  params: Record<string, string | string[] | undefined>;
}) {
  const property = ctx.property ? { id: ctx.property.id, assetClass: ctx.property.assetClass } : null;
  const propertyId = ctx.property?.id ?? null;

  if (ctx.properties.length === 0) {
    return <div className="surface"><EmptyState title="No properties yet" description="Add a property in Asset Management first." /></div>;
  }

  switch (tab) {
    case "properties":
      return <PmPropertiesTable rows={await getPmProperties(ctx.can)} />;
    case "tenants": {
      const page = tenantPage(await getTenantList(propertyId, ctx.can("leasing.read")), params);
      return <TenantsTable page={page} defaultType={ctx.property && ctx.property.assetClass !== "multifamily" ? "commercial" : "resident"} />;
    }
    case "units":
      return <UnitsTable page={unitPage(await getUnitList(propertyId, ctx.can("leasing.read")), params)} property={property} />;
    case "leases": {
      const page = leasePage(await getLeaseList(propertyId, scope), params);
      let tenants: Array<{ id: string; name: string }> = [];
      let spaces: Array<{ id: string; label: string; occupiedBy: string | null }> = [];
      if (ctx.property && ctx.can("leasing.write")) {
        const type = ctx.property.assetClass === "multifamily" ? "resident" : "commercial";
        const [allTenants, units, current] = await Promise.all([loadTenants(), loadUnits(ctx.property.id), getLeaseList(ctx.property.id, "current")]);
        const ofType = allTenants.filter((t) => t.tenantType === type);
        // Names repeat (residents especially), so a repeated name carries its email or phone to tell them apart.
        const seen = new Map<string, number>();
        for (const t of ofType) seen.set(t.displayName, (seen.get(t.displayName) ?? 0) + 1);
        tenants = ofType.map((t) => ({
          id: t.id,
          name: (seen.get(t.displayName) ?? 0) > 1 ? `${t.displayName} · ${t.email ?? t.phone ?? t.id.slice(-6)}` : t.displayName,
        }));
        const occupant = new Map<string, string>();
        // Same statuses the database's overlap check treats as holding a space (drafts do not).
        for (const l of current) if (l.status !== "draft") for (const u of l.unitIds) occupant.set(u, l.tenantName);
        spaces = units.map((u) => ({ id: u.id, label: `${u.unitNumber}${u.spaceType === "commercial_suite" ? ` · ${u.rentableSf.toLocaleString("en-US")} SF` : ""}`, occupiedBy: occupant.get(u.id) ?? null }));
      }
      return <LeasesTable page={page} property={property} tenants={tenants} spaces={spaces} scope={scope} />;
    }
    case "maintenance": {
      const [rows, vendors, members, units] = await Promise.all([
        loadMaintenance({ propertyId, sinceDays: 365 }),
        ctx.can("vendors.read") ? loadVendorOptions() : Promise.resolve([]),
        loadMembers(),
        ctx.property ? loadUnits(ctx.property.id) : Promise.resolve([]),
      ]);
      return (
        <WorkOrdersTable
          page={workOrderPage(rows.map((r) => ({ ...r, ageDays: Math.max(0, daysBetween(r.reportedAt.slice(0, 10), ctx.today)) })), params)}
          property={property}
          properties={ctx.propertyOptions}
          units={units.map((u) => ({ id: u.id, label: u.unitNumber }))}
          vendors={vendors.filter((v) => v.active).map((v) => ({ id: v.id, name: v.name }))}
          members={members}
        />
      );
    }
    case "vendors":
      return <VendorsTable rows={await getVendorList(propertyId, ctx.can("operations.read"))} properties={ctx.propertyOptions} today={ctx.today} />;
  }
}
