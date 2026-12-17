"use client";

import { AlertTriangle, CheckCircle2, Play } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { usePermissions } from "@/components/auth/session-context";
import { AssetClassBadge, DomainStatus, StatusBadge } from "@/components/data/badges";
import { type Column, DataTable, type ManualPaging } from "@/components/data/data-table";
import { FilterToolbar, SearchField, SegmentedControl } from "@/components/data/filters";
import { useDebouncedSearch, useListParams } from "@/components/data/use-list-params";
import { ConfirmAction } from "@/components/forms/form-kit";
import { Button } from "@/components/ui/button";
import type { ListPage } from "@/lib/data/list-query";
import { formatCurrency, formatDate, formatNumber, formatPercent, formatSF, titleCase } from "@/lib/format";
import type { AssetClass } from "@/types/domain";
import { setWorkOrderStatus } from "../actions";
import {
  DeleteLeaseButton, DeleteTenantButton, DeleteUnitButton, DeleteVendorButton, DeleteWorkOrderButton, LeaseFormDialog,
  TenantFormDialog, UnitFormDialog, VendorFormDialog, WorkOrderFormDialog, type SpaceOption,
} from "./pm-forms";

const selectClass =
  "h-8 rounded-lg border border-border/80 bg-white/70 px-2 pr-7 text-[12.5px] text-navy-900 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none";

function Count({ shown, total }: { shown: number; total: number }) {
  return <span className="tabular ml-auto px-1 text-[12px] text-muted-foreground">{shown} of {total}</span>;
}

function matches(q: string, ...values: Array<string | null | undefined>) {
  const s = q.trim().toLowerCase();
  return !s || values.some((v) => (v ?? "").toLowerCase().includes(s));
}

/**
 * URL-backed state for a server-paginated list: the search box (debounced),
 * filters, sort and page all live in the query string, and the server
 * re-renders the page of rows.
 */
function useServerList(page: Pick<ListPage<unknown>, "sort" | "page" | "pageCount" | "pageSize" | "total" | "q">) {
  const list = useListParams();
  const [q, setQ] = useDebouncedSearch(list.update, page.q);
  const manual: ManualPaging = {
    sort: page.sort, page: page.page, pageCount: page.pageCount, pageSize: page.pageSize, total: page.total, pending: list.pending,
    onSort: (s) => list.update({ sort: s.key, dir: s.direction }),
    onPage: (p) => list.update({ page: p > 1 ? String(p) : null }, true),
  };
  return { q, setQ, manual, setFilter: (key: string, value: string | null) => list.update({ [key]: value }) };
}

// ---------------------------------------------------------------------------
// Properties
// ---------------------------------------------------------------------------

export interface PmPropertyView {
  id: string;
  name: string;
  code: string;
  assetClass: AssetClass;
  city: string;
  managerName: string | null;
  spaces: number;
  rentableSf: number;
  occupancy: number | null;
  basis: "units" | "sf";
  available: number | null;
  expiring90: number | null;
  openWorkOrders: number | null;
  emergencyWorkOrders: number | null;
}

export function PmPropertiesTable({ rows }: { rows: PmPropertyView[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const filtered = rows.filter((r) => matches(q, r.name, r.code, r.city, r.managerName));
  const columns: Column<PmPropertyView>[] = [
    { key: "name", header: "Property", sortValue: (r) => r.name, cell: (r) => <div><p className="font-medium">{r.name}</p><p className="text-[12px] text-muted-foreground">{r.code} · {r.city}</p></div> },
    { key: "class", header: "Class", sortValue: (r) => r.assetClass, cell: (r) => <AssetClassBadge assetClass={r.assetClass} /> },
    { key: "mgr", header: "Manager", hideBelow: "lg", sortValue: (r) => r.managerName ?? "~", cell: (r) => r.managerName ?? <span className="text-muted-foreground">Unassigned</span> },
    { key: "spaces", header: "Units / suites", align: "right", sortValue: (r) => r.spaces, cell: (r) => <span>{formatNumber(r.spaces)}<span className="block text-[11px] text-muted-foreground">{formatSF(r.rentableSf, { compact: true })}</span></span> },
    { key: "occ", header: "Occupancy", align: "right", sortValue: (r) => r.occupancy, cell: (r) => <span>{formatPercent(r.occupancy)} <span className="text-[11px] text-muted-foreground">{r.basis === "units" ? "units" : "SF"}</span></span> },
    { key: "avail", header: "Available", align: "right", hideBelow: "md", sortValue: (r) => r.available, cell: (r) => (r.available === null ? "—" : formatNumber(r.available)) },
    { key: "exp", header: "Expiring 90d", align: "right", hideBelow: "md", sortValue: (r) => r.expiring90, cell: (r) => (r.expiring90 === null ? "—" : formatNumber(r.expiring90)) },
    {
      key: "wo", header: "Open WOs", align: "right", sortValue: (r) => r.openWorkOrders,
      cell: (r) => r.openWorkOrders === null ? "—" : <span>{r.openWorkOrders}{r.emergencyWorkOrders ? <><span className="sr-only">, of which</span> <span className="ml-1 text-[11px] font-medium text-danger">{r.emergencyWorkOrders} emergency</span></> : null}</span>,
    },
  ];
  return (
    <div className="space-y-3">
      <FilterToolbar>
        <SearchField value={q} onChange={setQ} placeholder="Search properties" label="Search properties" className="w-full sm:w-72" />
        <Count shown={filtered.length} total={rows.length} />
      </FilterToolbar>
      <div className="surface overflow-hidden">
        <DataTable columns={columns} rows={filtered} getRowId={(r) => r.id} initialSort={{ key: "name", direction: "asc" }} onRowClick={(r) => router.push(`/property-management?tab=units&property=${r.id}`)} caption="Properties" />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tenants
// ---------------------------------------------------------------------------

export interface TenantView {
  id: string;
  tenantType: "resident" | "commercial";
  displayName: string;
  legalName: string | null;
  contactFirstName: string | null;
  contactLastName: string | null;
  email: string | null;
  phone: string | null;
  industry: string | null;
  notes: string | null;
  status: "current" | "future" | "former" | "no_lease";
  properties: string;
  currentRent: number | null;
  leaseCount: number;
  nextExpiration: string | null;
  monthToMonth: boolean;
}

const TENANT_STATUS: Record<TenantView["status"], { label: string; tone: "success" | "info" | "neutral" | "warning" }> = {
  current: { label: "Current", tone: "success" }, future: { label: "Future", tone: "info" }, former: { label: "Former", tone: "neutral" }, no_lease: { label: "No lease", tone: "warning" },
};

export interface TenantPageView extends ListPage<TenantView> {
  filters: { type: "all" | "resident" | "commercial"; status: "all" | TenantView["status"] };
  unfiltered: number;
}

export function TenantsTable({ page, defaultType }: { page: TenantPageView; defaultType: "resident" | "commercial" }) {
  const router = useRouter();
  const { q, setQ, manual, setFilter } = useServerList(page);
  const { type, status } = page.filters;
  const columns: Column<TenantView>[] = [
    { key: "name", header: "Tenant", sortValue: (r) => r.displayName, cell: (r) => <div><Link href={`/property-management/tenants/${r.id}`} onClick={(e) => e.stopPropagation()} className="font-medium hover:underline">{r.displayName}</Link><p className="text-[12px] text-muted-foreground">{titleCase(r.tenantType)}{r.industry ? ` · ${r.industry}` : ""}</p></div> },
    { key: "contact", header: "Contact", hideBelow: "lg", sortValue: (r) => r.email ?? "~", cell: (r) => <div className="text-[12.5px]"><p>{[r.contactFirstName, r.contactLastName].filter(Boolean).join(" ") || "—"}</p><p className="text-muted-foreground">{r.email ?? r.phone ?? ""}</p></div> },
    { key: "property", header: "Property", hideBelow: "md", sortValue: (r) => r.properties, cell: (r) => <span className="line-clamp-2 text-[12.5px]">{r.properties || "—"}</span> },
    { key: "status", header: "Status", sortValue: (r) => r.status, cell: (r) => <StatusBadge label={TENANT_STATUS[r.status].label} tone={TENANT_STATUS[r.status].tone} /> },
    { key: "rent", header: "Current rent", align: "right", sortValue: (r) => r.currentRent, cell: (r) => (r.currentRent === null ? "—" : `${formatCurrency(r.currentRent)}/mo`) },
    { key: "exp", header: "Lease ends", align: "right", hideBelow: "md", sortValue: (r) => r.nextExpiration ?? (r.monthToMonth ? "0000" : null),
      cell: (r) => (r.nextExpiration ? formatDate(r.nextExpiration) : r.monthToMonth ? "Month-to-month" : "—") },
    { key: "actions", header: "", align: "right", cell: (r) => <span onClick={(e) => e.stopPropagation()} className="whitespace-nowrap"><TenantFormDialog tenant={r} /><DeleteTenantButton id={r.id} name={r.displayName} /></span> },
  ];
  return (
    <div className="space-y-3">
      <FilterToolbar>
        <SearchField value={q} onChange={setQ} placeholder="Search name, contact, property" label="Search tenants" className="w-full sm:w-72" />
        <SegmentedControl label="Tenant type" value={type} onChange={(v) => setFilter("type", v === "all" ? null : v)} options={[{ value: "all", label: "All" }, { value: "resident", label: "Residents" }, { value: "commercial", label: "Commercial" }]} />
        <label className="sr-only" htmlFor="t-status">Status</label>
        <select id="t-status" className={selectClass} value={status} onChange={(e) => setFilter("status", e.target.value === "current" ? null : e.target.value)}>
          <option value="all">Any status</option>
          <option value="current">Current</option>
          <option value="future">Future</option>
          <option value="former">Former</option>
          <option value="no_lease">No lease</option>
        </select>
        <Count shown={page.total} total={page.unfiltered} />
        <TenantFormDialog defaultType={defaultType} />
      </FilterToolbar>
      <div className="surface overflow-hidden">
        <DataTable columns={columns} rows={page.rows} getRowId={(r) => r.id} manual={manual} onRowClick={(r) => router.push(`/property-management/tenants/${r.id}`)} caption="Tenants" emptyTitle="No tenants match" />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Units / suites
// ---------------------------------------------------------------------------

export interface UnitView {
  id: string;
  propertyId: string;
  propertyName: string;
  assetClass: AssetClass;
  unitNumber: string;
  spaceType: string;
  floor: string | null;
  floorPlan: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  rentableSf: number;
  marketRent: number | null;
  status: string;
  occupied: boolean;
  tenantId: string | null;
  tenantName: string | null;
  contractRent: number | null;
  leaseStart: string | null;
  leaseEnd: string | null;
  available: boolean;
  availableOn: string | null;
  availabilityNote: string;
}

export interface UnitPageView extends ListPage<UnitView> {
  filters: { occ: "all" | "occupied" | "vacant" | "available" };
  counts: { all: number; occupied: number; vacant: number; available: number };
  residential: boolean;
}

export function UnitsTable({ page, property }: { page: UnitPageView; property: { id: string; assetClass: AssetClass } | null }) {
  const { q, setQ, manual, setFilter } = useServerList(page);
  const { occ } = page.filters;
  // Without lease access, who occupies a space is unknown, not vacant.
  const leaseAccess = usePermissions()("leasing.read");
  const residential = property ? property.assetClass === "multifamily" : page.residential;
  const columns: Column<UnitView>[] = [
    ...(property ? [] : [{ key: "property", header: "Property", sortValue: (r: UnitView) => r.propertyName, cell: (r: UnitView) => r.propertyName } satisfies Column<UnitView>]),
    { key: "unit", header: residential ? "Unit" : "Suite", sortValue: (r) => r.unitNumber, cell: (r) => <div><p className="font-medium">{r.unitNumber}</p><p className="text-[12px] text-muted-foreground">{[r.floor ? `Floor ${r.floor}` : null, r.floorPlan].filter(Boolean).join(" · ")}</p></div> },
    ...(residential ? [{ key: "bb", header: "Bed / bath", hideBelow: "md", sortValue: (r: UnitView) => r.bedrooms, cell: (r: UnitView) => (r.bedrooms === null ? "—" : `${r.bedrooms === 0 ? "Studio" : `${r.bedrooms} bd`} / ${r.bathrooms ?? "—"} ba`) } satisfies Column<UnitView>] : []),
    { key: "sf", header: "SF", align: "right", sortValue: (r) => r.rentableSf, cell: (r) => formatNumber(r.rentableSf) },
    { key: "tenant", header: "Tenant", sortValue: (r) => r.tenantName ?? "~", cell: (r) => (r.tenantId ? <Link href={`/property-management/tenants/${r.tenantId}`} className="hover:underline">{r.tenantName}</Link> : <span className="text-muted-foreground">{leaseAccess ? "Vacant" : "—"}</span>) },
    { key: "market", header: "Market rent", align: "right", hideBelow: "lg", sortValue: (r) => r.marketRent, cell: (r) => (r.marketRent === null ? "—" : formatCurrency(r.marketRent)) },
    { key: "contract", header: "Contract rent", align: "right", sortValue: (r) => r.contractRent, cell: (r) => (r.contractRent === null ? "—" : formatCurrency(r.contractRent)) },
    ...(!residential ? [
      { key: "start", header: "Commenced", align: "right", hideBelow: "lg", sortValue: (r: UnitView) => r.leaseStart, cell: (r: UnitView) => formatDate(r.leaseStart) } satisfies Column<UnitView>,
    ] : []),
    { key: "end", header: residential ? "Lease end" : "Expires", align: "right", hideBelow: "md", sortValue: (r) => r.leaseEnd, cell: (r) => (r.occupied && !r.leaseEnd ? "MTM" : formatDate(r.leaseEnd)) },
    { key: "status", header: "Status", hideBelow: "md", sortValue: (r) => r.status, cell: (r) => <DomainStatus value={r.status} /> },
    {
      key: "avail", header: "Availability", sortValue: (r) => (r.available ? 0 : r.availableOn ? 1 : 2),
      cell: (r) => <span className="text-[12.5px]" title={r.availabilityNote}>{r.available ? <span className="font-medium text-success">Available now</span> : r.availableOn ? `From ${formatDate(r.availableOn)}` : <span className="text-muted-foreground">{r.availabilityNote}</span>}</span>,
    },
    ...(property ? [{
      key: "actions", header: "", align: "right" as const,
      cell: (r: UnitView) => <span className="whitespace-nowrap"><UnitFormDialog propertyId={property.id} assetClass={property.assetClass} unit={r} /><DeleteUnitButton id={r.id} label={`${residential ? "unit" : "suite"} ${r.unitNumber}`} /></span>,
    } satisfies Column<UnitView>] : []),
  ];
  return (
    <div className="space-y-3">
      <FilterToolbar>
        <SearchField value={q} onChange={setQ} placeholder="Search unit, tenant, plan" label="Search units" className="w-full sm:w-64" />
        {leaseAccess ? (
          <SegmentedControl
            label="Occupancy" value={occ} onChange={(v) => setFilter("occ", v === "all" ? null : v)}
            options={[
              { value: "all", label: "All", count: page.counts.all },
              { value: "occupied", label: "Leased", count: page.counts.occupied },
              { value: "vacant", label: "Vacant", count: page.counts.vacant },
              { value: "available", label: "Available", count: page.counts.available },
            ]}
          />
        ) : null}
        <Count shown={page.total} total={page.counts.all} />
        {property ? <UnitFormDialog propertyId={property.id} assetClass={property.assetClass} /> : null}
      </FilterToolbar>
      <div className="surface overflow-hidden">
        <DataTable columns={columns} rows={page.rows} getRowId={(r) => r.id} manual={manual} caption="Units and suites" emptyTitle={page.counts.all ? "No spaces match" : "No units or suites"} emptyDescription={page.counts.all ? undefined : "Add the property's units or suites to track leases and occupancy."} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Leases
// ---------------------------------------------------------------------------

export interface LeaseView {
  id: string;
  propertyId: string;
  propertyName: string;
  assetClass: AssetClass;
  tenantId: string;
  tenantName: string;
  leaseNumber: string;
  leaseType: string;
  status: string;
  startDate: string;
  endDate: string | null;
  moveInDate: string | null;
  moveOutDate: string | null;
  baseRentMonthly: number;
  currentRent: number | null;
  escalationPct: number | null;
  securityDeposit: number;
  renewalOptionCount: number | null;
  renewalOptionTermMonths: number | null;
  renewalNoticeMonths: number | null;
  isRenewal: boolean;
  tiAllowance: number | null;
  leasingCommission: number | null;
  unitIds: string[];
  unitNumbers: string;
  rentableSf: number;
  daysToExpiration: number | null;
  alert: "expired_active" | "30" | "90" | "180" | "notice" | null;
}

const ALERT_LABEL: Record<NonNullable<LeaseView["alert"]>, { label: string; tone: "danger" | "warning" | "gold" | "info" }> = {
  expired_active: { label: "Past end date", tone: "danger" },
  notice: { label: "Renewal notice due", tone: "danger" },
  "30": { label: "Expires ≤ 30 days", tone: "danger" },
  "90": { label: "Expires ≤ 90 days", tone: "warning" },
  "180": { label: "Expires ≤ 180 days", tone: "gold" },
};

export interface LeasePageView extends ListPage<LeaseView> {
  filters: { alerts: boolean };
  alertCount: number;
  unfiltered: number;
}

export function LeasesTable({
  page, property, tenants, spaces, scope,
}: {
  page: LeasePageView;
  property: { id: string; assetClass: AssetClass } | null;
  tenants: Array<{ id: string; name: string }>;
  spaces: SpaceOption[];
  scope: "current" | "all";
}) {
  const { q, setQ, manual, setFilter } = useServerList(page);
  const alerts = page.filters.alerts;
  const setScope = (s: string) => setFilter("scope", s === "all" ? "all" : null);
  const columns: Column<LeaseView>[] = [
    { key: "tenant", header: "Tenant", sortValue: (r) => r.tenantName, cell: (r) => <div><Link href={`/property-management/tenants/${r.tenantId}`} className="font-medium hover:underline">{r.tenantName}</Link><p className="text-[12px] text-muted-foreground">{r.leaseNumber}{r.isRenewal ? " · renewal" : ""}</p></div> },
    ...(property ? [] : [{ key: "property", header: "Property", hideBelow: "lg", sortValue: (r: LeaseView) => r.propertyName, cell: (r: LeaseView) => r.propertyName } satisfies Column<LeaseView>]),
    { key: "space", header: "Space", sortValue: (r) => r.unitNumbers, cell: (r) => <span className="text-[12.5px]">{r.unitNumbers || "—"}{r.assetClass !== "multifamily" ? <span className="block text-muted-foreground">{formatSF(r.rentableSf)}</span> : null}</span> },
    { key: "term", header: "Term", hideBelow: "md", sortValue: (r) => r.startDate, cell: (r) => <span className="text-[12.5px]">{formatDate(r.startDate)} – {r.status === "month_to_month" ? "MTM" : formatDate(r.endDate)}</span> },
    { key: "rent", header: "Rent / mo", align: "right", sortValue: (r) => r.currentRent ?? r.baseRentMonthly, cell: (r) => <span>{formatCurrency(r.currentRent ?? r.baseRentMonthly)}{r.escalationPct ? <span className="block text-[11px] text-muted-foreground">+{r.escalationPct}%/yr{r.currentRent !== null && r.currentRent !== r.baseRentMonthly ? ` · base ${formatCurrency(r.baseRentMonthly)}` : ""}</span> : null}</span> },
    { key: "deposit", header: "Deposit", align: "right", hideBelow: "xl", sortValue: (r) => r.securityDeposit, cell: (r) => formatCurrency(r.securityDeposit) },
    { key: "options", header: "Renewal options", hideBelow: "xl", sortValue: (r) => r.renewalOptionCount, cell: (r) => (r.renewalOptionCount ? <span className="text-[12.5px]">{r.renewalOptionCount} × {r.renewalOptionTermMonths} mo{r.renewalNoticeMonths ? <span className="block text-muted-foreground">{r.renewalNoticeMonths} mo notice</span> : null}</span> : "—") },
    { key: "status", header: "Status", sortValue: (r) => r.status, cell: (r) => <DomainStatus value={r.status} /> },
    {
      key: "alert", header: "Expiration", sortValue: (r) => r.daysToExpiration,
      cell: (r) => r.alert ? <StatusBadge label={ALERT_LABEL[r.alert].label} tone={ALERT_LABEL[r.alert].tone} dot={false} /> : r.daysToExpiration !== null && r.daysToExpiration >= 0 && (r.status === "active") ? <span className="text-[12px] text-muted-foreground">{formatNumber(r.daysToExpiration)} days</span> : <span className="text-muted-foreground">—</span>,
    },
    ...(property ? [{
      key: "actions", header: "", align: "right" as const,
      cell: (r: LeaseView) => <span className="whitespace-nowrap"><LeaseFormDialog propertyId={property.id} assetClass={property.assetClass} lease={r} tenants={tenants} spaces={spaces} /><DeleteLeaseButton id={r.id} label={r.leaseNumber} status={r.status} /></span>,
    } satisfies Column<LeaseView>] : []),
  ];
  return (
    <div className="space-y-3">
      <FilterToolbar>
        <SearchField value={q} onChange={setQ} placeholder="Search tenant, lease, unit" label="Search leases" className="w-full sm:w-64" />
        <SegmentedControl label="Lease scope" value={scope} onChange={setScope} options={[{ value: "current", label: "Current & pending" }, { value: "all", label: "All, incl. history" }]} />
        <button
          type="button" aria-pressed={alerts} onClick={() => setFilter("alerts", alerts ? null : "1")}
          className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-medium ${alerts ? "border-warning/40 bg-warning-soft text-warning" : "border-border/80 bg-white/70 text-navy-700"}`}
        >
          <AlertTriangle className="size-3.5" aria-hidden /> Expiration alerts <span className="tabular">{page.alertCount}</span>
        </button>
        <Count shown={page.total} total={page.unfiltered} />
        {property ? <LeaseFormDialog propertyId={property.id} assetClass={property.assetClass} tenants={tenants} spaces={spaces} /> : null}
      </FilterToolbar>
      {!property ? <p className="px-1 text-[12px] text-muted-foreground">Select a property above to add or edit leases.</p> : null}
      <div className="surface overflow-hidden">
        <DataTable columns={columns} rows={page.rows} getRowId={(r) => r.id} manual={manual} caption="Leases" emptyTitle="No leases match" />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Work orders
// ---------------------------------------------------------------------------

export interface WorkOrderView {
  id: string;
  propertyId: string;
  propertyName: string;
  unitId: string | null;
  unitNumber: string | null;
  tenantId: string | null;
  tenantName: string | null;
  vendorId: string | null;
  vendorName: string | null;
  requestNumber: string;
  title: string;
  description: string | null;
  category: string;
  priority: "low" | "medium" | "high" | "emergency";
  status: string;
  reportedAt: string;
  scheduledFor: string | null;
  completedAt: string | null;
  estimatedCost: number | null;
  actualCost: number | null;
  assignedTo: string | null;
  assignedName: string | null;
  ageDays: number;
}

const PRIORITY_RANK = { emergency: 0, high: 1, medium: 2, low: 3 } as const;

export interface WorkOrderPageView extends ListPage<WorkOrderView> {
  filters: { view: "open" | "completed" | "all"; priority: WorkOrderView["priority"] | null };
  counts: { open: number; closed: number; openByPriority: Record<WorkOrderView["priority"], number> };
  unfiltered: number;
}

export function WorkOrdersTable({
  page, property, properties, units, vendors, members,
}: {
  page: WorkOrderPageView;
  property: { id: string } | null;
  properties: Array<{ id: string; name: string }>;
  units: Array<{ id: string; label: string }>;
  vendors: Array<{ id: string; name: string }>;
  members: Array<{ id: string; name: string }>;
}) {
  const can = usePermissions();
  const { q, setQ, manual, setFilter } = useServerList(page);
  const { view, priority } = page.filters;
  const isOpen = (r: WorkOrderView) => r.status !== "completed" && r.status !== "cancelled";
  const columns: Column<WorkOrderView>[] = [
    { key: "wo", header: "Work order", sortValue: (r) => r.requestNumber, cell: (r) => <div><p className="font-medium">{r.title}</p><p className="text-[12px] text-muted-foreground">{r.requestNumber} · {r.category}{r.unitNumber ? ` · ${r.unitNumber}` : ""}{property ? "" : ` · ${r.propertyName}`}</p></div> },
    { key: "priority", header: "Priority", sortValue: (r) => PRIORITY_RANK[r.priority], cell: (r) => <DomainStatus value={r.priority} /> },
    { key: "status", header: "Status", sortValue: (r) => r.status, cell: (r) => <DomainStatus value={r.status} /> },
    { key: "vendor", header: "Vendor / assignee", hideBelow: "md", sortValue: (r) => r.vendorName ?? r.assignedName ?? "~", cell: (r) => <span className="text-[12.5px]">{r.vendorName ?? "—"}{r.assignedName ? <span className="block text-muted-foreground">{r.assignedName}</span> : null}</span> },
    { key: "reported", header: "Reported", align: "right", hideBelow: "lg", sortValue: (r) => r.reportedAt, cell: (r) => <span className="text-[12.5px]">{formatDate(r.reportedAt)}{isOpen(r) ? <span className="block text-muted-foreground">{r.ageDays} days open</span> : null}</span> },
    { key: "done", header: "Scheduled / completed", align: "right", hideBelow: "lg", sortValue: (r) => r.completedAt ?? r.scheduledFor, cell: (r) => <span className="text-[12.5px]">{r.completedAt ? `Done ${formatDate(r.completedAt)}` : r.scheduledFor ? formatDate(r.scheduledFor) : "—"}</span> },
    { key: "cost", header: "Cost", align: "right", hideBelow: "xl", sortValue: (r) => r.actualCost ?? r.estimatedCost, cell: (r) => (r.actualCost !== null ? formatCurrency(r.actualCost) : r.estimatedCost !== null ? <span className="text-muted-foreground">est. {formatCurrency(r.estimatedCost)}</span> : "—") },
    {
      key: "actions", header: "", align: "right",
      cell: (r) => (
        <span className="whitespace-nowrap">
          {can("operations.write") && (r.status === "open" || r.status === "assigned" || r.status === "on_hold") ? (
            <ConfirmAction destructive={false} title={`Start ${r.requestNumber}?`} description={<p>Sets the status to In progress.</p>} confirmLabel="Start work" action={setWorkOrderStatus} fields={{ id: r.id, status: "in_progress" }} trigger={<Button variant="ghost" size="icon-sm" aria-label={`Start ${r.requestNumber}`}><Play aria-hidden /></Button>} />
          ) : null}
          {can("operations.write") && isOpen(r) ? (
            <ConfirmAction destructive={false} title={`Complete ${r.requestNumber}?`} description={<p>Marks the work order completed today. Edit it afterwards to record the actual cost.</p>} confirmLabel="Mark completed" action={setWorkOrderStatus} fields={{ id: r.id, status: "completed" }} trigger={<Button variant="ghost" size="icon-sm" aria-label={`Complete ${r.requestNumber}`}><CheckCircle2 aria-hidden /></Button>} />
          ) : null}
          <WorkOrderFormDialog properties={properties} propertyId={r.propertyId} order={r} units={property ? units : []} vendors={vendors} members={members} />
          <DeleteWorkOrderButton id={r.id} label={r.requestNumber} />
        </span>
      ),
    },
  ];
  return (
    <div className="space-y-3">
      <FilterToolbar>
        <SearchField value={q} onChange={setQ} placeholder="Search title, number, vendor" label="Search work orders" className="w-full sm:w-64" />
        <SegmentedControl label="Work order status" value={view} onChange={(v) => setFilter("view", v === "open" ? null : v)} options={[{ value: "open", label: "Open", count: page.counts.open }, { value: "completed", label: "Closed", count: page.counts.closed }, { value: "all", label: "All" }]} />
        <label className="sr-only" htmlFor="wo-priority">Priority</label>
        <select id="wo-priority" className={selectClass} value={priority ?? ""} onChange={(e) => setFilter("priority", e.target.value || null)}>
          <option value="">Any priority</option>
          {(["emergency", "high", "medium", "low"] as const).map((p) => <option key={p} value={p}>{titleCase(p)} ({page.counts.openByPriority[p]} open)</option>)}
        </select>
        <Count shown={page.total} total={page.unfiltered} />
        <WorkOrderFormDialog properties={properties} propertyId={property?.id ?? null} units={units} vendors={vendors} members={members} />
      </FilterToolbar>
      <div className="surface overflow-hidden">
        <DataTable columns={columns} rows={page.rows} getRowId={(r) => r.id} manual={manual} caption="Work orders" emptyTitle="No work orders match" />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Vendors
// ---------------------------------------------------------------------------

export interface VendorView {
  id: string;
  name: string;
  category: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  insuranceExpiresOn: string | null;
  status: string;
  notes: string | null;
  contractStartDate: string | null;
  contractEndDate: string | null;
  contractAmount: number | null;
  contractTerms: string | null;
  propertyIds: string[];
  propertyNames: string;
  openWorkOrders: number | null;
  completed12: number | null;
  spend12: number | null;
}

export function VendorsTable({ rows, properties, today }: { rows: VendorView[]; properties: Array<{ id: string; name: string }>; today: string }) {
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const categories = [...new Set(rows.map((r) => r.category))].sort();
  const filtered = rows.filter((r) => (!category || r.category === category) && matches(q, r.name, r.contactName, r.email, r.propertyNames));
  const columns: Column<VendorView>[] = [
    { key: "name", header: "Vendor", sortValue: (r) => r.name, cell: (r) => <div><p className="font-medium">{r.name}{r.status === "archived" ? <span className="ml-1.5 text-[11px] text-muted-foreground">(archived)</span> : null}</p><p className="text-[12px] text-muted-foreground">{r.category}</p></div> },
    { key: "contact", header: "Contact", hideBelow: "md", sortValue: (r) => r.contactName ?? "~", cell: (r) => <div className="text-[12.5px]"><p>{r.contactName ?? "—"}</p><p className="text-muted-foreground">{r.email ?? r.phone ?? ""}</p></div> },
    { key: "props", header: "Properties", hideBelow: "lg", sortValue: (r) => r.propertyIds.length, cell: (r) => <span className="line-clamp-2 text-[12.5px]" title={r.propertyNames}>{r.propertyIds.length ? `${r.propertyIds.length} · ${r.propertyNames}` : "—"}</span> },
    {
      key: "contract", header: "Contract", hideBelow: "md", sortValue: (r) => r.contractEndDate,
      cell: (r) => r.contractEndDate || r.contractAmount ? (
        <span className="text-[12.5px]">{r.contractAmount !== null ? formatCurrency(r.contractAmount) : ""}<span className={`block ${r.contractEndDate && r.contractEndDate < today ? "text-danger" : "text-muted-foreground"}`}>{r.contractEndDate ? `${r.contractEndDate < today ? "Ended" : "Ends"} ${formatDate(r.contractEndDate)}` : ""}</span></span>
      ) : "—",
    },
    { key: "ins", header: "Insurance", hideBelow: "xl", sortValue: (r) => r.insuranceExpiresOn, cell: (r) => (r.insuranceExpiresOn ? <span className={r.insuranceExpiresOn < today ? "font-medium text-danger" : ""}>{r.insuranceExpiresOn < today ? "Expired " : ""}{formatDate(r.insuranceExpiresOn)}</span> : "—") },
    { key: "open", header: "Open WOs", align: "right", sortValue: (r) => r.openWorkOrders, cell: (r) => (r.openWorkOrders === null ? "—" : r.openWorkOrders) },
    { key: "done", header: "Done (12 mo)", align: "right", hideBelow: "lg", sortValue: (r) => r.completed12, cell: (r) => (r.completed12 === null ? "—" : <span>{r.completed12}<span className="block text-[11px] text-muted-foreground">{formatCurrency(r.spend12)}</span></span>) },
    { key: "actions", header: "", align: "right", cell: (r) => <span className="whitespace-nowrap"><VendorFormDialog vendor={r} properties={properties} /><DeleteVendorButton id={r.id} name={r.name} /></span> },
  ];
  return (
    <div className="space-y-3">
      <FilterToolbar>
        <SearchField value={q} onChange={setQ} placeholder="Search vendor, contact, property" label="Search vendors" className="w-full sm:w-64" />
        <label className="sr-only" htmlFor="v-cat">Category</label>
        <select id="v-cat" className={selectClass} value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <Count shown={filtered.length} total={rows.length} />
        <VendorFormDialog properties={properties} />
      </FilterToolbar>
      <div className="surface overflow-hidden">
        <DataTable columns={columns} rows={filtered} getRowId={(r) => r.id} initialSort={{ key: "name", direction: "asc" }} caption="Vendors" emptyTitle="No vendors match" />
      </div>
    </div>
  );
}
