import "server-only";
import type { PermissionCode } from "@/lib/auth/permissions";
import { requireOrgSession } from "@/lib/auth/session";
import { NAV_ITEMS } from "@/lib/config/navigation";
import { daysBetween } from "@/lib/finance/periods";
import type { AssetClass, NotificationItem } from "@/types/domain";
import { loadLeases, loadOpenWorkOrders, loadPortfolios, loadProperties } from "./core";
import { getDb, todayIso } from "./db";

export interface ScopeOption {
  id: string;
  name: string;
  kind: "portfolio" | "property";
  portfolioId?: string | null;
  assetClass?: AssetClass;
  subtitle: string;
}

export interface SearchEntry {
  id: string;
  label: string;
  group: "Navigation" | "Properties" | "Portfolios" | "Tenants";
  href: string;
  hint: string;
}

export interface ShellData {
  organization: { id: string; name: string; isSample: boolean };
  organizations: Array<{ id: string; name: string; isSample: boolean; roleName: string }>;
  user: { name: string; email: string; title: string | null; roleName: string; initials: string; propertyScope: "organization" | "assigned" };
  permissions: PermissionCode[];
  scopeOptions: ScopeOption[];
  searchIndex: SearchEntry[];
  notifications: NotificationItem[];
  today: string;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1]![0] : "")).toUpperCase() || "?";
}

/** Data the application shell needs on every page, read from the active organization. */
export async function getShellData(): Promise<ShellData> {
  const session = await requireOrgSession();
  const { supabase, orgId } = await getDb();
  const perms = session.active.permissions;
  const has = (p: PermissionCode) => perms.includes(p);
  const today = await todayIso();

  const [properties, portfolios, leases, workOrders, draftBudgets, pendingStatements] = await Promise.all([
    loadProperties(),
    loadPortfolios(),
    has("leasing.read") ? loadLeases(undefined, true) : Promise.resolve([]),
    has("operations.read") ? loadOpenWorkOrders() : Promise.resolve([]),
    has("budgets.read")
      ? supabase.from("budgets").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("status", "draft")
      : Promise.resolve({ count: 0 }),
    has("statements.read")
      ? supabase.from("operating_statements").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("status", "pending")
      : Promise.resolve({ count: 0 }),
  ]);

  const propertyById = new Map(properties.map((p) => [p.id, p]));
  const scopeOptions: ScopeOption[] = [
    ...portfolios.map((p) => ({
      id: p.id, name: p.name, kind: "portfolio" as const,
      subtitle: `${properties.filter((x) => x.portfolioId === p.id).length} properties`,
    })),
    ...properties.map((p) => ({
      id: p.id, name: p.name, kind: "property" as const, portfolioId: p.portfolioId,
      assetClass: p.assetClass, subtitle: `${p.city}, ${p.stateRegion}`,
    })),
  ];

  const commercial = leases.filter((l) => l.tenantType === "commercial");
  const seenTenants = new Set<string>();
  const searchIndex: SearchEntry[] = [
    ...NAV_ITEMS.map((n) => ({ id: `nav-${n.href}`, label: n.title, group: "Navigation" as const, href: n.href, hint: n.shortTitle })),
    ...portfolios.map((p) => ({ id: p.id, label: p.name, group: "Portfolios" as const, href: `/portfolio-management?portfolio=${p.id}`, hint: p.code })),
    ...properties.map((p) => ({
      id: p.id, label: p.name, group: "Properties" as const, href: `/asset-management/${p.id}`,
      hint: `${p.city}, ${p.stateRegion}${p.portfolioName ? ` · ${p.portfolioName}` : ""}`,
    })),
    ...commercial
      .filter((l) => (seenTenants.has(l.tenantId) ? false : (seenTenants.add(l.tenantId), true)))
      .map((l) => ({
        id: l.tenantId, label: l.tenantName, group: "Tenants" as const,
        href: `/property-management/tenants/${l.tenantId}`, hint: propertyById.get(l.propertyId)?.name ?? "",
      })),
  ];

  // Alerts are derived from current records each time the page loads. There
  // is no notification service or stored read state.
  const emergencies = workOrders.filter((w) => w.priority === "emergency");
  const expiring = commercial
    .filter((l) => l.status === "active" && l.endDate && l.endDate >= today && daysBetween(today, l.endDate) <= 90)
    .sort((a, b) => (a.endDate! < b.endDate! ? -1 : 1));
  const notifications: NotificationItem[] = [
    ...emergencies.slice(0, 3).map((w) => ({
      id: `wo-${w.id}`, kind: "maintenance" as const, read: false, createdAt: w.reportedAt,
      title: `Emergency work order ${w.requestNumber}`, body: `${w.title} at ${propertyById.get(w.propertyId)?.name ?? "a property"}.`,
      href: `/property-management?tab=maintenance&property=${w.propertyId}`,
    })),
    ...expiring.slice(0, 3).map((l) => ({
      id: `lease-${l.id}`, kind: "lease" as const, read: false, createdAt: `${today}T00:00:00Z`,
      title: `Lease expires in ${daysBetween(today, l.endDate!)} days`,
      body: `${l.tenantName} at ${propertyById.get(l.propertyId)?.name ?? "a property"} (${l.endDate}).`,
      href: `/property-management?tab=leases&property=${l.propertyId}`,
    })),
    ...((draftBudgets.count ?? 0) > 0 ? [{
      id: "budgets-draft", kind: "budget" as const, read: true, createdAt: `${today}T00:00:00Z`,
      title: `${draftBudgets.count} draft budget${draftBudgets.count === 1 ? "" : "s"}`,
      body: "Draft budgets are excluded from budget-vs-actual reporting until approved.",
      href: "/asset-management",
    }] : []),
    ...((pendingStatements.count ?? 0) > 0 ? [{
      id: "statements-pending", kind: "document" as const, read: true, createdAt: `${today}T00:00:00Z`,
      title: `${pendingStatements.count} statement${pendingStatements.count === 1 ? "" : "s"} awaiting analysis`,
      body: "Uploaded operating statements have not been analyzed yet.",
      href: "/ai-analysis",
    }] : []),
  ];

  const name = session.user.fullName ?? session.user.email;
  return {
    organization: { id: orgId, name: session.active.organization.name, isSample: session.active.organization.isSample },
    organizations: session.memberships.map((m) => ({ id: m.organization.id, name: m.organization.name, isSample: m.organization.isSample, roleName: m.roleName })),
    user: { name, email: session.user.email, title: session.user.title, roleName: session.active.roleName, initials: initials(name), propertyScope: session.active.propertyScope },
    permissions: perms,
    scopeOptions,
    searchIndex,
    notifications,
    today,
  };
}
