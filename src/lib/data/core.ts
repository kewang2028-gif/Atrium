import "server-only";
import { cache } from "react";
import type { FinancialCategory, MonthlyFinancials, ReportGroup, Section } from "@/lib/finance/statements";
import type { LeaseRecord, UnitRecord } from "@/lib/finance/metrics";
import type { LeaseStatus } from "@/lib/finance/leases";
import type {
  AssetClass, BusinessPlan, InvestmentStrategy, LeaseType, PropertyStatus, SpaceType, TenantType, UnitStatus,
} from "@/types/domain";
import { DataError, fetchAll, getDb, localDate, must, num, numOrNull, todayIso } from "./db";

// ---------------------------------------------------------------------------
// Row types used across modules
// ---------------------------------------------------------------------------

export interface PortfolioRow {
  id: string;
  name: string;
  code: string;
  description: string | null;
  strategy: InvestmentStrategy;
  inceptionDate: string | null;
  targetIrrPct: number | null;
  status: "active" | "archived";
}

export interface PropertyRow {
  id: string;
  portfolioId: string | null;
  portfolioName: string | null;
  assetClass: AssetClass;
  name: string;
  code: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  stateRegion: string;
  postalCode: string;
  market: string | null;
  submarket: string | null;
  yearBuilt: number | null;
  rentableSf: number | null;
  unitCount: number | null;
  acquisitionDate: string | null;
  acquisitionPrice: number | null;
  currentValuation: number | null;
  valuationDate: string | null;
  debtBalance: number;
  businessPlan: BusinessPlan;
  status: PropertyStatus;
  propertyManagerId: string | null;
  propertyManagerName: string | null;
  description: string | null;
  ownershipEntity: string | null;
  ownershipPct: number;
}

export interface UnitRow extends UnitRecord {
  unitNumber: string;
  spaceType: SpaceType;
  floor: string | null;
  floorPlan: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  status: UnitStatus;
}

export interface LeaseRow extends LeaseRecord {
  tenantName: string;
  tenantType: TenantType;
  leaseNumber: string;
  leaseType: LeaseType;
  moveInDate: string | null;
  securityDeposit: number;
  renewalOptionCount: number | null;
  renewalOptionTermMonths: number | null;
  renewalNoticeMonths: number | null;
  previousLeaseId: string | null;
  unitNumbers: string;
  rentableSf: number;
}

export interface GlAccountRow {
  id: string;
  accountNumber: string;
  name: string;
  accountType: string;
  category: string;
  assetClass: AssetClass | null;
  sortOrder: number;
  isActive: boolean;
}

// ---------------------------------------------------------------------------
// Loaders. React cache dedupes calls within one request; nothing is cached
// across requests, so every page reflects the latest saved data.
// ---------------------------------------------------------------------------

const PROPERTY_COLUMNS =
  "id, portfolio_id, asset_class, name, code, address_line1, address_line2, city, state_region, postal_code, market, submarket, year_built, rentable_sf, unit_count, acquisition_date, acquisition_price, current_valuation, valuation_date, debt_balance, business_plan, status, property_manager_id, description, ownership_entity, ownership_pct, portfolios(name), profiles(full_name)";

type RawProperty = Record<string, unknown> & { portfolios: { name: string } | null; profiles: { full_name: string | null } | null };

export function mapProperty(r: RawProperty): PropertyRow {
  return {
    id: String(r.id),
    portfolioId: (r.portfolio_id as string | null) ?? null,
    portfolioName: r.portfolios?.name ?? null,
    assetClass: r.asset_class as AssetClass,
    name: String(r.name),
    code: String(r.code),
    addressLine1: String(r.address_line1),
    addressLine2: (r.address_line2 as string | null) ?? null,
    city: String(r.city),
    stateRegion: String(r.state_region),
    postalCode: String(r.postal_code),
    market: (r.market as string | null) ?? null,
    submarket: (r.submarket as string | null) ?? null,
    yearBuilt: numOrNull(r.year_built),
    rentableSf: numOrNull(r.rentable_sf),
    unitCount: numOrNull(r.unit_count),
    acquisitionDate: (r.acquisition_date as string | null) ?? null,
    acquisitionPrice: numOrNull(r.acquisition_price),
    currentValuation: numOrNull(r.current_valuation),
    valuationDate: (r.valuation_date as string | null) ?? null,
    debtBalance: num(r.debt_balance),
    businessPlan: r.business_plan as BusinessPlan,
    status: r.status as PropertyStatus,
    propertyManagerId: (r.property_manager_id as string | null) ?? null,
    propertyManagerName: r.profiles?.full_name ?? null,
    description: (r.description as string | null) ?? null,
    ownershipEntity: (r.ownership_entity as string | null) ?? null,
    ownershipPct: num(r.ownership_pct),
  };
}

export const loadProperties = cache(async (): Promise<PropertyRow[]> => {
  const { supabase, orgId } = await getDb();
  const rows = await fetchAll<RawProperty>("properties", (from, to) =>
    supabase.from("properties").select(PROPERTY_COLUMNS).eq("organization_id", orgId).order("name").order("id").range(from, to) as never,
  );
  return rows.map(mapProperty);
});

export const loadPortfolios = cache(async (): Promise<PortfolioRow[]> => {
  const { supabase, orgId } = await getDb();
  const data = must("portfolios", await supabase
    .from("portfolios")
    .select("id, name, code, description, strategy, inception_date, target_irr_pct, status")
    .eq("organization_id", orgId)
    .order("name"));
  return (data as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    name: String(r.name),
    code: String(r.code),
    description: (r.description as string | null) ?? null,
    strategy: r.strategy as InvestmentStrategy,
    inceptionDate: (r.inception_date as string | null) ?? null,
    targetIrrPct: numOrNull(r.target_irr_pct),
    status: r.status as "active" | "archived",
  }));
});

export const loadCategories = cache(async (): Promise<FinancialCategory[]> => {
  const { supabase } = await getDb();
  const data = must("financial categories", await supabase
    .from("financial_categories")
    .select("code, name, section, report_group, is_contra, sort_order")
    .order("sort_order"));
  return (data as Array<Record<string, unknown>>).map((r) => ({
    code: String(r.code),
    name: String(r.name),
    section: r.section as Section,
    reportGroup: r.report_group as ReportGroup,
    isContra: Boolean(r.is_contra),
    sortOrder: num(r.sort_order),
  }));
});

export const loadGlAccounts = cache(async (): Promise<GlAccountRow[]> => {
  const { supabase, orgId } = await getDb();
  const data = must("chart of accounts", await supabase
    .from("gl_accounts")
    .select("id, account_number, name, account_type, category, asset_class, sort_order, is_active")
    .eq("organization_id", orgId)
    .order("sort_order")
    .order("account_number"));
  return (data as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    accountNumber: String(r.account_number),
    name: String(r.name),
    accountType: String(r.account_type),
    category: String(r.category),
    assetClass: (r.asset_class as AssetClass | null) ?? null,
    sortOrder: num(r.sort_order),
    isActive: Boolean(r.is_active),
  }));
});

function mapMonthly(r: Record<string, unknown>): MonthlyFinancials {
  return {
    propertyId: String(r.property_id),
    period: String(r.period),
    grossPotentialRent: num(r.gross_potential_rent),
    vacancyLoss: num(r.vacancy_loss),
    rentAdjustments: num(r.rent_adjustments),
    otherIncome: num(r.other_income),
    totalRevenue: num(r.total_revenue),
    operatingExpenses: num(r.operating_expenses),
    noi: num(r.noi),
    capital: num(r.capital),
  };
}

const MONTHLY_COLUMNS =
  "property_id, period, gross_potential_rent, vacancy_loss, rent_adjustments, other_income, total_revenue, operating_expenses, noi, capital";

/** Monthly actual summaries (SQL-aggregated) for the active organization. */
export const loadMonthlyActuals = cache(async (from?: string, to?: string): Promise<MonthlyFinancials[]> => {
  const { supabase, orgId } = await getDb();
  const rows = await fetchAll<Record<string, unknown>>("monthly financials", (a, b) => {
    let q = supabase.from("v_property_monthly_financials").select(MONTHLY_COLUMNS).eq("organization_id", orgId);
    if (from) q = q.gte("period", from);
    if (to) q = q.lte("period", to);
    return q.order("period").order("property_id").range(a, b) as never;
  });
  return rows.map(mapMonthly);
});

/** Monthly budget-of-record summaries (latest approved version per property and year). */
export const loadMonthlyBudget = cache(async (from?: string, to?: string): Promise<MonthlyFinancials[]> => {
  const { supabase, orgId } = await getDb();
  const rows = await fetchAll<Record<string, unknown>>("monthly budgets", (a, b) => {
    let q = supabase.from("v_property_monthly_budget").select(MONTHLY_COLUMNS).eq("organization_id", orgId);
    if (from) q = q.gte("period", from);
    if (to) q = q.lte("period", to);
    return q.order("period").order("property_id").range(a, b) as never;
  });
  return rows.map(mapMonthly);
});

/**
 * The latest month with recorded actuals that has ended. The current calendar
 * month is always treated as open: a partial entry posted mid-month must not
 * become the reporting "as of" month and pull a half-empty month into T12.
 */
export const loadLatestClosedPeriod = cache(async (): Promise<string | null> => {
  const { supabase, orgId } = await getDb();
  const currentMonth = `${(await todayIso()).slice(0, 7)}-01`;
  // Read the GL table directly: every posting belongs to a monthly summary row, and
  // the (organization_id, period) index answers this without aggregating the view
  // (about 14 ms instead of 330 ms at 300 properties; scripts/perf/scale-test.sql).
  // RLS on financial_records applies the same property scope as the view.
  const res = await supabase
    .from("financial_records")
    .select("period")
    .eq("organization_id", orgId)
    .lt("period", currentMonth)
    .order("period", { ascending: false })
    .limit(1);
  if (res.error) throw new DataError("the latest reporting period", res.error);
  return (res.data?.[0]?.period as string | undefined) ?? null;
});

export function mapUnit(r: Record<string, unknown>): UnitRow {
  return {
    id: String(r.id),
    propertyId: String(r.property_id),
    unitNumber: String(r.unit_number),
    spaceType: r.space_type as SpaceType,
    floor: (r.floor as string | null) ?? null,
    floorPlan: (r.floor_plan as string | null) ?? null,
    bedrooms: numOrNull(r.bedrooms),
    bathrooms: numOrNull(r.bathrooms),
    rentableSf: num(r.rentable_sf),
    marketRent: numOrNull(r.market_rent),
    status: r.status as UnitStatus,
  };
}

export const UNIT_COLUMNS = "id, property_id, unit_number, space_type, floor, floor_plan, bedrooms, bathrooms, rentable_sf, market_rent, status";

/** Units and suites; all properties when `propertyId` is omitted. */
export const loadUnits = cache(async (propertyId?: string): Promise<UnitRow[]> => {
  const { supabase, orgId } = await getDb();
  const rows = await fetchAll<Record<string, unknown>>("units", (a, b) => {
    let q = supabase.from("units").select(UNIT_COLUMNS).eq("organization_id", orgId);
    if (propertyId) q = q.eq("property_id", propertyId);
    return q.order("property_id").order("unit_number").range(a, b) as never;
  });
  return rows.map(mapUnit);
});

export function mapLease(r: Record<string, unknown>): LeaseRow {
  return {
    id: String(r.id),
    propertyId: String(r.property_id),
    tenantId: String(r.tenant_id),
    tenantName: String(r.tenant_name),
    tenantType: r.tenant_type as TenantType,
    leaseNumber: String(r.lease_number),
    leaseType: r.lease_type as LeaseType,
    status: r.status as LeaseStatus,
    startDate: String(r.start_date),
    endDate: (r.end_date as string | null) ?? null,
    moveInDate: (r.move_in_date as string | null) ?? null,
    moveOutDate: (r.move_out_date as string | null) ?? null,
    baseRentMonthly: num(r.base_rent_monthly),
    securityDeposit: num(r.security_deposit),
    escalationPct: numOrNull(r.annual_escalation_pct),
    renewalOptionCount: numOrNull(r.renewal_option_count),
    renewalOptionTermMonths: numOrNull(r.renewal_option_term_months),
    renewalNoticeMonths: numOrNull(r.renewal_notice_months),
    isRenewal: Boolean(r.is_renewal),
    previousLeaseId: (r.previous_lease_id as string | null) ?? null,
    tiAllowance: numOrNull(r.ti_allowance),
    leasingCommission: numOrNull(r.leasing_commission),
    unitIds: (r.unit_ids as string[] | null) ?? [],
    unitNumbers: String(r.unit_numbers ?? ""),
    rentableSf: num(r.rentable_sf),
  };
}

/**
 * Leases with their spaces (v_lease_details). `currentOnly` limits to active
 * and month-to-month leases; history is needed for occupancy trends,
 * renewals and turnover.
 */
export const loadLeases = cache(async (propertyId?: string, currentOnly = false): Promise<LeaseRow[]> => {
  const { supabase, orgId } = await getDb();
  const rows = await fetchAll<Record<string, unknown>>("leases", (a, b) => {
    let q = supabase.from("v_lease_details").select("*").eq("organization_id", orgId);
    if (propertyId) q = q.eq("property_id", propertyId);
    if (currentOnly) q = q.in("status", ["active", "month_to_month"]);
    return q.order("start_date").order("id").range(a, b) as never;
  });
  return rows.map(mapLease);
});

export interface ReceivableRow {
  propertyId: string;
  leaseId: string;
  period: string;
  billedAmount: number;
  collectedAmount: number;
}

export const loadReceivables = cache(async (from: string, to: string, propertyId?: string): Promise<ReceivableRow[]> => {
  const { supabase, orgId } = await getDb();
  const rows = await fetchAll<Record<string, unknown>>("rent receivables", (a, b) => {
    let q = supabase.from("rent_receivables").select("property_id, lease_id, period, billed_amount, collected_amount")
      .eq("organization_id", orgId).gte("period", from).lte("period", to);
    if (propertyId) q = q.eq("property_id", propertyId);
    return q.order("period").order("lease_id").range(a, b) as never;
  });
  return rows.map((r) => ({
    propertyId: String(r.property_id), leaseId: String(r.lease_id), period: String(r.period),
    billedAmount: num(r.billed_amount), collectedAmount: num(r.collected_amount),
  }));
});

export const loadTenantSales = cache(async (from: string, to: string, propertyId?: string) => {
  const { supabase, orgId } = await getDb();
  const rows = await fetchAll<Record<string, unknown>>("tenant sales", (a, b) => {
    let q = supabase.from("tenant_sales").select("property_id, lease_id, period, gross_sales")
      .eq("organization_id", orgId).gte("period", from).lte("period", to);
    if (propertyId) q = q.eq("property_id", propertyId);
    return q.order("period").order("lease_id").range(a, b) as never;
  });
  return rows.map((r) => ({ propertyId: String(r.property_id), leaseId: String(r.lease_id), period: String(r.period), grossSales: num(r.gross_sales) }));
});

/** Category-level actuals (v_property_category_actuals). */
export const loadCategoryActuals = cache(async (from: string, to: string, propertyId?: string) => {
  const { supabase, orgId } = await getDb();
  const rows = await fetchAll<Record<string, unknown>>("category actuals", (a, b) => {
    let q = supabase.from("v_property_category_actuals").select("property_id, period, category, amount")
      .eq("organization_id", orgId).gte("period", from).lte("period", to);
    if (propertyId) q = q.eq("property_id", propertyId);
    return q.order("period").order("property_id").order("category").range(a, b) as never;
  });
  return rows.map((r) => ({ propertyId: String(r.property_id), period: String(r.period), category: String(r.category), amount: num(r.amount) }));
});

export const loadCategoryBudget = cache(async (from: string, to: string, propertyId?: string) => {
  const { supabase, orgId } = await getDb();
  const rows = await fetchAll<Record<string, unknown>>("category budget", (a, b) => {
    let q = supabase.from("v_property_category_budget").select("property_id, period, category, amount")
      .eq("organization_id", orgId).gte("period", from).lte("period", to);
    if (propertyId) q = q.eq("property_id", propertyId);
    return q.order("period").order("property_id").order("category").range(a, b) as never;
  });
  return rows.map((r) => ({ propertyId: String(r.property_id), period: String(r.period), category: String(r.category), amount: num(r.amount) }));
});

export interface OpenWorkOrderRow {
  id: string;
  propertyId: string;
  requestNumber: string;
  title: string;
  priority: "low" | "medium" | "high" | "emergency";
  status: string;
  reportedAt: string;
}

export const loadOpenWorkOrders = cache(async (): Promise<OpenWorkOrderRow[]> => {
  const { supabase, orgId, session } = await getDb();
  const tz = session.active.organization.timezone;
  const rows = await fetchAll<Record<string, unknown>>("open work orders", (a, b) =>
    supabase.from("maintenance_requests").select("id, property_id, request_number, title, priority, status, reported_at")
      .eq("organization_id", orgId).not("status", "in", "(completed,cancelled)")
      .order("reported_at").order("id").range(a, b) as never,
  );
  return rows.map((r) => ({
    id: String(r.id), propertyId: String(r.property_id), requestNumber: String(r.request_number), title: String(r.title),
    priority: r.priority as OpenWorkOrderRow["priority"], status: String(r.status), reportedAt: localDate(String(r.reported_at), tz),
  }));
});
