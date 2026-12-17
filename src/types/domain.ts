/**
 * Domain types used by the UI and data-access layer.
 *
 * These mirror the PostgreSQL schema in supabase/migrations (camelCase here,
 * snake_case in SQL). Once a Supabase project exists, generate exact row types
 * with `npm run db:types` into src/types/database.ts and map them onto these.
 *
 * No enums, namespaces or other non-erasable syntax: this file is also loaded
 * directly by Node in scripts/generate-seed.ts.
 */

export type UUID = string;
/** ISO date, YYYY-MM-DD */
export type ISODate = string;

export type AssetClass = "multifamily" | "retail" | "office";
export type InvestmentStrategy = "core" | "core_plus" | "value_add" | "opportunistic" | "development";
export type PropertyStatus = "active" | "under_contract" | "in_development" | "disposed";
export type BusinessPlan = "core_hold" | "value_add" | "repositioning" | "lease_up" | "disposition";
export type SpaceType = "residential_unit" | "commercial_suite";
export type UnitStatus = "vacant" | "occupied" | "notice" | "down" | "model";
export type TenantType = "resident" | "commercial";
export type LeaseType = "residential" | "gross" | "modified_gross" | "nnn" | "percentage" | "ground";
export type LeaseStatus = "draft" | "pending" | "active" | "month_to_month" | "expired" | "terminated";
export type GLAccountType = "income" | "expense" | "asset" | "liability" | "equity";
export type BudgetStatus = "draft" | "submitted" | "approved" | "archived";
export type StatementType = "monthly" | "quarterly" | "annual" | "t12" | "ytd";
export type StatementSource = "generated" | "uploaded";
export type StatementStatus = "pending" | "processing" | "processed" | "failed" | "reviewed";
export type AnalysisStatus = "not_started" | "queued" | "running" | "completed" | "failed";
export type MaintenancePriority = "low" | "medium" | "high" | "emergency";
export type MaintenanceStatus = "open" | "assigned" | "in_progress" | "on_hold" | "completed" | "cancelled";
export type DocumentType =
  | "operating_statement" | "lease" | "budget" | "invoice"
  | "insurance_certificate" | "photo" | "other";

export interface Organization {
  id: UUID;
  name: string;
  slug: string;
  legalName: string;
  baseCurrency: string;
  fiscalYearStartMonth: number;
  timezone: string;
}

export interface Member {
  id: UUID;
  fullName: string;
  email: string;
  title: string;
  roleKey: string;
  status: "invited" | "active" | "suspended";
}

export interface Portfolio {
  id: UUID;
  organizationId: UUID;
  name: string;
  code: string;
  description: string;
  strategy: InvestmentStrategy;
  inceptionDate: ISODate;
  targetIrrPct: number;
}

export interface Property {
  id: UUID;
  organizationId: UUID;
  portfolioId: UUID;
  assetClass: AssetClass;
  name: string;
  code: string;
  addressLine1: string;
  city: string;
  stateRegion: string;
  postalCode: string;
  market: string;
  submarket: string;
  yearBuilt: number;
  rentableSf: number;
  unitCount: number;
  acquisitionDate: ISODate;
  acquisitionPrice: number;
  currentValuation: number;
  valuationDate: ISODate;
  debtBalance: number;
  businessPlan: BusinessPlan;
  status: PropertyStatus;
  propertyManagerName: string;
}

export interface Unit {
  id: UUID;
  organizationId: UUID;
  propertyId: UUID;
  unitNumber: string;
  spaceType: SpaceType;
  floor: string;
  floorPlan: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  rentableSf: number;
  marketRent: number; // monthly
  status: UnitStatus;
}

export interface Tenant {
  id: UUID;
  organizationId: UUID;
  tenantType: TenantType;
  displayName: string;
  legalName: string | null;
  contactFirstName: string | null;
  contactLastName: string | null;
  email: string | null;
  phone: string | null;
  industry: string | null;
}

export interface Lease {
  id: UUID;
  organizationId: UUID;
  propertyId: UUID;
  tenantId: UUID;
  unitIds: UUID[];
  leaseNumber: string;
  leaseType: LeaseType;
  status: LeaseStatus;
  startDate: ISODate;
  endDate: ISODate;
  baseRentMonthly: number;
  securityDeposit: number;
  annualEscalationPct: number | null;
}

export interface GLAccount {
  id: UUID;
  organizationId: UUID;
  accountNumber: string;
  name: string;
  accountType: GLAccountType;
  category: string;
  isNoi: boolean;
  sortOrder: number;
  /** contra accounts (vacancy, concessions) are stored negative */
  isContra: boolean;
}

export interface FinancialRecord {
  propertyId: UUID;
  glAccountId: UUID;
  period: ISODate; // first of month
  amount: number;
}

export interface Budget {
  id: UUID;
  organizationId: UUID;
  propertyId: UUID;
  fiscalYear: number;
  versionName: string;
  status: BudgetStatus;
}

export interface BudgetLine {
  budgetId: UUID;
  glAccountId: UUID;
  period: ISODate;
  amount: number;
}

export interface Vendor {
  id: UUID;
  organizationId: UUID;
  name: string;
  category: string;
  contactName: string;
  email: string;
  phone: string;
  insuranceExpiresOn: ISODate;
  status: "active" | "archived";
}

export interface MaintenanceRequest {
  id: UUID;
  organizationId: UUID;
  propertyId: UUID;
  unitId: UUID | null;
  vendorId: UUID | null;
  requestNumber: string;
  title: string;
  category: string;
  priority: MaintenancePriority;
  status: MaintenanceStatus;
  reportedAt: string; // ISO timestamp
  completedAt: string | null;
  estimatedCost: number | null;
}

export interface DocumentRecord {
  id: UUID;
  organizationId: UUID;
  storagePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  documentType: DocumentType;
  propertyId: UUID | null;
  uploadedAt: string;
  uploadedByName: string;
}

export interface OperatingStatement {
  id: UUID;
  organizationId: UUID;
  propertyId: UUID;
  statementType: StatementType;
  periodStart: ISODate;
  periodEnd: ISODate;
  source: StatementSource;
  documentId: UUID | null;
  status: StatementStatus;
  analysisStatus: AnalysisStatus;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  kind: "lease" | "maintenance" | "budget" | "document" | "system";
  read: boolean;
  href?: string;
}
