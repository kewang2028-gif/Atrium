-- =============================================================================
-- Phase 2: core management modules
--
--  * standardized financial categories (shared across asset classes) that
--    every GL account maps to; NOI membership follows the category
--  * property ownership, description; portfolio assignment becomes optional
--  * lease terms: renewal options, renewals chain, TI / leasing commissions;
--    no two current leases may overlap on the same unit
--  * rent receivables (contractual billed vs collected), tenant sales
--  * capital projects and their cost entries
--  * vendor contracts and vendor-property associations
--  * sample organizations are flagged so demo data never mixes with real data
--  * reporting views that aggregate in SQL with exact numeric arithmetic
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Sample flag. The fictional seed organization sets this; organizations
-- created through the app never do.
-- ---------------------------------------------------------------------------
alter table public.organizations
  add column is_sample boolean not null default false;

-- ---------------------------------------------------------------------------
-- Standardized financial categories (global reference data).
--
-- section decides where a category lands on an operating statement:
--   revenue            operating revenue (part of NOI)
--   operating_expense  operating expense (part of NOI)
--   capital            below NOI: capital expenditures, TI, leasing commissions
--   non_operating      below NOI: debt service, depreciation, other
--
-- report_group is the line the platform reports on. Contra categories
-- (vacancy, loss to lease, concessions, bad debt) are stored as negative
-- amounts on the GL so that sums are always arithmetic.
-- ---------------------------------------------------------------------------
create table public.financial_categories (
  code         text primary key check (code ~ '^[a-z_]+$'),
  name         text not null,
  section      text not null check (section in ('revenue', 'operating_expense', 'capital', 'non_operating')),
  report_group text not null check (report_group in (
    'gross_potential_rent', 'vacancy_loss', 'rent_adjustments', 'other_income',
    'operating_expenses', 'capital', 'non_operating'
  )),
  is_contra    boolean not null default false,
  sort_order   smallint not null
);

insert into public.financial_categories (code, name, section, report_group, is_contra, sort_order) values
  ('gross_potential_rent', 'Gross potential rent',       'revenue',           'gross_potential_rent', false, 10),
  ('loss_to_lease',        'Loss to lease',              'revenue',           'rent_adjustments',     true,  20),
  ('vacancy_loss',         'Vacancy loss',               'revenue',           'vacancy_loss',         true,  30),
  ('concessions',          'Concessions',                'revenue',           'rent_adjustments',     true,  40),
  ('bad_debt',             'Bad debt',                   'revenue',           'rent_adjustments',     true,  50),
  ('percentage_rent',      'Percentage rent',            'revenue',           'other_income',         false, 60),
  ('expense_recoveries',   'Expense recoveries',         'revenue',           'other_income',         false, 70),
  ('parking_income',       'Parking income',             'revenue',           'other_income',         false, 80),
  ('other_income',         'Other income',               'revenue',           'other_income',         false, 90),
  ('payroll',              'Payroll and benefits',       'operating_expense', 'operating_expenses',   false, 110),
  ('repairs_maintenance',  'Repairs and maintenance',    'operating_expense', 'operating_expenses',   false, 120),
  ('contract_services',    'Contract services',          'operating_expense', 'operating_expenses',   false, 130),
  ('utilities',            'Utilities',                  'operating_expense', 'operating_expenses',   false, 140),
  ('real_estate_taxes',    'Real estate taxes',          'operating_expense', 'operating_expenses',   false, 150),
  ('insurance',            'Insurance',                  'operating_expense', 'operating_expenses',   false, 160),
  ('management_fees',      'Management fees',            'operating_expense', 'operating_expenses',   false, 170),
  ('general_admin',        'General and administrative', 'operating_expense', 'operating_expenses',   false, 180),
  ('marketing_leasing',    'Marketing and leasing',      'operating_expense', 'operating_expenses',   false, 190),
  ('turnover',             'Turnover and make-ready',    'operating_expense', 'operating_expenses',   false, 200),
  ('capital_expenditures', 'Capital expenditures',       'capital',           'capital',              false, 310),
  ('tenant_improvements',  'Tenant improvements',        'capital',           'capital',              false, 320),
  ('leasing_commissions',  'Leasing commissions',        'capital',           'capital',              false, 330),
  ('debt_service',         'Debt service',               'non_operating',     'non_operating',        false, 410),
  ('other_non_operating',  'Other non-operating',        'non_operating',     'non_operating',        false, 420);

-- Existing GL rows (none in a fresh database) would block the FK; map any
-- Phase 1 category names to the standardized codes first.
update public.gl_accounts set category = case category
  when 'rental_income'    then 'gross_potential_rent'
  when 'recoveries'       then 'expense_recoveries'
  when 'taxes'            then 'real_estate_taxes'
  when 'marketing'        then 'marketing_leasing'
  when 'capex'            then 'capital_expenditures'
  else category end;

alter table public.gl_accounts
  add column asset_class text references public.asset_classes (code),
  add constraint gl_accounts_category_fk foreign key (category) references public.financial_categories (code);

comment on column public.gl_accounts.asset_class is
  'Null: account applies to every asset class. Set: an asset-class-specific account (still mapped to a standard category).';

-- is_noi and the account type follow the category, so a GL account can never
-- be counted in NOI by mistake.
create or replace function private.sync_gl_account_category()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_section text;
begin
  select c.section into v_section from public.financial_categories c where c.code = new.category;
  if v_section is null then
    raise exception 'Unknown financial category %', new.category using errcode = '23503';
  end if;
  if v_section = 'revenue' and new.account_type <> 'income' then
    raise exception 'Revenue categories require an income account' using errcode = '23514';
  end if;
  if v_section in ('operating_expense', 'capital') and new.account_type <> 'expense' then
    raise exception 'Expense and capital categories require an expense account' using errcode = '23514';
  end if;
  new.is_noi := v_section in ('revenue', 'operating_expense');
  return new;
end;
$$;

create trigger gl_accounts_sync_category
  before insert or update on public.gl_accounts
  for each row execute function private.sync_gl_account_category();

-- ---------------------------------------------------------------------------
-- Properties: ownership, description; portfolio assignment optional.
-- A property belongs to at most one portfolio, so portfolio totals can never
-- count a property twice.
-- ---------------------------------------------------------------------------
alter table public.properties
  alter column portfolio_id drop not null,
  add column description      text check (length(description) <= 4000),
  add column ownership_entity text,
  add column ownership_pct    numeric(5, 2) not null default 100 check (ownership_pct > 0 and ownership_pct <= 100);

comment on column public.properties.ownership_pct is
  'Ownership share held through ownership_entity. Reports show property-level (100%) figures; the share is informational.';

-- ---------------------------------------------------------------------------
-- Lease terms
-- ---------------------------------------------------------------------------
alter table public.leases
  add column renewal_option_count        smallint check (renewal_option_count between 0 and 10),
  add column renewal_option_term_months  smallint check (renewal_option_term_months between 1 and 240),
  add column renewal_notice_months       smallint check (renewal_notice_months between 0 and 36),
  add column is_renewal                  boolean not null default false,
  add column previous_lease_id           uuid,
  add column ti_allowance                numeric(14, 2) check (ti_allowance >= 0),
  add column leasing_commission          numeric(14, 2) check (leasing_commission >= 0),
  add constraint leases_previous_fk foreign key (organization_id, previous_lease_id)
    references public.leases (organization_id, id) on delete set null (previous_lease_id),
  add constraint leases_renewal_terms check (
    (renewal_option_count is null or renewal_option_count = 0) or renewal_option_term_months is not null
  );

-- A lease occupies its units from start_date to end_date (open-ended for
-- month-to-month). Two leases in an occupying status may not overlap on the
-- same unit. Checked when units are linked and when lease dates or status change.
create or replace function private.lease_occupies(p_status public.lease_status)
returns boolean
language sql
immutable
set search_path = ''
as $$ select p_status in ('pending', 'active', 'month_to_month') $$;

-- Month-to-month leases run past their original end date until terminated.
create or replace function private.lease_occupancy_range(p_start date, p_end date, p_status public.lease_status)
returns daterange
language sql
immutable
set search_path = ''
as $$
  select daterange(
    p_start,
    case when p_status = 'month_to_month' or p_end is null then 'infinity'::date else p_end end,
    '[]')
$$;

create or replace function private.assert_no_unit_overlap(p_lease_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conflict record;
begin
  select l2.lease_number, u.unit_number into v_conflict
  from public.leases l
  join public.lease_units lu on lu.lease_id = l.id
  join public.lease_units lu2 on lu2.unit_id = lu.unit_id and lu2.lease_id <> l.id
  join public.leases l2 on l2.id = lu2.lease_id
  join public.units u on u.id = lu.unit_id
  where l.id = p_lease_id
    and private.lease_occupies(l.status)
    and private.lease_occupies(l2.status)
    and private.lease_occupancy_range(l.start_date, l.end_date, l.status)
        && private.lease_occupancy_range(l2.start_date, l2.end_date, l2.status)
  limit 1;

  if found then
    raise exception 'Unit % already has an overlapping lease (%)', v_conflict.unit_number, v_conflict.lease_number
      using errcode = '23P01';
  end if;
end;
$$;

create or replace function private.check_lease_unit_overlap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.assert_no_unit_overlap(new.lease_id);
  return new;
end;
$$;

create trigger lease_units_no_overlap
  after insert or update on public.lease_units
  for each row execute function private.check_lease_unit_overlap();

create or replace function private.check_lease_overlap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.assert_no_unit_overlap(new.id);
  return new;
end;
$$;

create trigger leases_no_overlap
  after update of start_date, end_date, status on public.leases
  for each row execute function private.check_lease_overlap();

-- ---------------------------------------------------------------------------
-- Rent receivables: what each lease was billed (contractual) and what was
-- collected, per month. Delinquency = billed - collected.
-- ---------------------------------------------------------------------------
create table public.rent_receivables (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  property_id      uuid not null,
  lease_id         uuid not null,
  period           date not null check (period = date_trunc('month', period)::date),
  billed_amount    numeric(14, 2) not null check (billed_amount >= 0),
  collected_amount numeric(14, 2) not null default 0 check (collected_amount >= 0),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint rent_receivables_lease_period_key unique (lease_id, period),
  constraint rent_receivables_property_fk foreign key (organization_id, property_id)
    references public.properties (organization_id, id) on delete cascade,
  constraint rent_receivables_lease_fk foreign key (organization_id, lease_id)
    references public.leases (organization_id, id) on delete cascade
);

create index rent_receivables_property_period_idx on public.rent_receivables (property_id, period);

create trigger rent_receivables_set_updated_at
  before update on public.rent_receivables
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Tenant-reported gross sales (retail). Optional: missing months mean the
-- tenant did not report, never zero sales.
-- ---------------------------------------------------------------------------
create table public.tenant_sales (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  property_id     uuid not null,
  lease_id        uuid not null,
  period          date not null check (period = date_trunc('month', period)::date),
  gross_sales     numeric(16, 2) not null check (gross_sales >= 0),
  created_at      timestamptz not null default now(),
  constraint tenant_sales_lease_period_key unique (lease_id, period),
  constraint tenant_sales_property_fk foreign key (organization_id, property_id)
    references public.properties (organization_id, id) on delete cascade,
  constraint tenant_sales_lease_fk foreign key (organization_id, lease_id)
    references public.leases (organization_id, id) on delete cascade
);

create index tenant_sales_property_period_idx on public.tenant_sales (property_id, period);

-- ---------------------------------------------------------------------------
-- Capital projects and their cost entries
-- ---------------------------------------------------------------------------
create type public.capital_project_status as enum (
  'planned', 'approved', 'in_progress', 'completed', 'on_hold', 'cancelled'
);

create sequence public.capital_project_number_seq;

create table public.capital_projects (
  id                     uuid primary key default gen_random_uuid(),
  organization_id        uuid not null references public.organizations (id) on delete cascade,
  property_id            uuid not null,
  project_number         text not null,
  name                   text not null check (length(trim(name)) between 2 and 160),
  description            text check (length(description) <= 4000),
  category               text not null default 'capital_expenditures' references public.financial_categories (code),
  status                 public.capital_project_status not null default 'planned',
  approved_budget        numeric(16, 2) not null default 0 check (approved_budget >= 0),
  start_date             date,
  target_completion_date date,
  completed_date         date,
  created_by             uuid references public.profiles (id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint capital_projects_org_id_key unique (organization_id, id),
  constraint capital_projects_number_key unique (organization_id, project_number),
  constraint capital_projects_property_fk foreign key (organization_id, property_id)
    references public.properties (organization_id, id) on delete cascade,
  constraint capital_projects_completion check ((status = 'completed') = (completed_date is not null)),
  constraint capital_projects_dates check (target_completion_date is null or start_date is null or target_completion_date >= start_date),
  constraint capital_projects_capital_category check (category in ('capital_expenditures', 'tenant_improvements', 'leasing_commissions'))
);

create index capital_projects_property_idx on public.capital_projects (property_id, status);

create trigger capital_projects_set_updated_at
  before update on public.capital_projects
  for each row execute function private.set_updated_at();

create table public.capital_project_costs (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  project_id      uuid not null,
  vendor_id       uuid,
  cost_date       date not null,
  amount          numeric(16, 2) not null check (amount <> 0),
  description     text,
  invoice_number  text,
  created_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint capital_project_costs_project_fk foreign key (organization_id, project_id)
    references public.capital_projects (organization_id, id) on delete cascade,
  constraint capital_project_costs_vendor_fk foreign key (organization_id, vendor_id)
    references public.vendors (organization_id, id) on delete set null (vendor_id)
);

create index capital_project_costs_project_idx on public.capital_project_costs (project_id, cost_date);

create trigger capital_project_costs_set_updated_at
  before update on public.capital_project_costs
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Generated reference numbers for work orders and capital projects when the
-- caller does not supply one.
-- ---------------------------------------------------------------------------
create sequence public.maintenance_request_number_seq start 5000;

create or replace function private.assign_request_number()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(new.request_number, '') = '' then
    new.request_number := 'WO-' || nextval('public.maintenance_request_number_seq');
  end if;
  return new;
end;
$$;

create or replace function private.assign_project_number()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(new.project_number, '') = '' then
    new.project_number := 'CP-' || lpad(nextval('public.capital_project_number_seq')::text, 4, '0');
  end if;
  return new;
end;
$$;

-- NOT NULL is checked after BEFORE triggers, so an omitted number is filled in
-- here before the constraint applies.
create trigger maintenance_requests_assign_number
  before insert on public.maintenance_requests
  for each row execute function private.assign_request_number();

create trigger capital_projects_assign_number
  before insert on public.capital_projects
  for each row execute function private.assign_project_number();

grant usage on sequence public.maintenance_request_number_seq, public.capital_project_number_seq to authenticated;

-- ---------------------------------------------------------------------------
-- Vendor contracts and associated properties
-- ---------------------------------------------------------------------------
alter table public.vendors
  add column contract_start_date date,
  add column contract_end_date   date,
  add column contract_amount     numeric(14, 2) check (contract_amount >= 0),
  add column contract_terms      text check (length(contract_terms) <= 2000),
  add constraint vendors_contract_dates check (contract_end_date is null or contract_start_date is null or contract_end_date >= contract_start_date);

create table public.vendor_properties (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  vendor_id       uuid not null,
  property_id     uuid not null,
  created_at      timestamptz not null default now(),
  primary key (vendor_id, property_id),
  constraint vendor_properties_vendor_fk foreign key (organization_id, vendor_id)
    references public.vendors (organization_id, id) on delete cascade,
  constraint vendor_properties_property_fk foreign key (organization_id, property_id)
    references public.properties (organization_id, id) on delete cascade
);

create index vendor_properties_property_idx on public.vendor_properties (property_id);

-- ---------------------------------------------------------------------------
-- Reporting views. All use security_invoker so RLS on the base tables
-- applies to the caller. Sums run in numeric, so no floating-point drift.
-- ---------------------------------------------------------------------------
drop view if exists public.v_property_monthly_noi;

-- Actuals by property, month and standardized category.
create view public.v_property_category_actuals
with (security_invoker = true)
as
select
  fr.organization_id,
  fr.property_id,
  fr.period,
  ga.category,
  fc.section,
  fc.report_group,
  sum(fr.amount)::numeric(16, 2) as amount
from public.financial_records fr
join public.gl_accounts ga on ga.id = fr.gl_account_id
join public.financial_categories fc on fc.code = ga.category
group by fr.organization_id, fr.property_id, fr.period, ga.category, fc.section, fc.report_group;

-- Monthly operating summary per property (one row per property and month).
create view public.v_property_monthly_financials
with (security_invoker = true)
as
select
  organization_id,
  property_id,
  period,
  coalesce(sum(amount) filter (where report_group = 'gross_potential_rent'), 0)::numeric(16, 2) as gross_potential_rent,
  coalesce(sum(amount) filter (where report_group = 'vacancy_loss'), 0)::numeric(16, 2)         as vacancy_loss,
  coalesce(sum(amount) filter (where report_group = 'rent_adjustments'), 0)::numeric(16, 2)     as rent_adjustments,
  coalesce(sum(amount) filter (where report_group = 'other_income'), 0)::numeric(16, 2)         as other_income,
  coalesce(sum(amount) filter (where section = 'revenue'), 0)::numeric(16, 2)                   as total_revenue,
  coalesce(sum(amount) filter (where section = 'operating_expense'), 0)::numeric(16, 2)         as operating_expenses,
  (coalesce(sum(amount) filter (where section = 'revenue'), 0)
    - coalesce(sum(amount) filter (where section = 'operating_expense'), 0))::numeric(16, 2)    as noi,
  coalesce(sum(amount) filter (where section = 'capital'), 0)::numeric(16, 2)                   as capital
from public.v_property_category_actuals
group by organization_id, property_id, period;

-- The budget of record for each property and fiscal year: the most recently
-- approved version.
create view public.v_budget_of_record
with (security_invoker = true)
as
select distinct on (b.property_id, b.fiscal_year)
  b.organization_id, b.property_id, b.fiscal_year, b.id as budget_id, b.version_name, b.approved_at
from public.budgets b
where b.status = 'approved'
order by b.property_id, b.fiscal_year, b.approved_at desc, b.id;

create view public.v_property_category_budget
with (security_invoker = true)
as
select
  bl.organization_id,
  r.property_id,
  r.fiscal_year,
  bl.period,
  ga.category,
  fc.section,
  fc.report_group,
  sum(bl.amount)::numeric(16, 2) as amount
from public.budget_lines bl
join public.v_budget_of_record r on r.budget_id = bl.budget_id
join public.gl_accounts ga on ga.id = bl.gl_account_id
join public.financial_categories fc on fc.code = ga.category
group by bl.organization_id, r.property_id, r.fiscal_year, bl.period, ga.category, fc.section, fc.report_group;

create view public.v_property_monthly_budget
with (security_invoker = true)
as
select
  organization_id,
  property_id,
  period,
  coalesce(sum(amount) filter (where report_group = 'gross_potential_rent'), 0)::numeric(16, 2) as gross_potential_rent,
  coalesce(sum(amount) filter (where report_group = 'vacancy_loss'), 0)::numeric(16, 2)         as vacancy_loss,
  coalesce(sum(amount) filter (where report_group = 'rent_adjustments'), 0)::numeric(16, 2)     as rent_adjustments,
  coalesce(sum(amount) filter (where report_group = 'other_income'), 0)::numeric(16, 2)         as other_income,
  coalesce(sum(amount) filter (where section = 'revenue'), 0)::numeric(16, 2)                   as total_revenue,
  coalesce(sum(amount) filter (where section = 'operating_expense'), 0)::numeric(16, 2)         as operating_expenses,
  (coalesce(sum(amount) filter (where section = 'revenue'), 0)
    - coalesce(sum(amount) filter (where section = 'operating_expense'), 0))::numeric(16, 2)    as noi,
  coalesce(sum(amount) filter (where section = 'capital'), 0)::numeric(16, 2)                   as capital
from public.v_property_category_budget
group by organization_id, property_id, period;

-- Capital project totals: approved budget, spent to date, remaining.
create view public.v_capital_project_summary
with (security_invoker = true)
as
select
  p.id as project_id,
  p.organization_id,
  p.property_id,
  p.approved_budget,
  coalesce(sum(c.amount), 0)::numeric(16, 2) as actual_spend,
  (p.approved_budget - coalesce(sum(c.amount), 0))::numeric(16, 2) as remaining_budget
from public.capital_projects p
left join public.capital_project_costs c on c.project_id = p.id
group by p.id;

-- ---------------------------------------------------------------------------
-- Privileges and RLS for the new objects
-- ---------------------------------------------------------------------------
grant select on public.financial_categories to authenticated;
alter table public.financial_categories enable row level security;
create policy financial_categories_read on public.financial_categories
  for select to authenticated using (true);

grant select, insert, update, delete on
  public.rent_receivables, public.tenant_sales,
  public.capital_projects, public.capital_project_costs,
  public.vendor_properties
to authenticated;

grant select on
  public.v_property_category_actuals, public.v_property_monthly_financials,
  public.v_budget_of_record, public.v_property_category_budget,
  public.v_property_monthly_budget, public.v_capital_project_summary
to authenticated;

do $$
declare
  spec record;
begin
  for spec in
    select * from (values
      ('rent_receivables',      'financials'),
      ('tenant_sales',          'leasing'),
      ('capital_projects',      'budgets'),
      ('capital_project_costs', 'budgets'),
      ('vendor_properties',     'vendors')
    ) as s(table_name, module)
  loop
    execute format('alter table public.%I enable row level security', spec.table_name);

    execute format(
      'create policy %1$I on public.%2$I for select to authenticated
         using (organization_id in (select private.org_ids_with(%3$L)))',
      spec.table_name || '_select', spec.table_name, spec.module || '.read');

    execute format(
      'create policy %1$I on public.%2$I for insert to authenticated
         with check (organization_id in (select private.org_ids_with(%3$L)))',
      spec.table_name || '_insert', spec.table_name, spec.module || '.write');

    execute format(
      'create policy %1$I on public.%2$I for update to authenticated
         using (organization_id in (select private.org_ids_with(%3$L)))
         with check (organization_id in (select private.org_ids_with(%3$L)))',
      spec.table_name || '_update', spec.table_name, spec.module || '.write');

    execute format(
      'create policy %1$I on public.%2$I for delete to authenticated
         using (organization_id in (select private.org_ids_with(%3$L)))',
      spec.table_name || '_delete', spec.table_name, spec.module || '.write');
  end loop;
end;
$$;

revoke all on function private.lease_occupies(public.lease_status) from public;
revoke all on function private.lease_occupancy_range(date, date, public.lease_status) from public;
revoke all on function private.assert_no_unit_overlap(uuid) from public;
