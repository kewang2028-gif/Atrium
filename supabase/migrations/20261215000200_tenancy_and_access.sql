-- =============================================================================
-- 0200 Tenancy and access control
-- organizations, profiles (users), roles, permissions, memberships
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Organizations: the top of the hierarchy and the unit of data isolation.
-- ---------------------------------------------------------------------------
create table public.organizations (
  id                      uuid primary key default gen_random_uuid(),
  name                    text not null check (length(trim(name)) between 2 and 160),
  slug                    text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  legal_name              text,
  base_currency           char(3) not null default 'USD' check (base_currency ~ '^[A-Z]{3}$'),
  fiscal_year_start_month smallint not null default 1 check (fiscal_year_start_month between 1 and 12),
  timezone                text not null default 'America/New_York',
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create trigger organizations_set_updated_at
  before update on public.organizations
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Profiles: one row per Supabase Auth user. Created by trigger on sign-up.
-- ---------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  full_name   text,
  title       text,
  phone       text,
  avatar_url  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create unique index profiles_email_lower_key on public.profiles (lower(email));

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, new.id::text || '@users.invalid'),
    nullif(new.raw_user_meta_data ->> 'full_name', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------
-- Permissions: global catalogue of capability codes ("<module>.<action>").
-- ---------------------------------------------------------------------------
create table public.permissions (
  code        text primary key check (code ~ '^[a-z_]+\.[a-z_]+$'),
  module      text not null,
  description text not null
);

-- ---------------------------------------------------------------------------
-- Roles: system roles (organization_id is null) are shared by every
-- organization; organizations may define their own custom roles.
-- ---------------------------------------------------------------------------
create table public.roles (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations (id) on delete cascade,
  key             text not null check (key ~ '^[a-z][a-z0-9_]{1,40}$'),
  name            text not null,
  description     text,
  is_system       boolean not null default false,
  created_at      timestamptz not null default now(),
  constraint roles_system_has_no_org check (is_system = (organization_id is null)),
  constraint roles_org_key_unique unique nulls not distinct (organization_id, key)
);

create table public.role_permissions (
  role_id         uuid not null references public.roles (id) on delete cascade,
  permission_code text not null references public.permissions (code) on delete cascade,
  primary key (role_id, permission_code)
);

create index role_permissions_permission_idx on public.role_permissions (permission_code);

-- ---------------------------------------------------------------------------
-- Memberships: which users belong to which organization, with which role.
-- ---------------------------------------------------------------------------
create table public.organization_members (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  role_id         uuid not null references public.roles (id) on delete restrict,
  status          public.member_status not null default 'active',
  invited_at      timestamptz,
  joined_at       timestamptz default now(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint organization_members_unique unique (organization_id, user_id)
);

create index organization_members_user_idx on public.organization_members (user_id, organization_id) where status = 'active';
create index organization_members_role_idx on public.organization_members (role_id);

create trigger organization_members_set_updated_at
  before update on public.organization_members
  for each row execute function private.set_updated_at();

-- A member's role must be a system role or a custom role of the same org.
create or replace function private.enforce_member_role_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  role_org uuid;
begin
  select organization_id into role_org from public.roles where id = new.role_id;
  if role_org is not null and role_org <> new.organization_id then
    raise exception 'Role % does not belong to organization %', new.role_id, new.organization_id
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger organization_members_enforce_role_scope
  before insert or update of role_id, organization_id on public.organization_members
  for each row execute function private.enforce_member_role_scope();

-- ---------------------------------------------------------------------------
-- Access helpers used by RLS policies.
--
-- They return the set of organization ids the current user may act on, so a
-- policy reads `organization_id in (select private.org_ids_with('x.read'))`.
-- Wrapped in a sub-select, Postgres evaluates the function once per statement
-- (an InitPlan) instead of once per row.
--
-- SECURITY DEFINER lets them read memberships without being subject to the
-- RLS policies on organization_members (which would otherwise recurse).
-- ---------------------------------------------------------------------------
create or replace function private.member_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organization_id
  from public.organization_members m
  where m.user_id = (select auth.uid())
    and m.status = 'active';
$$;

create or replace function private.org_ids_with(p_permission text)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organization_id
  from public.organization_members m
  join public.role_permissions rp on rp.role_id = m.role_id
  where m.user_id = (select auth.uid())
    and m.status = 'active'
    and rp.permission_code = p_permission;
$$;

create or replace function private.has_permission(p_org uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.org_ids_with(p_permission) o where o = p_org
  );
$$;

-- ---------------------------------------------------------------------------
-- Reference data: permission catalogue and system roles.
-- Keep in sync with src/lib/auth/permissions.ts (checked by
-- `npm run db:verify`).
-- ---------------------------------------------------------------------------
insert into public.permissions (code, module, description) values
  ('portfolio.read',     'portfolio',  'View portfolios'),
  ('portfolio.write',    'portfolio',  'Create and edit portfolios'),
  ('property.read',      'property',   'View properties, units and suites'),
  ('property.write',     'property',   'Create and edit properties, units and suites'),
  ('leasing.read',       'leasing',    'View leases and lease charges'),
  ('leasing.write',      'leasing',    'Create and edit leases and lease charges'),
  ('tenants.read',       'tenants',    'View tenant and resident records'),
  ('tenants.write',      'tenants',    'Create and edit tenant and resident records'),
  ('financials.read',    'financials', 'View GL accounts and financial records'),
  ('financials.write',   'financials', 'Post and edit financial records'),
  ('budgets.read',       'budgets',    'View budgets'),
  ('budgets.write',      'budgets',    'Create and edit draft budgets'),
  ('budgets.approve',    'budgets',    'Approve budgets'),
  ('operations.read',    'operations', 'View maintenance requests'),
  ('operations.write',   'operations', 'Create and edit maintenance requests'),
  ('vendors.read',       'vendors',    'View vendors'),
  ('vendors.write',      'vendors',    'Create and edit vendors'),
  ('documents.read',     'documents',  'View and download documents'),
  ('documents.write',    'documents',  'Upload and manage documents'),
  ('statements.read',    'statements', 'View operating statements'),
  ('statements.write',   'statements', 'Upload and edit operating statements'),
  ('statements.analyze', 'statements', 'Run operating statement analysis'),
  ('members.manage',     'admin',      'Invite members and assign roles'),
  ('settings.manage',    'admin',      'Manage organization settings');

insert into public.roles (organization_id, key, name, description, is_system) values
  (null, 'owner',             'Owner',             'Full access, including billing and ownership transfer', true),
  (null, 'admin',             'Administrator',     'Full access to data and settings', true),
  (null, 'asset_manager',     'Asset Manager',     'Asset strategy, valuations, budgets and financial performance', true),
  (null, 'portfolio_manager', 'Portfolio Manager', 'Portfolio-level oversight, reporting and budget approval', true),
  (null, 'property_manager',  'Property Manager',  'Day-to-day operations, leasing, tenants and vendors', true),
  (null, 'analyst',           'Analyst',           'Read access to all data plus statement analysis', true),
  (null, 'viewer',            'Viewer',            'Read-only access to portfolios, properties and operations; no financials or tenant records', true);

insert into public.role_permissions (role_id, permission_code)
select r.id, p.code
from public.roles r
join public.permissions p on (
  case r.key
    when 'owner' then true
    when 'admin' then true
    when 'asset_manager' then p.code in (
      'portfolio.read','portfolio.write','property.read','property.write',
      'leasing.read','tenants.read','financials.read','financials.write',
      'budgets.read','budgets.write','budgets.approve','operations.read',
      'vendors.read','documents.read','documents.write',
      'statements.read','statements.write','statements.analyze')
    when 'portfolio_manager' then p.code in (
      'portfolio.read','portfolio.write','property.read','leasing.read',
      'tenants.read','financials.read','budgets.read','budgets.approve',
      'operations.read','vendors.read','documents.read',
      'statements.read','statements.analyze')
    when 'property_manager' then p.code in (
      'portfolio.read','property.read','property.write','leasing.read','leasing.write',
      'tenants.read','tenants.write','financials.read','financials.write',
      'budgets.read','budgets.write','operations.read','operations.write',
      'vendors.read','vendors.write','documents.read','documents.write',
      'statements.read','statements.write')
    when 'analyst' then p.code like '%.read' or p.code = 'statements.analyze'
    when 'viewer' then p.code in ('portfolio.read','property.read','operations.read')
    else false
  end
)
where r.is_system;

-- ---------------------------------------------------------------------------
-- Organization bootstrap. Clients cannot insert into organizations directly;
-- this function creates the organization and makes the caller its owner in one
-- transaction.
-- ---------------------------------------------------------------------------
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

  return v_org;
end;
$$;
