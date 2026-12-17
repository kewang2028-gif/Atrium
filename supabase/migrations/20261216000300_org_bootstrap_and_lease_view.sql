-- =============================================================================
-- 20261216000300 Organization bootstrap chart of accounts, lease detail view
-- =============================================================================

-- ---------------------------------------------------------------------------
-- New organizations start with a standard chart of accounts mapped to the
-- financial categories, so budgets and actuals can be entered immediately.
-- Accounts can be renamed or extended afterwards.
-- ---------------------------------------------------------------------------
create or replace function private.seed_default_chart_of_accounts(p_org uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.gl_accounts (organization_id, account_number, name, account_type, category, asset_class, sort_order)
  values
    (p_org, '4000', 'Gross Potential Rent',                    'income',  'gross_potential_rent', null,          10),
    (p_org, '4010', 'Loss to Lease',                           'income',  'loss_to_lease',        null,          20),
    (p_org, '4020', 'Vacancy Loss',                            'income',  'vacancy_loss',         null,          30),
    (p_org, '4030', 'Concessions',                             'income',  'concessions',          null,          40),
    (p_org, '4040', 'Bad Debt',                                'income',  'bad_debt',             null,          50),
    (p_org, '4100', 'Expense Recoveries (CAM, Tax, Insurance)', 'income',  'expense_recoveries',   null,          60),
    (p_org, '4150', 'Percentage Rent',                         'income',  'percentage_rent',      'retail',      70),
    (p_org, '4200', 'Parking Income',                          'income',  'parking_income',       null,          80),
    (p_org, '4300', 'Other Income',                            'income',  'other_income',         null,          90),
    (p_org, '6010', 'Payroll & Benefits',                      'expense', 'payroll',              null,         100),
    (p_org, '6100', 'Repairs & Maintenance',                   'expense', 'repairs_maintenance',  null,         110),
    (p_org, '6150', 'Contract Services',                       'expense', 'contract_services',    null,         120),
    (p_org, '6200', 'Utilities',                               'expense', 'utilities',            null,         130),
    (p_org, '6300', 'Real Estate Taxes',                       'expense', 'real_estate_taxes',    null,         140),
    (p_org, '6350', 'Insurance',                               'expense', 'insurance',            null,         150),
    (p_org, '6400', 'Management Fees',                         'expense', 'management_fees',      null,         160),
    (p_org, '6500', 'General & Administrative',                'expense', 'general_admin',        null,         170),
    (p_org, '6600', 'Marketing & Leasing',                     'expense', 'marketing_leasing',    null,         180),
    (p_org, '6700', 'Turnover & Make-Ready',                   'expense', 'turnover',             'multifamily', 190),
    (p_org, '7100', 'Capital Expenditures',                    'expense', 'capital_expenditures', null,         200),
    (p_org, '7200', 'Tenant Improvements',                     'expense', 'tenant_improvements',  null,         210),
    (p_org, '7300', 'Leasing Commissions',                     'expense', 'leasing_commissions',  null,         220)
  on conflict (organization_id, account_number) do nothing;
$$;

revoke all on function private.seed_default_chart_of_accounts(uuid) from public;

create or replace function public.create_organization(p_name text, p_slug text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_org  uuid;
begin
  if v_user is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  insert into public.organizations (name, slug)
  values (p_name, p_slug)
  returning id into v_org;

  insert into public.organization_members (organization_id, user_id, role_id, status)
  select v_org, v_user, r.id, 'active'
  from public.roles r
  where r.is_system and r.key = 'owner';

  perform private.seed_default_chart_of_accounts(v_org);

  return v_org;
end;
$$;

-- ---------------------------------------------------------------------------
-- Deleting a portfolio unassigns its properties instead of being blocked.
-- The properties, their history and their financials are kept.
-- ---------------------------------------------------------------------------
alter table public.properties
  drop constraint properties_portfolio_fk,
  add constraint properties_portfolio_fk foreign key (organization_id, portfolio_id)
    references public.portfolios (organization_id, id) on delete set null (portfolio_id);

-- ---------------------------------------------------------------------------
-- Lease detail: one row per lease with its spaces, area and tenant, so
-- rent rolls and occupancy calculations need a single query. Runs with the
-- caller's privileges (RLS on every underlying table applies).
-- ---------------------------------------------------------------------------
create view public.v_lease_details
with (security_invoker = true)
as
select
  l.id,
  l.organization_id,
  l.property_id,
  l.tenant_id,
  t.display_name                                   as tenant_name,
  t.tenant_type,
  l.lease_number,
  l.lease_type,
  l.status,
  l.start_date,
  l.end_date,
  l.move_in_date,
  l.move_out_date,
  l.base_rent_monthly,
  l.security_deposit,
  l.annual_escalation_pct,
  l.renewal_option_count,
  l.renewal_option_term_months,
  l.renewal_notice_months,
  l.is_renewal,
  l.previous_lease_id,
  l.ti_allowance,
  l.leasing_commission,
  coalesce(array_agg(lu.unit_id order by u.unit_number) filter (where lu.unit_id is not null), '{}') as unit_ids,
  coalesce(string_agg(u.unit_number, ', ' order by u.unit_number), '')                            as unit_numbers,
  coalesce(sum(u.rentable_sf), 0)                                                                  as rentable_sf
from public.leases l
join public.tenants t on t.id = l.tenant_id
left join public.lease_units lu on lu.lease_id = l.id
left join public.units u on u.id = lu.unit_id
group by l.id, t.display_name, t.tenant_type;

grant select on public.v_lease_details to authenticated;

-- ---------------------------------------------------------------------------
-- Portfolio membership. Assigning properties is a portfolio decision, so it
-- requires portfolio.write (not property.write). A property belongs to at
-- most one portfolio: assigning it here moves it out of any other portfolio.
-- Properties left unchecked that were in this portfolio become unassigned.
-- ---------------------------------------------------------------------------
create or replace function public.set_portfolio_properties(p_portfolio uuid, p_property_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_changed integer := 0;
  v_n integer;
begin
  select organization_id into v_org from public.portfolios where id = p_portfolio;
  if v_org is null then
    raise exception 'Portfolio not found' using errcode = 'P0002';
  end if;
  if not private.has_permission(v_org, 'portfolio.write') then
    raise exception 'portfolio.write permission required' using errcode = '42501';
  end if;
  if exists (
    select 1 from unnest(coalesce(p_property_ids, '{}')) as x(id)
    where not exists (select 1 from public.properties p where p.id = x.id and p.organization_id = v_org)
  ) then
    raise exception 'Every property must belong to the portfolio''s organization' using errcode = '23503';
  end if;

  update public.properties
  set portfolio_id = null
  where organization_id = v_org and portfolio_id = p_portfolio and not (id = any (coalesce(p_property_ids, '{}')));
  get diagnostics v_n = row_count;
  v_changed := v_changed + v_n;

  update public.properties
  set portfolio_id = p_portfolio
  where organization_id = v_org and id = any (coalesce(p_property_ids, '{}')) and portfolio_id is distinct from p_portfolio;
  get diagnostics v_n = row_count;
  v_changed := v_changed + v_n;

  return v_changed;
end;
$$;

revoke all on function public.set_portfolio_properties(uuid, uuid[]) from public, anon;
grant execute on function public.set_portfolio_properties(uuid, uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- Budget lines are editable only while their budget is a draft. Submitted and
-- approved budgets are locked so reported variances cannot change silently.
-- Requests with no end user (service role, migrations, seed) are exempt.
-- ---------------------------------------------------------------------------
create or replace function private.enforce_budget_line_lock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.budget_status;
begin
  if (select auth.uid()) is null then
    return coalesce(new, old);
  end if;
  select status into v_status from public.budgets where id = coalesce(new.budget_id, old.budget_id);
  -- The parent row is already gone when a budget delete cascades.
  if v_status is not null and v_status <> 'draft' then
    raise exception 'Budget lines can only be changed while the budget is a draft' using errcode = '23514';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger budget_lines_enforce_lock
  before insert or update or delete on public.budget_lines
  for each row execute function private.enforce_budget_line_lock();
