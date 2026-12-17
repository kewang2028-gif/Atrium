import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import { dedupeMonthly } from "@/lib/finance/aggregate";
import { contractRentOn, rolloverSchedule, walt } from "@/lib/finance/leases";
import { fromCents, toCents } from "@/lib/finance/money";
import {
  collections, leasingActivity, leasingCosts, occupancyOn, occupancyTrend, physicalOccupancy, rentMetrics, salesPerSf,
  tenantConcentration, vacancyExposure,
} from "@/lib/finance/metrics";
import {
  addMonths, addMonthsToDate, endOfMonth, fiscalYearOf, fiscalYearPeriods, periodRange, toPeriod, ytdPeriods, type Period,
} from "@/lib/finance/periods";
import { buildStatement, economicOccupancy, sumFinancials, type StatementLine } from "@/lib/finance/statements";
import {
  loadCategories, loadCategoryActuals, loadCategoryBudget, loadGlAccounts, loadLatestClosedPeriod, loadLeases,
  loadMonthlyActuals, loadMonthlyBudget, loadProperties, loadReceivables, loadTenantSales, loadUnits, type GlAccountRow,
  type PropertyRow,
} from "./core";
import { DataError, fetchAll, getDb, localDate, localDateTime, must, num, todayIso } from "./db";
import { getPerformance } from "./reporting";

export interface MemberOption {
  id: string;
  name: string;
  roleName: string;
}

export const loadMembers = cache(async (): Promise<MemberOption[]> => {
  const { supabase, orgId } = await getDb();
  const data = must("members", await supabase
    .from("organization_members")
    .select("user_id, status, profiles(full_name, email), roles(name)")
    .eq("organization_id", orgId)
    .eq("status", "active"));
  return (data as unknown as Array<{ user_id: string; profiles: { full_name: string | null; email: string } | null; roles: { name: string } | null }>)
    .map((m) => ({ id: m.user_id, name: m.profiles?.full_name ?? m.profiles?.email ?? "Unknown", roleName: m.roles?.name ?? "" }))
    .sort((a, b) => a.name.localeCompare(b.name));
});

// ---------------------------------------------------------------------------
// Directory
// ---------------------------------------------------------------------------

export interface DirectoryRow {
  id: string;
  name: string;
  code: string;
  assetClass: PropertyRow["assetClass"];
  city: string;
  stateRegion: string;
  market: string | null;
  portfolioId: string | null;
  portfolioName: string | null;
  status: PropertyRow["status"];
  businessPlan: PropertyRow["businessPlan"];
  size: number | null;
  sizeUnit: "units" | "SF";
  physicalOccupancy: number | null;
  value: number | null;
  t12Noi: number | null;
  yieldOnValue: number | null;
  managerName: string | null;
}

export async function getAssetDirectory() {
  const perf = await getPerformance({});
  const rows: DirectoryRow[] = perf.selected.map((s) => ({
    id: s.property.id,
    name: s.property.name,
    code: s.property.code,
    assetClass: s.property.assetClass,
    city: s.property.city,
    stateRegion: s.property.stateRegion,
    market: s.property.market,
    portfolioId: s.property.portfolioId,
    portfolioName: s.property.portfolioName,
    status: s.property.status,
    businessPlan: s.property.businessPlan,
    size: s.occupancy.total || (s.property.assetClass === "multifamily" ? s.property.unitCount : s.property.rentableSf),
    sizeUnit: s.property.assetClass === "multifamily" ? "units" : "SF",
    physicalOccupancy: s.occupancy.physical,
    value: s.property.currentValuation,
    t12Noi: s.t12Noi,
    yieldOnValue: s.yieldOnValue,
    managerName: s.property.propertyManagerName,
  }));
  const { session } = await getDb();
  return {
    rows, portfolios: perf.portfolios, latestClosed: perf.latestClosed, canViewFinancials: perf.canViewFinancials,
    canWrite: session.active.permissions.includes("property.write"),
  };
}

// ---------------------------------------------------------------------------
// Property profile
// ---------------------------------------------------------------------------

export async function getProperty(propertyId: string): Promise<PropertyRow> {
  if (!/^[0-9a-f-]{36}$/i.test(propertyId)) notFound();
  const property = (await loadProperties()).find((p) => p.id === propertyId);
  if (!property) notFound();
  return property;
}

export interface PropertyHeader {
  property: PropertyRow;
  latestClosed: Period | null;
  today: string;
  occupancy: { physical: number | null; basis: "units" | "sf"; occupied: number; total: number; units: number; rentableSf: number };
  t12: { noi: number; revenue: number; opex: number; months: number } | null;
  openWorkOrders: number | null;
  currentLeases: number | null;
  annualContractRent: number | null;
}

export async function getPropertyHeader(propertyId: string): Promise<PropertyHeader> {
  const { session } = await getDb();
  const has = (p: string) => session.active.permissions.includes(p as never);
  const property = await getProperty(propertyId);
  const today = await todayIso();
  const [latestClosed, units, leases] = await Promise.all([
    has("financials.read") ? loadLatestClosedPeriod() : Promise.resolve(null),
    loadUnits(propertyId),
    has("leasing.read") ? loadLeases(propertyId) : Promise.resolve([]),
  ]);
  const snap = occupancyOn(units, leases, today);
  let t12: PropertyHeader["t12"] = null;
  if (latestClosed) {
    const rows = (await loadMonthlyActuals(addMonths(latestClosed, -11), latestClosed)).filter((r) => r.propertyId === propertyId);
    const t = sumFinancials(dedupeMonthly(rows).rows);
    t12 = { noi: t.noi, revenue: t.totalRevenue, opex: t.operatingExpenses, months: t.months };
  }
  let openWorkOrders: number | null = null;
  if (has("operations.read")) {
    const { supabase, orgId } = await getDb();
    const res = await supabase.from("maintenance_requests").select("id", { count: "exact", head: true })
      .eq("organization_id", orgId).eq("property_id", propertyId).not("status", "in", "(completed,cancelled)");
    openWorkOrders = res.count ?? 0;
  }
  const current = leases.filter((l) => l.status === "active" || l.status === "month_to_month");
  return {
    property,
    latestClosed,
    today,
    occupancy: {
      physical: has("leasing.read") ? physicalOccupancy(snap, property.assetClass) : null,
      basis: property.assetClass === "multifamily" ? "units" : "sf",
      occupied: property.assetClass === "multifamily" ? snap.occupiedUnits : snap.occupiedSf,
      total: property.assetClass === "multifamily" ? snap.totalUnits : snap.rentableSf,
      units: snap.totalUnits,
      rentableSf: snap.rentableSf,
    },
    t12,
    openWorkOrders,
    currentLeases: has("leasing.read") ? current.length : null,
    annualContractRent: has("leasing.read") ? fromCents(toCents(snap.contractRentMonthly) * 12) : null,
  };
}

// ---- Financial performance tab --------------------------------------------

export interface ManualEntry {
  id: string;
  period: string;
  accountNumber: string;
  accountName: string;
  amount: number;
  description: string | null;
  createdAt: string;
}

export async function getPropertyFinancials(propertyId: string, params: Record<string, string | string[] | undefined>) {
  const property = await getProperty(propertyId);
  const latestClosed = await loadLatestClosedPeriod();
  const glAccounts = await loadGlAccounts();
  const categories = await loadCategories();
  if (!latestClosed) {
    return { property, latestClosed, statement: null, monthly: [], window: null, glAccounts, manualEntries: [] as ManualEntry[], categories };
  }
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const presetRaw = one(params.period);
  const preset = presetRaw === "ytd" || presetRaw === "month" ? presetRaw : "t12";
  let asOf = toPeriod(one(params.asOf) ?? null) ?? latestClosed;
  if (asOf > latestClosed) asOf = latestClosed;
  // YTD follows the organization's fiscal year, as on the Overview.
  const { session } = await getDb();
  const from = preset === "t12" ? addMonths(asOf, -11) : preset === "ytd" ? ytdPeriods(asOf, session.active.organization.fiscalYearStartMonth)[0]! : asOf;
  const periods = periodRange(from, asOf);
  const priorFrom = addMonths(from, -12);
  const priorTo = addMonths(asOf, -12);
  const historyFrom = addMonths(asOf, -23);

  const [actual, budget, prior, monthlyActual, monthlyBudget] = await Promise.all([
    loadCategoryActuals(from, asOf, propertyId),
    loadCategoryBudget(from, asOf, propertyId),
    loadCategoryActuals(priorFrom, priorTo, propertyId),
    loadMonthlyActuals(historyFrom, asOf),
    loadMonthlyBudget(historyFrom, asOf),
  ]);
  const budgetPeriods = new Set(budget.map((b) => b.period));
  const fullyBudgeted = periods.every((p) => budgetPeriods.has(p));
  // The prior-year column is shown only when it is like-for-like: every month
  // with actuals now has actuals a year earlier, and no others.
  const actualMonths = new Set(actual.map((a) => a.period));
  const priorMonths = new Set(prior.map((p) => p.period));
  const priorComparable = actualMonths.size > 0 && priorMonths.size === actualMonths.size
    && [...actualMonths].every((p) => priorMonths.has(addMonths(p, -12)));
  const statement: StatementLine[] = buildStatement({
    categories,
    actual: actual.map((a) => ({ category: a.category, amount: a.amount })),
    budget: fullyBudgeted ? budget.map((b) => ({ category: b.category, amount: b.amount })) : null,
    prior: priorComparable ? prior.map((p) => ({ category: p.category, amount: p.amount })) : null,
  });
  const mine = monthlyActual.filter((r) => r.propertyId === propertyId);
  const mineBudget = monthlyBudget.filter((r) => r.propertyId === propertyId);
  const monthly = periodRange(historyFrom, asOf).map((p) => {
    const a = mine.find((r) => r.period === p);
    const b = mineBudget.find((r) => r.period === p);
    return {
      period: p,
      revenue: a?.totalRevenue ?? null,
      opex: a?.operatingExpenses ?? null,
      noi: a?.noi ?? null,
      budgetNoi: b?.noi ?? null,
      gpr: a?.grossPotentialRent ?? null,
      vacancy: a?.vacancyLoss ?? null,
      economicOccupancy: a && a.grossPotentialRent > 0 ? (a.grossPotentialRent + a.vacancyLoss + a.rentAdjustments) / a.grossPotentialRent : null,
    };
  });

  const { supabase, orgId } = await getDb();
  const tz = session.active.organization.timezone;
  const manual = must("manual entries", await supabase
    .from("financial_records")
    .select("id, period, amount, description, created_at, gl_accounts(account_number, name)")
    .eq("organization_id", orgId).eq("property_id", propertyId).eq("source", "manual")
    .order("created_at", { ascending: false }).limit(50));
  const manualEntries: ManualEntry[] = (manual as unknown as Array<Record<string, unknown> & { gl_accounts: { account_number: string; name: string } | null }>).map((m) => ({
    id: String(m.id), period: String(m.period), amount: num(m.amount), description: (m.description as string | null) ?? null,
    createdAt: localDate(String(m.created_at), tz), accountNumber: m.gl_accounts?.account_number ?? "", accountName: m.gl_accounts?.name ?? "",
  }));

  return {
    property,
    latestClosed,
    statement,
    fullyBudgeted,
    hasPrior: priorComparable,
    monthly,
    window: { preset, asOf, from, periods },
    glAccounts,
    manualEntries,
    categories,
    sourceStatements: await loadPostedStatements(propertyId),
  };
}

export interface PostedStatement {
  id: string;
  statementType: string;
  periodStart: string;
  periodEnd: string;
  basis: "actual" | "budget";
  postingTarget: string | null;
  approvedAt: string | null;
  recordCount: number;
  replaced: number;
  document: { id: string; fileName: string } | null;
}

/**
 * Approved uploaded statements for a property, with the number of ledger
 * records each one posted and its source file. Null when the role cannot see
 * operating statements (the ledger still shows the figures).
 */
export async function loadPostedStatements(propertyId: string): Promise<PostedStatement[] | null> {
  const { supabase, orgId, session } = await getDb();
  if (!session.active.permissions.includes("statements.read")) return null;
  const rows = must("approved statements", await supabase
    .from("operating_statements")
    .select("id, statement_type, period_start, period_end, basis, posting_target, approved_at, replaced_record_count, documents(id, file_name)")
    .eq("organization_id", orgId).eq("property_id", propertyId).eq("source", "uploaded").eq("status", "approved")
    .order("period_start", { ascending: false }).limit(50)) as unknown as Array<Record<string, unknown>>;
  const counts = new Map<string, number>();
  if (rows.length && session.active.permissions.includes("financials.read")) {
    const { data } = await supabase.from("financial_records").select("operating_statement_id")
      .eq("organization_id", orgId).in("operating_statement_id", rows.map((r) => String(r.id)));
    for (const r of data ?? []) counts.set(String(r.operating_statement_id), (counts.get(String(r.operating_statement_id)) ?? 0) + 1);
  }
  return rows.map((r) => {
    const doc = r.documents as { id: string; file_name: string } | null;
    return {
      id: String(r.id), statementType: String(r.statement_type), periodStart: String(r.period_start), periodEnd: String(r.period_end),
      basis: (r.basis as "actual" | "budget") ?? "actual", postingTarget: (r.posting_target as string | null) ?? null,
      approvedAt: (r.approved_at as string | null) ?? null, recordCount: counts.get(String(r.id)) ?? 0,
      replaced: num(r.replaced_record_count), document: doc ? { id: String(doc.id), fileName: String(doc.file_name) } : null,
    };
  });
}

// ---- Budget tab -------------------------------------------------------------

export interface BudgetSummary {
  id: string;
  fiscalYear: number;
  versionName: string;
  status: "draft" | "submitted" | "approved" | "archived";
  approvedAt: string | null;
  notes: string | null;
  isOfRecord: boolean;
  totals: { revenue: number; opex: number; noi: number; capital: number };
}

export async function getPropertyBudgets(propertyId: string, params: Record<string, string | string[] | undefined>) {
  const property = await getProperty(propertyId);
  const { supabase, orgId, session } = await getDb();
  const [glAccounts, categories, latestClosed] = await Promise.all([loadGlAccounts(), loadCategories(), loadLatestClosedPeriod()]);
  const fyStart = session.active.organization.fiscalYearStartMonth;

  const budgetsRaw = must("budgets", await supabase
    .from("budgets")
    .select("id, fiscal_year, version_name, status, approved_at, notes")
    .eq("organization_id", orgId).eq("property_id", propertyId)
    .order("fiscal_year", { ascending: false }).order("version_name"));
  const ofRecord = must("budget of record", await supabase.from("v_budget_of_record").select("budget_id").eq("organization_id", orgId).eq("property_id", propertyId));
  const recordIds = new Set((ofRecord as Array<{ budget_id: string }>).map((r) => r.budget_id));
  const budgetIds = (budgetsRaw as Array<{ id: string }>).map((b) => b.id);

  const lines = budgetIds.length
    ? await fetchAll<Record<string, unknown>>("budget lines", (a, b) =>
        supabase.from("budget_lines").select("budget_id, gl_account_id, period, amount").eq("organization_id", orgId)
          .in("budget_id", budgetIds).order("budget_id").order("period").order("gl_account_id").range(a, b) as never)
    : [];
  const sectionOf = new Map(categories.map((c) => [c.code, c.section]));
  const accountCategory = new Map(glAccounts.map((g) => [g.id, g.category]));
  const totalsFor = (budgetId: string) => {
    let rev = 0, opex = 0, cap = 0;
    for (const l of lines) {
      if (l.budget_id !== budgetId) continue;
      const s = sectionOf.get(accountCategory.get(String(l.gl_account_id)) ?? "");
      const c = toCents(l.amount as number);
      if (s === "revenue") rev += c;
      else if (s === "operating_expense") opex += c;
      else if (s === "capital") cap += c;
    }
    return { revenue: fromCents(rev), opex: fromCents(opex), noi: fromCents(rev - opex), capital: fromCents(cap) };
  };
  const budgets: BudgetSummary[] = (budgetsRaw as Array<Record<string, unknown>>).map((b) => ({
    id: String(b.id),
    fiscalYear: num(b.fiscal_year),
    versionName: String(b.version_name),
    status: b.status as BudgetSummary["status"],
    approvedAt: b.approved_at ? localDate(String(b.approved_at), session.active.organization.timezone) : null,
    notes: (b.notes as string | null) ?? null,
    isOfRecord: recordIds.has(String(b.id)),
    totals: totalsFor(String(b.id)),
  }));

  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const requested = one(params.budget);
  const selected = budgets.find((b) => b.id === requested) ?? budgets.find((b) => b.isOfRecord && latestClosed && b.fiscalYear === fiscalYearOf(latestClosed, fyStart)) ?? budgets[0] ?? null;

  let grid: { periods: Period[]; rows: Array<{ account: GlAccountRow; amounts: Array<number | null> }> } | null = null;
  let comparison: { rows: StatementLine[]; periodsWithActuals: number; through: Period | null } | null = null;
  if (selected) {
    const periods = fiscalYearPeriods(selected.fiscalYear, fyStart);
    const mine = lines.filter((l) => l.budget_id === selected.id);
    const relevant = glAccounts.filter((g) => g.isActive && sectionOf.get(g.category) !== "non_operating" && (!g.assetClass || g.assetClass === property.assetClass));
    grid = {
      periods,
      rows: relevant.map((account) => ({
        account,
        amounts: periods.map((p) => {
          const line = mine.find((l) => l.gl_account_id === account.id && l.period === p);
          return line ? num(line.amount) : null;
        }),
      })),
    };
    // Budget vs actual for the months of this fiscal year that have closed.
    const closed = latestClosed ? periods.filter((p) => p <= latestClosed) : [];
    if (closed.length) {
      const actual = await loadCategoryActuals(closed[0]!, closed[closed.length - 1]!, propertyId);
      const budgetByCat = new Map<string, number>();
      for (const l of mine) {
        if (!closed.includes(String(l.period))) continue;
        const cat = accountCategory.get(String(l.gl_account_id));
        if (cat) budgetByCat.set(cat, (budgetByCat.get(cat) ?? 0) + toCents(l.amount as number));
      }
      comparison = {
        rows: buildStatement({
          categories,
          actual: actual.map((a) => ({ category: a.category, amount: a.amount })),
          budget: [...budgetByCat.entries()].map(([category, c]) => ({ category, amount: fromCents(c) })),
          prior: null,
        }),
        periodsWithActuals: new Set(actual.map((a) => a.period)).size,
        through: closed[closed.length - 1]!,
      };
    }
  }
  return { property, budgets, selected, grid, comparison, latestClosed, fiscalYearStartMonth: fyStart };
}

// ---- Capital expenditures tab ----------------------------------------------

export interface CapitalProject {
  id: string;
  projectNumber: string;
  name: string;
  description: string | null;
  category: "capital_expenditures" | "tenant_improvements" | "leasing_commissions";
  status: "planned" | "approved" | "in_progress" | "completed" | "on_hold" | "cancelled";
  approvedBudget: number;
  actualSpend: number;
  remaining: number;
  startDate: string | null;
  targetCompletionDate: string | null;
  completedDate: string | null;
  costs: Array<{ id: string; costDate: string; amount: number; description: string | null; invoiceNumber: string | null; vendorId: string | null; vendorName: string | null }>;
}

export async function getPropertyCapex(propertyId: string) {
  const property = await getProperty(propertyId);
  const { supabase, orgId } = await getDb();
  const [projects, summary, costs, vendors] = await Promise.all([
    supabase.from("capital_projects").select("id, project_number, name, description, category, status, approved_budget, start_date, target_completion_date, completed_date")
      .eq("organization_id", orgId).eq("property_id", propertyId).order("start_date", { ascending: false, nullsFirst: true }),
    supabase.from("v_capital_project_summary").select("project_id, actual_spend, remaining_budget").eq("organization_id", orgId).eq("property_id", propertyId),
    fetchAll<Record<string, unknown>>("capital costs", (a, b) =>
      supabase.from("capital_project_costs").select("id, project_id, cost_date, amount, description, invoice_number, vendor_id, vendors(name), capital_projects!inner(property_id)")
        .eq("organization_id", orgId).eq("capital_projects.property_id", propertyId).order("cost_date").order("id").range(a, b) as never),
    supabase.from("vendors").select("id, name").eq("organization_id", orgId).eq("status", "active").order("name"),
  ]);
  if (projects.error) throw new DataError("capital projects", projects.error);
  if (summary.error) throw new DataError("capital project totals", summary.error);
  const sum = new Map((summary.data ?? []).map((s) => [String(s.project_id), s]));
  const list: CapitalProject[] = (projects.data ?? []).map((p) => {
    const s = sum.get(String(p.id));
    return {
      id: String(p.id), projectNumber: String(p.project_number), name: String(p.name), description: (p.description as string | null) ?? null,
      category: p.category as CapitalProject["category"], status: p.status as CapitalProject["status"],
      approvedBudget: num(p.approved_budget), actualSpend: num(s?.actual_spend), remaining: num(s?.remaining_budget),
      startDate: (p.start_date as string | null) ?? null, targetCompletionDate: (p.target_completion_date as string | null) ?? null,
      completedDate: (p.completed_date as string | null) ?? null,
      costs: costs.filter((c) => c.project_id === p.id).map((c) => ({
        id: String(c.id), costDate: String(c.cost_date), amount: num(c.amount), description: (c.description as string | null) ?? null,
        invoiceNumber: (c.invoice_number as string | null) ?? null, vendorId: (c.vendor_id as string | null) ?? null,
        vendorName: (c.vendors as { name: string } | null)?.name ?? null,
      })),
    };
  });
  const active = list.filter((p) => p.status !== "cancelled");
  return {
    property,
    projects: list,
    vendors: (vendors.data ?? []).map((v) => ({ id: String(v.id), name: String(v.name) })),
    totals: {
      approved: fromCents(active.reduce((s, p) => s + toCents(p.approvedBudget), 0)),
      spent: fromCents(active.reduce((s, p) => s + toCents(p.actualSpend), 0)),
      remaining: fromCents(active.reduce((s, p) => s + toCents(p.remaining), 0)),
      overBudget: active.filter((p) => p.remaining < 0).length,
    },
  };
}

// ---- Asset-class metrics tab ----------------------------------------------

export async function getPropertyMetrics(propertyId: string) {
  const property = await getProperty(propertyId);
  const { session } = await getDb();
  const has = (p: string) => session.active.permissions.includes(p as never);
  const today = await todayIso();
  const [units, leases, latestClosed] = await Promise.all([
    loadUnits(propertyId),
    has("leasing.read") ? loadLeases(propertyId) : Promise.resolve([]),
    has("financials.read") ? loadLatestClosedPeriod() : Promise.resolve(null),
  ]);
  const snap = occupancyOn(units, leases, today);
  const rent = rentMetrics(snap, units);
  const yearAgo = addMonthsToDate(today, -12);
  const activity = leasingActivity(leases, units.length, yearAgo, today);
  const trendPeriods = periodRange(addMonths(toPeriod(today)!, -24), addMonths(toPeriod(today)!, -1));
  const trend = occupancyTrend(units, leases, trendPeriods, property.assetClass);

  let financial: null | {
    t12From: Period; t12To: Period; months: number; economicOccupancy: number | null;
    recoveries: number; percentageRent: number; otherIncome: number; gpr: number;
  } = null;
  let receivables: ReturnType<typeof collections> = null;
  let receivablePeriods: Period[] = [];
  if (latestClosed) {
    const t12From = addMonths(latestClosed, -11);
    const [cats, monthly, recv] = await Promise.all([
      loadCategoryActuals(t12From, latestClosed, propertyId),
      loadMonthlyActuals(t12From, latestClosed),
      loadReceivables(addMonths(latestClosed, -2), latestClosed, propertyId),
    ]);
    const t = sumFinancials(dedupeMonthly(monthly.filter((m) => m.propertyId === propertyId)).rows);
    const cat = (code: string) => fromCents(cats.filter((c) => c.category === code).reduce((s, c) => s + toCents(c.amount), 0));
    financial = {
      t12From, t12To: latestClosed, months: t.months, economicOccupancy: economicOccupancy(t),
      recoveries: cat("expense_recoveries"), percentageRent: cat("percentage_rent"), otherIncome: t.otherIncome, gpr: t.grossPotentialRent,
    };
    receivables = collections(recv);
    receivablePeriods = [...new Set(recv.map((r) => r.period))].sort();
  }

  const weighted = leases.map((l) => ({ ...l, rentableSf: l.rentableSf }));
  const tenants = new Map(leases.map((l) => [l.tenantId, l.tenantName]));
  const concentration = tenantConcentration(leases, units, today).slice(0, 10).map((t) => ({ ...t, tenantName: tenants.get(t.tenantId) ?? "" }));
  let sales: ReturnType<typeof salesPerSf> | null = null;
  if (property.assetClass === "retail" && latestClosed && has("leasing.read")) {
    const s = await loadTenantSales(addMonths(latestClosed, -11), latestClosed, propertyId);
    sales = salesPerSf(s, leases, units, latestClosed);
  }
  const current = leases.filter((l) => l.status === "active" || l.status === "month_to_month");
  return {
    property,
    today,
    canViewLeases: has("leasing.read"),
    canViewFinancials: has("financials.read"),
    snapshot: snap,
    physical: has("leasing.read") ? physicalOccupancy(snap, property.assetClass) : null,
    rent,
    activity,
    trend,
    financial,
    receivables,
    receivablePeriods,
    walt: walt(weighted, today),
    rollover: rolloverSchedule(weighted, today, 5),
    concentration,
    sales,
    leasingCosts24: leasingCosts(leases, units, addMonthsToDate(today, -24), today),
    exposure: vacancyExposure(units, leases, today),
    annualBaseRent: fromCents(current.reduce((s, l) => s + toCents(contractRentOn(l, today)) * 12, 0)),
    currentLeaseCount: current.length,
    monthEnd: endOfMonth(toPeriod(today)!),
  };
}

// ---- History tab ------------------------------------------------------------

export interface AuditEntry {
  id: number;
  tableName: string;
  recordId: string;
  action: "insert" | "update" | "delete";
  actorName: string | null;
  changedFields: string[] | null;
  oldData: Record<string, unknown> | null;
  newData: Record<string, unknown> | null;
  changedAt: string;
  /** changedAt formatted in the organization's time zone. */
  changedAtLabel: string;
  /** Changed fields with readable before/after values (updates only). */
  changes: Array<{ field: string; from: string; to: string }>;
}

const AUDIT_HIDDEN_FIELDS = new Set(["id", "organization_id", "created_at", "updated_at", "created_by"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const auditNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

/** Renders a stored audit value for people: local times, member names, separators. */
function auditValue(v: unknown, names: Map<string, string>, tz: string): string {
  if (v === null || v === undefined || v === "") return "empty";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") return auditNumber.format(v);
  if (typeof v === "string") {
    if (/^\d{4}-\d{2}-\d{2}T/.test(v)) return localDateTime(v, tz);
    if (UUID_RE.test(v)) return names.get(v) ?? "linked record";
    if (/^-?\d+(\.\d+)?$/.test(v)) return auditNumber.format(Number(v));
    return v;
  }
  return JSON.stringify(v);
}

export async function loadAuditEntries(filter: { propertyId?: string; limit?: number; table?: string }): Promise<AuditEntry[]> {
  const { supabase, orgId, session } = await getDb();
  const tz = session.active.organization.timezone;
  let q = supabase.from("audit_log")
    .select("id, table_name, record_id, action, actor_id, changed_fields, old_data, new_data, changed_at")
    .eq("organization_id", orgId)
    .order("changed_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(filter.limit ?? 200);
  if (filter.propertyId) q = q.eq("property_id", filter.propertyId);
  if (filter.table) q = q.eq("table_name", filter.table);
  const data = must("change history", await q) as Array<Record<string, unknown>>;
  // People referenced by the entries: actors plus person columns (approved_by, assigned_to, …).
  const personIds = new Set<string>();
  for (const d of data) {
    if (d.actor_id) personIds.add(String(d.actor_id));
    for (const row of [d.old_data, d.new_data] as Array<Record<string, unknown> | null>) {
      for (const [k, v] of Object.entries(row ?? {})) {
        if ((k.endsWith("_by") || k === "assigned_to" || k === "property_manager_id") && typeof v === "string" && UUID_RE.test(v)) personIds.add(v);
      }
    }
  }
  const actorIds = [...personIds];
  const names = new Map<string, string>();
  if (actorIds.length) {
    const res = await supabase.from("profiles").select("id, full_name, email").in("id", actorIds);
    for (const p of res.data ?? []) names.set(String(p.id), (p.full_name as string | null) ?? String(p.email));
  }
  return data.map((d) => ({
    id: num(d.id),
    tableName: String(d.table_name),
    recordId: String(d.record_id),
    action: d.action as AuditEntry["action"],
    actorName: d.actor_id ? names.get(String(d.actor_id)) ?? "Former member" : null,
    changedFields: (d.changed_fields as string[] | null) ?? null,
    oldData: (d.old_data as Record<string, unknown> | null) ?? null,
    newData: (d.new_data as Record<string, unknown> | null) ?? null,
    changedAt: String(d.changed_at),
    changedAtLabel: localDateTime(String(d.changed_at), tz),
    changes: d.action === "update"
      ? ((d.changed_fields as string[] | null) ?? []).filter((f) => !AUDIT_HIDDEN_FIELDS.has(f)).map((f) => ({
          field: f,
          from: auditValue((d.old_data as Record<string, unknown> | null)?.[f], names, tz),
          to: auditValue((d.new_data as Record<string, unknown> | null)?.[f], names, tz),
        }))
      : [],
  }));
}
