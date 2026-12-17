import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import { contractRentOn, isCurrentLease } from "@/lib/finance/leases";
import { occupancyOn, physicalOccupancy, unitAvailability } from "@/lib/finance/metrics";
import { addDays, addMonthsToDate, daysBetween } from "@/lib/finance/periods";
import type { AssetClass, TenantType } from "@/types/domain";
import { loadLeases, loadOpenWorkOrders, loadProperties, loadReceivables, loadUnits, type LeaseRow, type PropertyRow } from "./core";
import { fetchAll, getDb, localDate, must, num, numOrNull, todayIso } from "./db";

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

export const PM_TABS = ["properties", "tenants", "units", "leases", "maintenance", "vendors"] as const;
export type PmTab = (typeof PM_TABS)[number];

export interface PropertyOption {
  id: string;
  name: string;
  assetClass: AssetClass;
}

export async function getPmContext(params: Params) {
  const { session } = await getDb();
  const properties = await loadProperties();
  const requested = one(params.property);
  const property = properties.find((p) => p.id === requested) ?? null;
  const tabRaw = one(params.tab);
  const tab: PmTab = PM_TABS.includes(tabRaw as PmTab) ? (tabRaw as PmTab) : "properties";
  const perms = session.active.permissions as readonly string[];
  return {
    tab,
    property,
    properties,
    propertyOptions: properties.map((p) => ({ id: p.id, name: p.name, assetClass: p.assetClass })),
    today: (await todayIso()),
    can: (p: string) => perms.includes(p),
  };
}

// ---------------------------------------------------------------------------
// Properties tab
// ---------------------------------------------------------------------------

export interface PmPropertyRow {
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
  /** Null when the role cannot read leases: availability is unknown, not zero. */
  available: number | null;
  expiring90: number | null;
  openWorkOrders: number | null;
  emergencyWorkOrders: number | null;
}

export async function getPmProperties(can: (p: string) => boolean): Promise<PmPropertyRow[]> {
  const today = await todayIso();
  const [properties, units, leases, wos] = await Promise.all([
    loadProperties(),
    loadUnits(),
    can("leasing.read") ? loadLeases(undefined, true) : Promise.resolve([] as LeaseRow[]),
    can("operations.read") ? loadOpenWorkOrders() : Promise.resolve(null),
  ]);
  const in90 = addDays(today, 90);
  return properties.map((p) => {
    const u = units.filter((x) => x.propertyId === p.id);
    const l = leases.filter((x) => x.propertyId === p.id);
    const snap = occupancyOn(u, l, today);
    const current = new Map<string, LeaseRow>();
    for (const lease of l) if (isCurrentLease(lease, today)) for (const id of lease.unitIds) current.set(id, lease);
    const w = wos?.filter((x) => x.propertyId === p.id);
    return {
      id: p.id, name: p.name, code: p.code, assetClass: p.assetClass, city: `${p.city}, ${p.stateRegion}`, managerName: p.propertyManagerName,
      spaces: u.length, rentableSf: snap.rentableSf, occupancy: can("leasing.read") ? physicalOccupancy(snap, p.assetClass) : null,
      basis: p.assetClass === "multifamily" ? "units" : "sf",
      available: can("leasing.read") ? u.filter((x) => unitAvailability(x, current.get(x.id) ?? null, today).available).length : null,
      expiring90: can("leasing.read") ? l.filter((x) => x.status === "active" && x.endDate && x.endDate >= today && x.endDate <= in90).length : null,
      openWorkOrders: w ? w.length : null,
      emergencyWorkOrders: w ? w.filter((x) => x.priority === "emergency").length : null,
    };
  });
}

// ---------------------------------------------------------------------------
// Tenants
// ---------------------------------------------------------------------------

export interface TenantRow {
  id: string;
  tenantType: TenantType;
  displayName: string;
  legalName: string | null;
  contactFirstName: string | null;
  contactLastName: string | null;
  email: string | null;
  phone: string | null;
  industry: string | null;
  notes: string | null;
}

const TENANT_COLUMNS = "id, tenant_type, display_name, legal_name, contact_first_name, contact_last_name, email, phone, industry, notes";

function mapTenant(r: Record<string, unknown>): TenantRow {
  return {
    id: String(r.id), tenantType: r.tenant_type as TenantType, displayName: String(r.display_name),
    legalName: (r.legal_name as string | null) ?? null, contactFirstName: (r.contact_first_name as string | null) ?? null,
    contactLastName: (r.contact_last_name as string | null) ?? null, email: (r.email as string | null) ?? null,
    phone: (r.phone as string | null) ?? null, industry: (r.industry as string | null) ?? null, notes: (r.notes as string | null) ?? null,
  };
}

export const loadTenants = cache(async (): Promise<TenantRow[]> => {
  const { supabase, orgId } = await getDb();
  const rows = await fetchAll<Record<string, unknown>>("tenants", (a, b) =>
    supabase.from("tenants").select(TENANT_COLUMNS).eq("organization_id", orgId).order("display_name").order("id").range(a, b) as never);
  return rows.map(mapTenant);
});

export type TenantStatus = "current" | "future" | "former" | "no_lease";

function tenantStatus(leases: LeaseRow[], today: string): TenantStatus {
  if (leases.some((l) => isCurrentLease(l, today))) return "current";
  if (leases.some((l) => (l.status === "pending" || l.status === "draft" || l.status === "active") && l.startDate > today)) return "future";
  if (leases.length) return "former";
  return "no_lease";
}

export interface TenantListRow extends TenantRow {
  status: TenantStatus;
  properties: string;
  propertyIds: string[];
  currentRent: number | null;
  leaseCount: number;
  nextExpiration: string | null;
  /** At least one current lease is a month-to-month holdover. */
  monthToMonth: boolean;
}

export async function getTenantList(propertyId: string | null, canLeases: boolean): Promise<TenantListRow[]> {
  const today = await todayIso();
  const [tenants, leases, properties] = await Promise.all([loadTenants(), canLeases ? loadLeases() : Promise.resolve([] as LeaseRow[]), loadProperties()]);
  const name = new Map(properties.map((p) => [p.id, p.name]));
  const byTenant = new Map<string, LeaseRow[]>();
  for (const l of leases) {
    const list = byTenant.get(l.tenantId);
    if (list) list.push(l);
    else byTenant.set(l.tenantId, [l]);
  }
  const rows = tenants.map((t) => {
    const ls = byTenant.get(t.id) ?? [];
    const current = ls.filter((l) => isCurrentLease(l, today));
    const propertyIds = [...new Set(ls.map((l) => l.propertyId))];
    // A holdover (month-to-month) lease has no upcoming expiration: its end date is in the past.
    const fixedTerm = current.filter((l) => l.status !== "month_to_month");
    const ends = fixedTerm.map((l) => l.endDate).filter((d): d is string => Boolean(d)).sort();
    return {
      ...t,
      status: tenantStatus(ls, today),
      propertyIds,
      properties: [...new Set((current.length ? current : ls).map((l) => name.get(l.propertyId) ?? ""))].join(", "),
      currentRent: current.length ? current.reduce((s, l) => s + contractRentOn(l, today), 0) : null,
      leaseCount: ls.length,
      nextExpiration: ends[0] ?? null,
      monthToMonth: current.length > 0 && fixedTerm.length < current.length,
    };
  });
  return propertyId ? rows.filter((r) => r.propertyIds.includes(propertyId)) : rows;
}

export async function getTenantDetail(tenantId: string, can: (p: string) => boolean) {
  if (!/^[0-9a-f-]{36}$/i.test(tenantId)) notFound();
  const { supabase, orgId } = await getDb();
  const res = await supabase.from("tenants").select(TENANT_COLUMNS).eq("organization_id", orgId).eq("id", tenantId).maybeSingle();
  if (res.error) throw new Error(res.error.message);
  if (!res.data) notFound();
  const tenant = mapTenant(res.data);
  const today = await todayIso();
  const properties = await loadProperties();
  const name = new Map(properties.map((p) => [p.id, p]));
  let leases: Array<LeaseRow & { propertyName: string; currentRent: number | null }> = [];
  let receivables: Array<{ leaseId: string; period: string; billed: number; collected: number }> = [];
  if (can("leasing.read")) {
    const data = must("tenant leases", await supabase.from("v_lease_details").select("*").eq("organization_id", orgId).eq("tenant_id", tenantId).order("start_date", { ascending: false }));
    const { mapLease } = await import("./core");
    leases = (data as Array<Record<string, unknown>>).map(mapLease).map((l) => ({
      ...l, propertyName: name.get(l.propertyId)?.name ?? "", currentRent: isCurrentLease(l, today) ? contractRentOn(l, today) : null,
    }));
  }
  if (can("financials.read") && leases.length) {
    const r = must("tenant receivables", await supabase.from("rent_receivables").select("lease_id, period, billed_amount, collected_amount")
      .eq("organization_id", orgId).in("lease_id", leases.map((l) => l.id)).order("period", { ascending: false }).limit(36));
    receivables = (r as Array<Record<string, unknown>>).map((x) => ({ leaseId: String(x.lease_id), period: String(x.period), billed: num(x.billed_amount), collected: num(x.collected_amount) }));
  }
  let requests: MaintenanceRow[] = [];
  if (can("operations.read")) {
    requests = await loadMaintenance({ tenantId });
  }
  return { tenant, status: tenantStatus(leases, today), leases, receivables, requests, today };
}

// ---------------------------------------------------------------------------
// Units / suites (rent roll)
// ---------------------------------------------------------------------------

export interface UnitListRow {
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
  leaseId: string | null;
  contractRent: number | null;
  leaseStart: string | null;
  leaseEnd: string | null;
  available: boolean;
  availableOn: string | null;
  availabilityNote: string;
}

export async function getUnitList(propertyId: string | null, canLeases: boolean): Promise<UnitListRow[]> {
  const today = await todayIso();
  const [units, leases, properties] = await Promise.all([
    loadUnits(propertyId ?? undefined),
    canLeases ? loadLeases(propertyId ?? undefined, true) : Promise.resolve([] as LeaseRow[]),
    loadProperties(),
  ]);
  const prop = new Map(properties.map((p) => [p.id, p]));
  const current = new Map<string, LeaseRow>();
  for (const l of leases) if (isCurrentLease(l, today)) for (const id of l.unitIds) current.set(id, l);
  return units.map((u) => {
    const l = current.get(u.id) ?? null;
    const a = unitAvailability(u, l, today);
    const p = prop.get(u.propertyId);
    return {
      id: u.id, propertyId: u.propertyId, propertyName: p?.name ?? "", assetClass: p?.assetClass ?? "multifamily", unitNumber: u.unitNumber,
      spaceType: u.spaceType, floor: u.floor, floorPlan: u.floorPlan, bedrooms: u.bedrooms, bathrooms: u.bathrooms,
      rentableSf: u.rentableSf, marketRent: u.marketRent, status: u.status, occupied: Boolean(l),
      tenantId: l?.tenantId ?? null, tenantName: l?.tenantName ?? null, leaseId: l?.id ?? null,
      contractRent: l ? contractRentOn(l, today) : null, leaseStart: l?.startDate ?? null, leaseEnd: l?.status === "month_to_month" ? null : l?.endDate ?? null,
      available: canLeases ? a.available : false, availableOn: canLeases ? a.availableOn : null, availabilityNote: canLeases ? a.reason : "Lease access required",
    };
  });
}

// ---------------------------------------------------------------------------
// Leases
// ---------------------------------------------------------------------------

export interface LeaseListRow {
  id: string;
  propertyId: string;
  propertyName: string;
  assetClass: AssetClass;
  tenantId: string;
  tenantName: string;
  tenantType: TenantType;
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

export async function getLeaseList(propertyId: string | null, scope: "current" | "all"): Promise<LeaseListRow[]> {
  const today = await todayIso();
  const [all, properties] = await Promise.all([loadLeases(propertyId ?? undefined), loadProperties()]);
  // "current" = in force (active, month-to-month) plus drafts and pending leases still being worked on,
  // so a lease someone just created does not vanish from the default view.
  const leases = scope === "current" ? all.filter((l) => l.status !== "expired" && l.status !== "terminated") : all;
  const prop = new Map(properties.map((p) => [p.id, p]));
  return leases.map((l) => {
    const days = l.endDate && l.status !== "month_to_month" ? daysBetween(today, l.endDate) : null;
    const noticeDate = l.endDate && l.renewalNoticeMonths ? addMonthsToDate(l.endDate, -l.renewalNoticeMonths) : null;
    let alert: LeaseListRow["alert"] = null;
    if (l.status === "active" && days !== null) {
      if (days < 0) alert = "expired_active";
      else if (noticeDate && noticeDate >= today && daysBetween(today, noticeDate) <= 60) alert = "notice";
      else if (days <= 30) alert = "30";
      else if (days <= 90) alert = "90";
      else if (days <= 180) alert = "180";
    }
    const p = prop.get(l.propertyId);
    return {
      id: l.id, propertyId: l.propertyId, propertyName: p?.name ?? "", assetClass: p?.assetClass ?? "multifamily",
      tenantId: l.tenantId, tenantName: l.tenantName, tenantType: l.tenantType, leaseNumber: l.leaseNumber, leaseType: l.leaseType,
      status: l.status, startDate: l.startDate, endDate: l.endDate, moveInDate: l.moveInDate, moveOutDate: l.moveOutDate,
      baseRentMonthly: l.baseRentMonthly, currentRent: isCurrentLease(l, today) ? contractRentOn(l, today) : null,
      escalationPct: l.escalationPct, securityDeposit: l.securityDeposit, renewalOptionCount: l.renewalOptionCount,
      renewalOptionTermMonths: l.renewalOptionTermMonths, renewalNoticeMonths: l.renewalNoticeMonths, isRenewal: l.isRenewal,
      tiAllowance: l.tiAllowance, leasingCommission: l.leasingCommission, unitIds: l.unitIds, unitNumbers: l.unitNumbers, rentableSf: l.rentableSf,
      daysToExpiration: days, alert,
    };
  });
}

// ---------------------------------------------------------------------------
// Maintenance
// ---------------------------------------------------------------------------

export interface MaintenanceRow {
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
}

export async function loadMaintenance(filter: { propertyId?: string | null; tenantId?: string; vendorId?: string; sinceDays?: number }): Promise<MaintenanceRow[]> {
  const { supabase, orgId, session } = await getDb();
  const tz = session.active.organization.timezone;
  const day = (v: unknown) => (v ? localDate(String(v), tz) : null);
  const properties = await loadProperties();
  const prop = new Map(properties.map((p) => [p.id, p.name]));
  const since = filter.sinceDays ? addDays((await todayIso()), -filter.sinceDays) : null;
  const rows = await fetchAll<Record<string, unknown>>("work orders", (a, b) => {
    let q = supabase.from("maintenance_requests")
      .select("id, property_id, unit_id, tenant_id, vendor_id, request_number, title, description, category, priority, status, reported_at, scheduled_for, completed_at, estimated_cost, actual_cost, assigned_to, units(unit_number), tenants(display_name), vendors(name), profiles!maintenance_requests_assigned_to_fkey(full_name)")
      .eq("organization_id", orgId);
    if (filter.propertyId) q = q.eq("property_id", filter.propertyId);
    if (filter.tenantId) q = q.eq("tenant_id", filter.tenantId);
    if (filter.vendorId) q = q.eq("vendor_id", filter.vendorId);
    // Open requests always; closed ones within the history window.
    if (since) q = q.or(`status.not.in.(completed,cancelled),reported_at.gte.${since}`);
    return q.order("reported_at", { ascending: false }).order("id").range(a, b) as never;
  });
  return rows.map((r) => ({
    id: String(r.id), propertyId: String(r.property_id), propertyName: prop.get(String(r.property_id)) ?? "",
    unitId: (r.unit_id as string | null) ?? null, unitNumber: (r.units as { unit_number: string } | null)?.unit_number ?? null,
    tenantId: (r.tenant_id as string | null) ?? null, tenantName: (r.tenants as { display_name: string } | null)?.display_name ?? null,
    vendorId: (r.vendor_id as string | null) ?? null, vendorName: (r.vendors as { name: string } | null)?.name ?? null,
    requestNumber: String(r.request_number), title: String(r.title), description: (r.description as string | null) ?? null,
    category: String(r.category), priority: r.priority as MaintenanceRow["priority"], status: String(r.status),
    // Organization-local calendar dates; the UI shows dates only.
    reportedAt: day(r.reported_at)!, scheduledFor: day(r.scheduled_for), completedAt: day(r.completed_at),
    estimatedCost: numOrNull(r.estimated_cost), actualCost: numOrNull(r.actual_cost),
    assignedTo: (r.assigned_to as string | null) ?? null, assignedName: (r.profiles as { full_name: string | null } | null)?.full_name ?? null,
  }));
}

// ---------------------------------------------------------------------------
// Vendors
// ---------------------------------------------------------------------------

export interface VendorRow {
  id: string;
  name: string;
  category: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  insuranceExpiresOn: string | null;
  status: "active" | "archived";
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

export const loadVendorOptions = cache(async () => {
  const { supabase, orgId } = await getDb();
  const data = must("vendors", await supabase.from("vendors").select("id, name, category, status").eq("organization_id", orgId).order("name"));
  return (data as Array<Record<string, unknown>>).map((v) => ({ id: String(v.id), name: String(v.name), category: String(v.category), active: v.status === "active" }));
});

export async function getVendorList(propertyId: string | null, canOps: boolean): Promise<VendorRow[]> {
  const { supabase, orgId } = await getDb();
  const [vendors, links, properties, wos] = await Promise.all([
    supabase.from("vendors").select("id, name, category, contact_name, email, phone, address, insurance_expires_on, status, notes, contract_start_date, contract_end_date, contract_amount, contract_terms")
      .eq("organization_id", orgId).order("name"),
    supabase.from("vendor_properties").select("vendor_id, property_id").eq("organization_id", orgId),
    loadProperties(),
    canOps ? loadMaintenance({ sinceDays: 365 }) : Promise.resolve(null),
  ]);
  const name = new Map(properties.map((p) => [p.id, p.name]));
  const linkRows = must("vendor properties", links) as Array<{ vendor_id: string; property_id: string }>;
  const yearAgo = addDays((await todayIso()), -365);
  const rows = (must("vendors", vendors) as Array<Record<string, unknown>>).map((v) => {
    const ids = linkRows.filter((l) => l.vendor_id === v.id).map((l) => l.property_id);
    const mine = wos?.filter((w) => w.vendorId === v.id);
    const done = mine?.filter((w) => w.status === "completed" && w.completedAt && w.completedAt.slice(0, 10) >= yearAgo);
    return {
      id: String(v.id), name: String(v.name), category: String(v.category), contactName: (v.contact_name as string | null) ?? null,
      email: (v.email as string | null) ?? null, phone: (v.phone as string | null) ?? null, address: (v.address as string | null) ?? null,
      insuranceExpiresOn: (v.insurance_expires_on as string | null) ?? null, status: v.status as "active" | "archived", notes: (v.notes as string | null) ?? null,
      contractStartDate: (v.contract_start_date as string | null) ?? null, contractEndDate: (v.contract_end_date as string | null) ?? null,
      contractAmount: numOrNull(v.contract_amount), contractTerms: (v.contract_terms as string | null) ?? null,
      propertyIds: ids, propertyNames: ids.map((id) => name.get(id) ?? "").sort().join(", "),
      openWorkOrders: mine ? mine.filter((w) => w.status !== "completed" && w.status !== "cancelled").length : null,
      completed12: done ? done.length : null,
      spend12: done ? done.reduce((s, w) => s + Math.round((w.actualCost ?? 0) * 100), 0) / 100 : null,
    };
  });
  return propertyId ? rows.filter((r) => r.propertyIds.includes(propertyId)) : rows;
}

export type { PropertyRow };
export { loadReceivables };
