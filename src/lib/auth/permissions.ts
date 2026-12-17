/**
 * Permission catalogue and system role matrix.
 *
 * Mirrors supabase/migrations/20261215000200_tenancy_and_access.sql and the
 * audit.read permission added in 20261216000200_audit_history.sql.
 * `npm run db:verify` fails if the two drift apart. The database is the
 * enforcement point (RLS); this copy exists so the UI can explain roles and
 * hide actions a user cannot perform.
 *
 * Kept free of path aliases and runtime imports so Node can load it directly.
 */

export type PermissionCode =
  | "portfolio.read" | "portfolio.write"
  | "property.read" | "property.write"
  | "leasing.read" | "leasing.write"
  | "tenants.read" | "tenants.write"
  | "financials.read" | "financials.write"
  | "budgets.read" | "budgets.write" | "budgets.approve"
  | "operations.read" | "operations.write"
  | "vendors.read" | "vendors.write"
  | "documents.read" | "documents.write"
  | "statements.read" | "statements.write" | "statements.analyze"
  | "members.manage" | "settings.manage" | "audit.read";

export type SystemRoleKey =
  | "owner" | "admin" | "asset_manager" | "portfolio_manager"
  | "property_manager" | "analyst" | "viewer";

export const PERMISSIONS: ReadonlyArray<{ code: PermissionCode; module: string; description: string }> = [
  { code: "portfolio.read", module: "portfolio", description: "View portfolios" },
  { code: "portfolio.write", module: "portfolio", description: "Create and edit portfolios" },
  { code: "property.read", module: "property", description: "View properties, units and suites" },
  { code: "property.write", module: "property", description: "Create and edit properties, units and suites" },
  { code: "leasing.read", module: "leasing", description: "View leases and lease charges" },
  { code: "leasing.write", module: "leasing", description: "Create and edit leases and lease charges" },
  { code: "tenants.read", module: "tenants", description: "View tenant and resident records" },
  { code: "tenants.write", module: "tenants", description: "Create and edit tenant and resident records" },
  { code: "financials.read", module: "financials", description: "View GL accounts and financial records" },
  { code: "financials.write", module: "financials", description: "Post and edit financial records" },
  { code: "budgets.read", module: "budgets", description: "View budgets" },
  { code: "budgets.write", module: "budgets", description: "Create and edit draft budgets" },
  { code: "budgets.approve", module: "budgets", description: "Approve budgets" },
  { code: "operations.read", module: "operations", description: "View maintenance requests" },
  { code: "operations.write", module: "operations", description: "Create and edit maintenance requests" },
  { code: "vendors.read", module: "vendors", description: "View vendors" },
  { code: "vendors.write", module: "vendors", description: "Create and edit vendors" },
  { code: "documents.read", module: "documents", description: "View and download documents" },
  { code: "documents.write", module: "documents", description: "Upload and manage documents" },
  { code: "statements.read", module: "statements", description: "View operating statements" },
  { code: "statements.write", module: "statements", description: "Upload and edit operating statements" },
  { code: "statements.analyze", module: "statements", description: "Run operating statement analysis" },
  { code: "members.manage", module: "admin", description: "Invite members and assign roles" },
  { code: "settings.manage", module: "admin", description: "Manage organization settings" },
  { code: "audit.read", module: "admin", description: "View the audit history of changes" },
];

const ALL = PERMISSIONS.map((p) => p.code);
const ALL_READ = ALL.filter((c) => c.endsWith(".read"));

export const SYSTEM_ROLES: ReadonlyArray<{ key: SystemRoleKey; name: string; description: string }> = [
  { key: "owner", name: "Owner", description: "Full access, including billing and ownership transfer" },
  { key: "admin", name: "Administrator", description: "Full access to data and settings" },
  { key: "asset_manager", name: "Asset Manager", description: "Asset strategy, valuations, budgets and financial performance" },
  { key: "portfolio_manager", name: "Portfolio Manager", description: "Portfolio-level oversight, reporting and budget approval" },
  { key: "property_manager", name: "Property Manager", description: "Day-to-day operations, leasing, tenants and vendors" },
  { key: "analyst", name: "Analyst", description: "Read access to all data plus statement analysis" },
  { key: "viewer", name: "Viewer", description: "Read-only access to portfolios, properties and operations; no financials or tenant records" },
];

export const ROLE_PERMISSIONS: Record<SystemRoleKey, ReadonlyArray<PermissionCode>> = {
  owner: ALL,
  admin: ALL,
  asset_manager: [
    "portfolio.read", "portfolio.write", "property.read", "property.write",
    "leasing.read", "tenants.read", "financials.read", "financials.write",
    "budgets.read", "budgets.write", "budgets.approve", "operations.read",
    "vendors.read", "documents.read", "documents.write",
    "statements.read", "statements.write", "statements.analyze", "audit.read",
  ],
  portfolio_manager: [
    "portfolio.read", "portfolio.write", "property.read", "leasing.read",
    "tenants.read", "financials.read", "budgets.read", "budgets.approve",
    "operations.read", "vendors.read", "documents.read",
    "statements.read", "statements.analyze", "audit.read",
  ],
  property_manager: [
    "portfolio.read", "property.read", "property.write", "leasing.read", "leasing.write",
    "tenants.read", "tenants.write", "financials.read", "financials.write",
    "budgets.read", "budgets.write", "operations.read", "operations.write",
    "vendors.read", "vendors.write", "documents.read", "documents.write",
    "statements.read", "statements.write",
  ],
  // ALL_READ already includes audit.read.
  analyst: [...ALL_READ, "statements.analyze"],
  viewer: ["portfolio.read", "property.read", "operations.read"],
};
