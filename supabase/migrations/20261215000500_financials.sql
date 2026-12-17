-- =============================================================================
-- 0500 Financials: chart of accounts, financial records (actuals), budgets
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Chart of accounts, per organization.
-- ---------------------------------------------------------------------------
create table public.gl_accounts (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  account_number  text not null check (account_number ~ '^[0-9]{3,8}(-[0-9A-Z]{1,6})?$'),
  name            text not null,
  account_type    public.gl_account_type not null,
  category        text not null,       -- e.g. rental_income, utilities, taxes
  parent_id       uuid,
  is_noi          boolean not null default true,  -- included in net operating income
  sort_order      integer not null default 0,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint gl_accounts_org_id_key unique (organization_id, id),
  constraint gl_accounts_org_number_key unique (organization_id, account_number),
  constraint gl_accounts_parent_fk foreign key (organization_id, parent_id)
    references public.gl_accounts (organization_id, id) on delete restrict,
  constraint gl_accounts_noi_type check (not is_noi or account_type in ('income', 'expense'))
);

create trigger gl_accounts_set_updated_at
  before update on public.gl_accounts
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Financial records: monthly actuals per property and GL account.
-- Sign convention: income positive, expense positive; contra-income lines
-- (vacancy, concessions, credit loss) are stored negative.
-- ---------------------------------------------------------------------------
create table public.financial_records (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  property_id     uuid not null,
  gl_account_id   uuid not null,
  period          date not null check (period = date_trunc('month', period)::date),
  amount          numeric(16, 2) not null,
  source          public.financial_record_source not null default 'manual',
  reference       text,
  description     text,
  created_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint financial_records_property_fk foreign key (organization_id, property_id)
    references public.properties (organization_id, id) on delete cascade,
  constraint financial_records_account_fk foreign key (organization_id, gl_account_id)
    references public.gl_accounts (organization_id, id) on delete restrict
);

create index financial_records_property_period_idx on public.financial_records (property_id, period);
create index financial_records_org_period_idx on public.financial_records (organization_id, period);
create index financial_records_account_idx on public.financial_records (gl_account_id);

create trigger financial_records_set_updated_at
  before update on public.financial_records
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Budgets: a versioned header per property and fiscal year, with monthly lines.
-- ---------------------------------------------------------------------------
create table public.budgets (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  property_id     uuid not null,
  fiscal_year     smallint not null check (fiscal_year between 2000 and 2100),
  version_name    text not null default 'Original',
  status          public.budget_status not null default 'draft',
  approved_by     uuid references public.profiles (id) on delete set null,
  approved_at     timestamptz,
  notes           text,
  created_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint budgets_org_id_key unique (organization_id, id),
  constraint budgets_version_key unique (property_id, fiscal_year, version_name),
  constraint budgets_property_fk foreign key (organization_id, property_id)
    references public.properties (organization_id, id) on delete cascade,
  constraint budgets_approval_consistent check (
    (status = 'approved') = (approved_at is not null)
  )
);

create trigger budgets_set_updated_at
  before update on public.budgets
  for each row execute function private.set_updated_at();

-- Moving a budget into or out of 'approved' requires budgets.approve.
-- Requests with no end user (service role, migrations, seed) are exempt.
create or replace function private.enforce_budget_approval()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  if (tg_op = 'INSERT' and new.status = 'approved')
     or (tg_op = 'UPDATE' and (new.status = 'approved') is distinct from (old.status = 'approved')) then
    if not private.has_permission(new.organization_id, 'budgets.approve') then
      raise exception 'budgets.approve permission required' using errcode = '42501';
    end if;
    if new.status = 'approved' then
      new.approved_by := (select auth.uid());
    end if;
  end if;
  return new;
end;
$$;

create trigger budgets_enforce_approval
  before insert or update on public.budgets
  for each row execute function private.enforce_budget_approval();

create table public.budget_lines (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  budget_id       uuid not null,
  gl_account_id   uuid not null,
  period          date not null check (period = date_trunc('month', period)::date),
  amount          numeric(16, 2) not null,
  notes           text,
  constraint budget_lines_unique unique (budget_id, gl_account_id, period),
  constraint budget_lines_budget_fk foreign key (organization_id, budget_id)
    references public.budgets (organization_id, id) on delete cascade,
  constraint budget_lines_account_fk foreign key (organization_id, gl_account_id)
    references public.gl_accounts (organization_id, id) on delete restrict
);

create index budget_lines_account_idx on public.budget_lines (gl_account_id);

-- ---------------------------------------------------------------------------
-- Monthly NOI by property. security_invoker makes the view run with the
-- caller's privileges, so the RLS on the underlying tables applies.
-- ---------------------------------------------------------------------------
create view public.v_property_monthly_noi
with (security_invoker = true)
as
select
  fr.organization_id,
  fr.property_id,
  fr.period,
  sum(fr.amount) filter (where ga.account_type = 'income')  as total_income,
  sum(fr.amount) filter (where ga.account_type = 'expense') as total_expense,
  coalesce(sum(fr.amount) filter (where ga.account_type = 'income'), 0)
    - coalesce(sum(fr.amount) filter (where ga.account_type = 'expense'), 0) as noi
from public.financial_records fr
join public.gl_accounts ga on ga.id = fr.gl_account_id
where ga.is_noi
group by fr.organization_id, fr.property_id, fr.period;
