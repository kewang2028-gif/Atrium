import "server-only";
import { type ListPage, paginate, parseListParams } from "./list-query";
import type { LeaseListRow, MaintenanceRow, TenantListRow, UnitListRow } from "./operations";

/**
 * Server-side filtering, search, sorting and paging for the Property
 * Management lists. The browser receives one page of rows plus the counts its
 * filter controls show; it never holds the whole tenant, unit, lease or work
 * order list. Sort keys match the column keys in pm-tables.tsx.
 */

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;
function pick<V extends string>(params: Params, key: string, allowed: readonly V[], fallback: V): V {
  const v = one(params[key]);
  return v && (allowed as readonly string[]).includes(v) ? (v as V) : fallback;
}

// ---------------------------------------------------------------------------

export const TENANT_TYPES = ["all", "resident", "commercial"] as const;
export const TENANT_STATUSES = ["all", "current", "future", "former", "no_lease"] as const;

export interface TenantListPage extends ListPage<TenantListRow> {
  filters: { type: (typeof TENANT_TYPES)[number]; status: (typeof TENANT_STATUSES)[number] };
  /** Rows before any filter (for "x of y"). */
  unfiltered: number;
}

export function tenantPage(all: TenantListRow[], params: Params): TenantListPage {
  const filters = { type: pick(params, "type", TENANT_TYPES, "all"), status: pick(params, "status", TENANT_STATUSES, "current") };
  const rows = all.filter((r) => (filters.type === "all" || r.tenantType === filters.type) && (filters.status === "all" || r.status === filters.status));
  const page = paginate(rows, parseListParams(params), {
    search: (r) => [r.displayName, r.legalName, r.email, r.phone, r.properties, `${r.contactFirstName ?? ""} ${r.contactLastName ?? ""}`],
    sorts: {
      name: (r) => r.displayName.toLowerCase(),
      contact: (r) => r.email ?? "~",
      property: (r) => r.properties,
      status: (r) => r.status,
      rent: (r) => r.currentRent,
      exp: (r) => r.nextExpiration ?? (r.monthToMonth ? "0000" : null),
    },
    defaultSort: { key: "name", direction: "asc" },
  });
  return { ...page, filters, unfiltered: all.length };
}

// ---------------------------------------------------------------------------

export const UNIT_FILTERS = ["all", "occupied", "vacant", "available"] as const;

export interface UnitListPage extends ListPage<UnitListRow> {
  filters: { occ: (typeof UNIT_FILTERS)[number] };
  counts: { all: number; occupied: number; vacant: number; available: number };
  /** Every space is a residential unit (labels "Unit" rather than "Suite"). */
  residential: boolean;
}

export function unitPage(all: UnitListRow[], params: Params): UnitListPage {
  const occ = pick(params, "occ", UNIT_FILTERS, "all");
  const occupied = all.filter((r) => r.occupied).length;
  const counts = { all: all.length, occupied, vacant: all.length - occupied, available: all.filter((r) => r.available).length };
  const rows = all.filter((r) => occ === "all" || (occ === "occupied" ? r.occupied : occ === "vacant" ? !r.occupied : r.available));
  const page = paginate(rows, parseListParams(params), {
    search: (r) => [r.unitNumber, r.tenantName, r.floorPlan, r.propertyName],
    sorts: {
      property: (r) => `${r.propertyName}\u0000${r.unitNumber.padStart(12, "0")}`,
      unit: (r) => r.unitNumber.padStart(12, "0"),
      bb: (r) => r.bedrooms,
      sf: (r) => r.rentableSf,
      tenant: (r) => r.tenantName ?? "~",
      market: (r) => r.marketRent,
      contract: (r) => r.contractRent,
      start: (r) => r.leaseStart,
      end: (r) => r.leaseEnd,
      status: (r) => r.status,
      avail: (r) => (r.available ? 0 : r.availableOn ? 1 : 2),
    },
    defaultSort: { key: "property", direction: "asc" },
  });
  return { ...page, filters: { occ }, counts, residential: all.every((r) => r.spaceType === "residential_unit") };
}

// ---------------------------------------------------------------------------

export interface LeaseListPage extends ListPage<LeaseListRow> {
  filters: { alerts: boolean };
  alertCount: number;
  unfiltered: number;
}

export function leasePage(all: LeaseListRow[], params: Params): LeaseListPage {
  const alerts = one(params.alerts) === "1";
  const rows = alerts ? all.filter((r) => r.alert) : all;
  const page = paginate(rows, parseListParams(params), {
    search: (r) => [r.tenantName, r.leaseNumber, r.unitNumbers, r.propertyName],
    sorts: {
      tenant: (r) => r.tenantName.toLowerCase(),
      property: (r) => r.propertyName,
      space: (r) => r.unitNumbers,
      term: (r) => r.startDate,
      rent: (r) => r.currentRent ?? r.baseRentMonthly,
      deposit: (r) => r.securityDeposit,
      options: (r) => r.renewalOptionCount,
      status: (r) => r.status,
      alert: (r) => r.daysToExpiration,
    },
    defaultSort: { key: "alert", direction: "asc" },
  });
  return { ...page, filters: { alerts }, alertCount: all.filter((r) => r.alert).length, unfiltered: all.length };
}

// ---------------------------------------------------------------------------

export const WORK_ORDER_VIEWS = ["open", "completed", "all"] as const;
export const PRIORITIES = ["emergency", "high", "medium", "low"] as const;
const PRIORITY_RANK = { emergency: 0, high: 1, medium: 2, low: 3 } as const;
const isOpen = (r: MaintenanceRow) => r.status !== "completed" && r.status !== "cancelled";

export interface WorkOrderListPage<T extends MaintenanceRow> extends ListPage<T> {
  filters: { view: (typeof WORK_ORDER_VIEWS)[number]; priority: (typeof PRIORITIES)[number] | null };
  counts: { open: number; closed: number; openByPriority: Record<(typeof PRIORITIES)[number], number> };
  unfiltered: number;
}

export function workOrderPage<T extends MaintenanceRow>(all: T[], params: Params): WorkOrderListPage<T> {
  const view = pick(params, "view", WORK_ORDER_VIEWS, "open");
  const p = one(params.priority);
  const priority = p && (PRIORITIES as readonly string[]).includes(p) ? (p as (typeof PRIORITIES)[number]) : null;
  const open = all.filter(isOpen);
  const openByPriority = { emergency: 0, high: 0, medium: 0, low: 0 };
  for (const r of open) openByPriority[r.priority] += 1;
  const rows = all.filter((r) => (view === "all" || (view === "open" ? isOpen(r) : !isOpen(r))) && (!priority || r.priority === priority));
  const page = paginate(rows, parseListParams(params), {
    search: (r) => [r.requestNumber, r.title, r.vendorName, r.unitNumber, r.propertyName, r.tenantName],
    sorts: {
      wo: (r) => r.requestNumber,
      priority: (r) => PRIORITY_RANK[r.priority],
      status: (r) => r.status,
      vendor: (r) => r.vendorName ?? r.assignedName ?? "~",
      reported: (r) => r.reportedAt,
      done: (r) => r.completedAt ?? r.scheduledFor,
      cost: (r) => r.actualCost ?? r.estimatedCost,
    },
    defaultSort: { key: "priority", direction: "asc" },
  });
  return { ...page, filters: { view, priority }, counts: { open: open.length, closed: all.length - open.length, openByPriority }, unfiltered: all.length };
}
