-- =============================================================================
-- 0700 Row Level Security
--
-- Every table in `public` has RLS enabled. Access is granted only to the
-- `authenticated` role and only for organizations where the user is an active
-- member whose role carries the relevant permission. The `anon` role has no
-- table privileges at all.
--
-- The service role bypasses RLS by design; use it only in trusted server code
-- (never in the browser).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

grant usage on schema private to authenticated;
revoke all on all functions in schema private from public;
grant execute on function private.member_org_ids() to authenticated;
grant execute on function private.org_ids_with(text) to authenticated;
grant execute on function private.has_permission(uuid, text) to authenticated;

revoke all on function public.create_organization(text, text) from public;
revoke all on function public.create_organization(text, text) from anon;
grant execute on function public.create_organization(text, text) to authenticated;

-- Read-only reference data
grant select on public.asset_classes, public.permissions to authenticated;

-- Profiles: read and update only (rows are created by the auth trigger)
grant select, update on public.profiles to authenticated;

-- Organizations: read and update only (created via create_organization)
grant select, update on public.organizations to authenticated;

-- Everything else: full DML, constrained by the policies below
grant select, insert, update, delete on
  public.organization_members, public.roles, public.role_permissions,
  public.portfolios, public.properties, public.units,
  public.tenants, public.leases, public.lease_units, public.lease_charges,
  public.gl_accounts, public.financial_records, public.budgets, public.budget_lines,
  public.vendors, public.maintenance_requests, public.documents,
  public.operating_statements, public.operating_statement_lines
to authenticated;

grant select on public.v_property_monthly_noi to authenticated;

-- ---------------------------------------------------------------------------
-- Enable RLS on every public table
-- ---------------------------------------------------------------------------
do $$
declare
  t record;
begin
  for t in
    select tablename from pg_tables where schemaname = 'public'
  loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reference data
-- ---------------------------------------------------------------------------
create policy asset_classes_read on public.asset_classes
  for select to authenticated using (true);

create policy permissions_read on public.permissions
  for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- Organizations
-- ---------------------------------------------------------------------------
create policy organizations_select on public.organizations
  for select to authenticated
  using (id in (select private.member_org_ids()));

create policy organizations_update on public.organizations
  for update to authenticated
  using (id in (select private.org_ids_with('settings.manage')))
  with check (id in (select private.org_ids_with('settings.manage')));

-- ---------------------------------------------------------------------------
-- Profiles: yourself, plus people who share an organization with you.
-- ---------------------------------------------------------------------------
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or id in (
      select m.user_id from public.organization_members m
      where m.organization_id in (select private.member_org_ids())
    )
  );

create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Memberships, roles and role permissions
-- ---------------------------------------------------------------------------
create policy organization_members_select on public.organization_members
  for select to authenticated
  using (organization_id in (select private.member_org_ids()));

create policy organization_members_insert on public.organization_members
  for insert to authenticated
  with check (organization_id in (select private.org_ids_with('members.manage')));

create policy organization_members_update on public.organization_members
  for update to authenticated
  using (organization_id in (select private.org_ids_with('members.manage')))
  with check (organization_id in (select private.org_ids_with('members.manage')));

create policy organization_members_delete on public.organization_members
  for delete to authenticated
  using (organization_id in (select private.org_ids_with('members.manage')));

create policy roles_select on public.roles
  for select to authenticated
  using (is_system or organization_id in (select private.member_org_ids()));

create policy roles_insert on public.roles
  for insert to authenticated
  with check (organization_id in (select private.org_ids_with('members.manage')));

create policy roles_update on public.roles
  for update to authenticated
  using (organization_id in (select private.org_ids_with('members.manage')))
  with check (organization_id in (select private.org_ids_with('members.manage')));

create policy roles_delete on public.roles
  for delete to authenticated
  using (organization_id in (select private.org_ids_with('members.manage')));

create policy role_permissions_select on public.role_permissions
  for select to authenticated
  using (exists (select 1 from public.roles r where r.id = role_id));

create policy role_permissions_insert on public.role_permissions
  for insert to authenticated
  with check (exists (
    select 1 from public.roles r
    where r.id = role_id
      and r.organization_id in (select private.org_ids_with('members.manage'))
  ));

create policy role_permissions_delete on public.role_permissions
  for delete to authenticated
  using (exists (
    select 1 from public.roles r
    where r.id = role_id
      and r.organization_id in (select private.org_ids_with('members.manage'))
  ));

-- ---------------------------------------------------------------------------
-- Organization-scoped business tables: one read and one write permission each.
-- Generated so every table gets the same four policies.
-- ---------------------------------------------------------------------------
do $$
declare
  spec record;
begin
  for spec in
    select * from (values
      ('portfolios',                'portfolio'),
      ('properties',                'property'),
      ('units',                     'property'),
      ('tenants',                   'tenants'),
      ('leases',                    'leasing'),
      ('lease_units',               'leasing'),
      ('lease_charges',             'leasing'),
      ('gl_accounts',               'financials'),
      ('financial_records',         'financials'),
      ('budgets',                   'budgets'),
      ('budget_lines',              'budgets'),
      ('vendors',                   'vendors'),
      ('maintenance_requests',      'operations'),
      ('documents',                 'documents'),
      ('operating_statements',      'statements'),
      ('operating_statement_lines', 'statements')
    ) as s(table_name, module)
  loop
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
