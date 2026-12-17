-- =============================================================================
-- Phase 4: property-level access, data integrity and transactional writes
--
-- 1. Indexes for foreign keys that had none (deletes and joins on these
--    columns no longer scan the child table).
-- 2. Function privileges: nothing in `private` is executable by anon or PUBLIC
--    unless granted here.
-- 3. Property-level access. A role's `property_scope` is either
--    'organization' (every property in the organization) or 'assigned' (only
--    properties where the member is the assigned property manager). The
--    system Property Manager role is 'assigned'. Every property-scoped table
--    and its child tables enforce this in Row Level Security, so it holds for
--    any client, not only this application.
-- 4. Storage objects are readable only through a document row the user can
--    see (property scope included).
-- 5. Guards that stop a delete from silently removing history (financial
--    records, leases with history, approved budgets).
-- 6. Transactional functions for writes that change several tables at once.
--    All are SECURITY INVOKER: Row Level Security still applies to every
--    statement inside them.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Foreign key indexes
-- ---------------------------------------------------------------------------
create index if not exists lease_units_property_idx on public.lease_units (property_id);
create index if not exists leases_previous_idx on public.leases (previous_lease_id) where previous_lease_id is not null;
create index if not exists maintenance_requests_tenant_idx on public.maintenance_requests (tenant_id) where tenant_id is not null;
create index if not exists maintenance_requests_unit_idx on public.maintenance_requests (unit_id) where unit_id is not null;
create index if not exists capital_project_costs_vendor_idx on public.capital_project_costs (vendor_id) where vendor_id is not null;
create index if not exists operating_statement_lines_account_idx on public.operating_statement_lines (gl_account_id) where gl_account_id is not null;
create index if not exists operating_statement_lines_suggested_account_idx on public.operating_statement_lines (suggested_gl_account_id) where suggested_gl_account_id is not null;
create index if not exists operating_statements_document_idx on public.operating_statements (document_id) where document_id is not null;
create index if not exists operating_statements_posted_budget_idx on public.operating_statements (posted_budget_id) where posted_budget_id is not null;
create index if not exists documents_property_idx on public.documents (property_id) where property_id is not null;
create index if not exists documents_lease_idx on public.documents (lease_id) where lease_id is not null;
create index if not exists documents_tenant_idx on public.documents (tenant_id) where tenant_id is not null;
create index if not exists documents_vendor_idx on public.documents (vendor_id) where vendor_id is not null;
create index if not exists documents_maintenance_idx on public.documents (maintenance_request_id) where maintenance_request_id is not null;
-- One document row per stored file: a second row pointing at the same object
-- would let a user reach a file through a row they can see.
create unique index if not exists documents_storage_object_key on public.documents (storage_bucket, storage_path);
create index if not exists statement_mapping_rules_account_idx on public.statement_mapping_rules (gl_account_id);
create index if not exists gl_accounts_parent_idx on public.gl_accounts (parent_id) where parent_id is not null;
create index if not exists properties_org_manager_idx on public.properties (organization_id, property_manager_id);

-- ---------------------------------------------------------------------------
-- 2. Function privileges
-- ---------------------------------------------------------------------------
-- Repeated at the end of this file for the functions it creates. (Per-schema
-- default privileges cannot remove PUBLIC's default EXECUTE, so every
-- migration that adds a function revokes it explicitly.)
revoke execute on all functions in schema private from public, anon;
grant execute on function private.member_org_ids() to authenticated;
grant execute on function private.org_ids_with(text) to authenticated;
grant execute on function private.has_permission(uuid, text) to authenticated;
grant execute on function private.storage_path_org(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Property-level access
-- ---------------------------------------------------------------------------
alter table public.roles add column if not exists property_scope text not null default 'organization';
alter table public.roles drop constraint if exists roles_property_scope_check;
alter table public.roles add constraint roles_property_scope_check check (property_scope in ('organization', 'assigned'));
comment on column public.roles.property_scope is
  'organization: the role reaches every property in the organization. assigned: only properties where the member is the property manager.';
update public.roles set property_scope = 'assigned' where is_system and key = 'property_manager';

/** Organizations where the user holds the permission with organization-wide scope. */
create or replace function private.org_wide_ids_with(p_permission text)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select m.organization_id
  from public.organization_members m
  join public.roles r on r.id = m.role_id
  join public.role_permissions rp on rp.role_id = m.role_id
  where m.user_id = (select auth.uid()) and m.status = 'active'
    and rp.permission_code = p_permission and r.property_scope = 'organization';
$$;

/** Organizations where the user holds the permission for assigned properties only. */
create or replace function private.assigned_scope_org_ids(p_permission text)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select m.organization_id
  from public.organization_members m
  join public.roles r on r.id = m.role_id
  join public.role_permissions rp on rp.role_id = m.role_id
  where m.user_id = (select auth.uid()) and m.status = 'active'
    and rp.permission_code = p_permission and r.property_scope = 'assigned';
$$;

/** Properties the user manages, in organizations where their role is property-scoped. */
create or replace function private.assigned_property_ids(p_permission text)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select p.id
  from public.properties p
  where p.property_manager_id = (select auth.uid())
    and p.organization_id in (select private.assigned_scope_org_ids(p_permission));
$$;

create or replace function private.assigned_lease_ids(p_permission text)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select l.id from public.leases l where l.property_id in (select private.assigned_property_ids(p_permission));
$$;

create or replace function private.assigned_budget_ids(p_permission text)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select b.id from public.budgets b where b.property_id in (select private.assigned_property_ids(p_permission));
$$;

create or replace function private.assigned_statement_ids(p_permission text)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select s.id from public.operating_statements s where s.property_id in (select private.assigned_property_ids(p_permission));
$$;

create or replace function private.assigned_capital_project_ids(p_permission text)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select c.id from public.capital_projects c where c.property_id in (select private.assigned_property_ids(p_permission));
$$;

/**
 * Tenants a property-scoped user may see: those with a lease at one of their
 * properties, and those with no lease anywhere yet (new prospects). Tenants
 * whose leases are all at other properties stay hidden.
 */
create or replace function private.assigned_tenant_ids(p_permission text)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select l.tenant_id from public.leases l
  where l.property_id in (select private.assigned_property_ids(p_permission))
  union
  select t.id from public.tenants t
  where t.organization_id in (select private.assigned_scope_org_ids(p_permission))
    and not exists (select 1 from public.leases l where l.tenant_id = t.id);
$$;

/** True when the user holds the permission for this property (either scope). */
create or replace function private.can_access_property(p_property uuid, p_permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.properties p
    where p.id = p_property
      and (p.organization_id in (select private.org_wide_ids_with(p_permission))
           or p.id in (select private.assigned_property_ids(p_permission)))
  );
$$;

grant execute on function private.org_wide_ids_with(text) to authenticated;
grant execute on function private.assigned_scope_org_ids(text) to authenticated;
grant execute on function private.assigned_property_ids(text) to authenticated;
grant execute on function private.assigned_lease_ids(text) to authenticated;
grant execute on function private.assigned_budget_ids(text) to authenticated;
grant execute on function private.assigned_statement_ids(text) to authenticated;
grant execute on function private.assigned_capital_project_ids(text) to authenticated;
grant execute on function private.assigned_tenant_ids(text) to authenticated;
grant execute on function private.can_access_property(uuid, text) to authenticated;

-- Properties: the row's own manager column decides, so a new property created
-- by a property manager must name them as its manager.
drop policy if exists properties_select on public.properties;
drop policy if exists properties_insert on public.properties;
drop policy if exists properties_update on public.properties;
drop policy if exists properties_delete on public.properties;

create policy properties_select on public.properties for select to authenticated
  using (organization_id in (select private.org_wide_ids_with('property.read'))
         or (property_manager_id = (select auth.uid()) and organization_id in (select private.assigned_scope_org_ids('property.read'))));
create policy properties_insert on public.properties for insert to authenticated
  with check (organization_id in (select private.org_wide_ids_with('property.write'))
         or (property_manager_id = (select auth.uid()) and organization_id in (select private.assigned_scope_org_ids('property.write'))));
create policy properties_update on public.properties for update to authenticated
  using (organization_id in (select private.org_wide_ids_with('property.write'))
         or (property_manager_id = (select auth.uid()) and organization_id in (select private.assigned_scope_org_ids('property.write'))))
  with check (organization_id in (select private.org_wide_ids_with('property.write'))
         or (property_manager_id = (select auth.uid()) and organization_id in (select private.assigned_scope_org_ids('property.write'))));
create policy properties_delete on public.properties for delete to authenticated
  using (organization_id in (select private.org_wide_ids_with('property.write'))
         or (property_manager_id = (select auth.uid()) and organization_id in (select private.assigned_scope_org_ids('property.write'))));

-- Tenants: new tenants (no lease yet) can be created by property-scoped users.
drop policy if exists tenants_select on public.tenants;
drop policy if exists tenants_insert on public.tenants;
drop policy if exists tenants_update on public.tenants;
drop policy if exists tenants_delete on public.tenants;

create policy tenants_select on public.tenants for select to authenticated
  using (organization_id in (select private.org_wide_ids_with('tenants.read'))
         or id in (select private.assigned_tenant_ids('tenants.read')));
create policy tenants_insert on public.tenants for insert to authenticated
  with check (organization_id in (select private.org_wide_ids_with('tenants.write'))
         or organization_id in (select private.assigned_scope_org_ids('tenants.write')));
create policy tenants_update on public.tenants for update to authenticated
  using (organization_id in (select private.org_wide_ids_with('tenants.write'))
         or id in (select private.assigned_tenant_ids('tenants.write')))
  with check (organization_id in (select private.org_wide_ids_with('tenants.write'))
         or organization_id in (select private.assigned_scope_org_ids('tenants.write')));
create policy tenants_delete on public.tenants for delete to authenticated
  using (organization_id in (select private.org_wide_ids_with('tenants.write'))
         or id in (select private.assigned_tenant_ids('tenants.write')));

-- Every other property-scoped table: one generated set of four policies.
-- %1$s in `assigned` is replaced with the quoted permission code.
do $$
declare
  spec record;
  r text;
  w text;
begin
  for spec in
    select * from (values
      ('units',                     'property',   'property_id in (select private.assigned_property_ids(%1$s))'),
      ('leases',                    'leasing',    'property_id in (select private.assigned_property_ids(%1$s))'),
      ('lease_units',               'leasing',    'property_id in (select private.assigned_property_ids(%1$s))'),
      ('lease_charges',             'leasing',    'lease_id in (select private.assigned_lease_ids(%1$s))'),
      ('tenant_sales',              'leasing',    'property_id in (select private.assigned_property_ids(%1$s))'),
      ('financial_records',         'financials', 'property_id in (select private.assigned_property_ids(%1$s))'),
      ('rent_receivables',          'financials', 'property_id in (select private.assigned_property_ids(%1$s))'),
      ('budgets',                   'budgets',    'property_id in (select private.assigned_property_ids(%1$s))'),
      ('budget_lines',              'budgets',    'budget_id in (select private.assigned_budget_ids(%1$s))'),
      ('capital_projects',          'budgets',    'property_id in (select private.assigned_property_ids(%1$s))'),
      ('capital_project_costs',     'budgets',    'project_id in (select private.assigned_capital_project_ids(%1$s))'),
      ('maintenance_requests',      'operations', 'property_id in (select private.assigned_property_ids(%1$s))'),
      ('documents',                 'documents',  'property_id in (select private.assigned_property_ids(%1$s))'),
      ('operating_statements',      'statements', 'property_id in (select private.assigned_property_ids(%1$s))'),
      ('operating_statement_lines', 'statements', 'statement_id in (select private.assigned_statement_ids(%1$s))'),
      ('vendor_properties',         'vendors',    'property_id in (select private.assigned_property_ids(%1$s))')
    ) as s(table_name, module, assigned)
  loop
    r := format('(organization_id in (select private.org_wide_ids_with(%1$L)) or %2$s)',
                spec.module || '.read', format(spec.assigned, quote_literal(spec.module || '.read')));
    w := format('(organization_id in (select private.org_wide_ids_with(%1$L)) or %2$s)',
                spec.module || '.write', format(spec.assigned, quote_literal(spec.module || '.write')));

    execute format('drop policy if exists %I on public.%I', spec.table_name || '_select', spec.table_name);
    execute format('drop policy if exists %I on public.%I', spec.table_name || '_insert', spec.table_name);
    execute format('drop policy if exists %I on public.%I', spec.table_name || '_update', spec.table_name);
    execute format('drop policy if exists %I on public.%I', spec.table_name || '_delete', spec.table_name);

    execute format('create policy %I on public.%I for select to authenticated using %s', spec.table_name || '_select', spec.table_name, r);
    execute format('create policy %I on public.%I for insert to authenticated with check %s', spec.table_name || '_insert', spec.table_name, w);
    execute format('create policy %I on public.%I for update to authenticated using %s with check %s', spec.table_name || '_update', spec.table_name, w, w);
    execute format('create policy %I on public.%I for delete to authenticated using %s', spec.table_name || '_delete', spec.table_name, w);
  end loop;
end;
$$;

-- AI analysis functions run as their owner, so they check property access themselves.
create or replace function public.record_statement_analysis(
  p_statement uuid, p_status public.analysis_status, p_summary jsonb, p_model text, p_error text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_property uuid;
begin
  select property_id into v_property from public.operating_statements where id = p_statement;
  if v_property is null or not private.can_access_property(v_property, 'statements.analyze') then
    raise exception 'Your role cannot run statement analysis' using errcode = '42501';
  end if;
  update public.operating_statements
  set analysis_status = p_status,
      analysis_summary = case when p_status = 'completed' then p_summary else analysis_summary end,
      analyzed_at = case when p_status = 'completed' then now() else analyzed_at end,
      analysis_model = case when p_status = 'completed' then p_model else analysis_model end,
      analysis_error = p_error,
      analysis_reviewed_by = case when p_status = 'completed' then null else analysis_reviewed_by end,
      analysis_reviewed_at = case when p_status = 'completed' then null else analysis_reviewed_at end
  where id = p_statement;
end;
$$;

create or replace function public.mark_statement_analysis_reviewed(p_statement uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_property uuid;
  v_status public.analysis_status;
begin
  select property_id, analysis_status into v_property, v_status from public.operating_statements where id = p_statement;
  if v_property is null or not private.can_access_property(v_property, 'statements.analyze') then
    raise exception 'Your role cannot review statement analysis' using errcode = '42501';
  end if;
  if v_status <> 'completed' then
    raise exception 'There is no completed analysis to review' using errcode = '23514';
  end if;
  update public.operating_statements
  set analysis_reviewed_by = (select auth.uid()), analysis_reviewed_at = now()
  where id = p_statement;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Storage: an object is reachable only through a document row the user can
--    see (property scope included). An object with no document row (an
--    upload whose row could not be written) is reachable only by the user who
--    uploaded it, so they can remove it. Deleting a document removes its file
--    first, while the row still grants access, and then the row.
-- ---------------------------------------------------------------------------
create or replace function private.can_access_document_object(p_name text, p_permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.documents d
    where d.storage_bucket = 'documents'
      and d.storage_path = p_name
      and d.organization_id = private.storage_path_org(p_name)
      and (d.organization_id in (select private.org_wide_ids_with(p_permission))
           or d.property_id in (select private.assigned_property_ids(p_permission)))
  );
$$;

create or replace function private.document_object_is_orphan(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.documents d where d.storage_bucket = 'documents' and d.storage_path = p_name);
$$;

grant execute on function private.can_access_document_object(text, text) to authenticated;
grant execute on function private.document_object_is_orphan(text) to authenticated;

drop policy if exists documents_bucket_select on storage.objects;
drop policy if exists documents_bucket_update on storage.objects;
drop policy if exists documents_bucket_delete on storage.objects;

create policy documents_bucket_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'documents'
    and private.storage_path_org(name) in (select private.org_ids_with('documents.read'))
    and (private.can_access_document_object(name, 'documents.read')
         or (owner_id = (select auth.uid())::text and private.document_object_is_orphan(name)))
  );

create policy documents_bucket_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'documents'
    and private.storage_path_org(name) in (select private.org_ids_with('documents.write'))
    and (private.can_access_document_object(name, 'documents.write')
         or (owner_id = (select auth.uid())::text and private.document_object_is_orphan(name)))
  )
  with check (
    bucket_id = 'documents'
    and private.storage_path_org(name) in (select private.org_ids_with('documents.write'))
  );

create policy documents_bucket_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'documents'
    and private.storage_path_org(name) in (select private.org_ids_with('documents.write'))
    and (private.can_access_document_object(name, 'documents.write')
         or (owner_id = (select auth.uid())::text and private.document_object_is_orphan(name)))
  );

-- ---------------------------------------------------------------------------
-- 5. Delete guards. History is kept: archive or dispose instead of deleting.
--    A database administrator can remove a whole fictional organization by
--    setting `app.allow_history_purge = 'on'` in that session.
-- ---------------------------------------------------------------------------
create or replace function private.purge_allowed()
returns boolean language sql stable set search_path = '' as $$
  select coalesce(current_setting('app.allow_history_purge', true), '') = 'on';
$$;

create or replace function private.guard_property_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.purge_allowed() then return old; end if;
  if exists (select 1 from public.financial_records where property_id = old.id)
     or exists (select 1 from public.leases where property_id = old.id and status not in ('draft', 'pending'))
     or exists (select 1 from public.operating_statements where property_id = old.id and status = 'approved')
     or exists (select 1 from public.budgets where property_id = old.id and status = 'approved') then
    raise exception 'This property has financial, lease or budget history and cannot be deleted. Set its status to Disposed instead.'
      using errcode = '23503';
  end if;
  return old;
end;
$$;

create or replace function private.guard_lease_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.purge_allowed() then return old; end if;
  -- A property being deleted (already checked above) takes its draft leases with it.
  if old.status not in ('draft', 'pending')
     or exists (select 1 from public.rent_receivables where lease_id = old.id)
     or exists (select 1 from public.tenant_sales where lease_id = old.id) then
    raise exception 'Only draft and pending leases without receivables or sales history can be deleted. Set the status to Terminated or Expired instead.'
      using errcode = '23503';
  end if;
  return old;
end;
$$;

create or replace function private.guard_unit_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.purge_allowed() then return old; end if;
  if exists (
    select 1 from public.lease_units lu join public.leases l on l.id = lu.lease_id
    where lu.unit_id = old.id and l.status not in ('draft', 'pending')
  ) then
    raise exception 'This space is on lease records and cannot be deleted. Mark it as down instead.' using errcode = '23503';
  end if;
  return old;
end;
$$;

create or replace function private.guard_budget_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.purge_allowed() then return old; end if;
  if old.status = 'approved' then
    raise exception 'An approved budget cannot be deleted. Archive it instead.' using errcode = '23503';
  end if;
  return old;
end;
$$;

drop trigger if exists properties_guard_delete on public.properties;
create trigger properties_guard_delete before delete on public.properties
  for each row execute function private.guard_property_delete();
drop trigger if exists leases_guard_delete on public.leases;
create trigger leases_guard_delete before delete on public.leases
  for each row execute function private.guard_lease_delete();
drop trigger if exists units_guard_delete on public.units;
create trigger units_guard_delete before delete on public.units
  for each row execute function private.guard_unit_delete();
drop trigger if exists budgets_guard_delete on public.budgets;
create trigger budgets_guard_delete before delete on public.budgets
  for each row execute function private.guard_budget_delete();

-- ---------------------------------------------------------------------------
-- 6. Transactional writes (SECURITY INVOKER: RLS applies inside)
-- ---------------------------------------------------------------------------

/** Creates or updates a lease and sets its spaces in one transaction. */
create or replace function public.save_lease(p_id uuid, p_lease jsonb, p_unit_ids uuid[])
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r public.leases;
  v_id uuid;
  v_org uuid;
begin
  if coalesce(cardinality(p_unit_ids), 0) = 0 then
    raise exception 'Select at least one unit or suite' using errcode = '23514';
  end if;
  r := jsonb_populate_record(null::public.leases, p_lease);
  if p_id is null then
    insert into public.leases (
      organization_id, property_id, tenant_id, lease_number, lease_type, status, start_date, end_date,
      move_in_date, move_out_date, base_rent_monthly, security_deposit, annual_escalation_pct,
      renewal_option_count, renewal_option_term_months, renewal_notice_months, is_renewal, ti_allowance, leasing_commission)
    values (
      r.organization_id, r.property_id, r.tenant_id, r.lease_number, r.lease_type, r.status, r.start_date, r.end_date,
      r.move_in_date, r.move_out_date, r.base_rent_monthly, coalesce(r.security_deposit, 0), r.annual_escalation_pct,
      r.renewal_option_count, r.renewal_option_term_months, r.renewal_notice_months, coalesce(r.is_renewal, false), r.ti_allowance, r.leasing_commission)
    returning id, organization_id into v_id, v_org;
  else
    update public.leases set
      property_id = r.property_id, tenant_id = r.tenant_id, lease_number = r.lease_number, lease_type = r.lease_type,
      status = r.status, start_date = r.start_date, end_date = r.end_date, move_in_date = r.move_in_date,
      move_out_date = r.move_out_date, base_rent_monthly = r.base_rent_monthly, security_deposit = coalesce(r.security_deposit, 0),
      annual_escalation_pct = r.annual_escalation_pct, renewal_option_count = r.renewal_option_count,
      renewal_option_term_months = r.renewal_option_term_months, renewal_notice_months = r.renewal_notice_months,
      is_renewal = coalesce(r.is_renewal, false), ti_allowance = r.ti_allowance, leasing_commission = r.leasing_commission
    where id = p_id
    returning id, organization_id into v_id, v_org;
    if v_id is null then
      raise exception 'The lease was not found or your role cannot change it' using errcode = 'P0002';
    end if;
  end if;

  delete from public.lease_units
  where lease_id = v_id and (unit_id <> all (p_unit_ids) or property_id <> r.property_id);
  insert into public.lease_units (organization_id, lease_id, unit_id, property_id)
  select v_org, v_id, u, r.property_id
  from (select distinct unnest(p_unit_ids) as u) x
  where not exists (select 1 from public.lease_units lu where lu.lease_id = v_id and lu.unit_id = x.u);
  return v_id;
end;
$$;

/** Creates a draft budget with its lines in one transaction. */
create or replace function public.create_budget(p_budget jsonb, p_lines jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  b public.budgets;
  v_id uuid;
begin
  b := jsonb_populate_record(null::public.budgets, p_budget);
  insert into public.budgets (organization_id, property_id, fiscal_year, version_name, status, notes, created_by)
  values (b.organization_id, b.property_id, b.fiscal_year, b.version_name, 'draft', b.notes, (select auth.uid()))
  returning id into v_id;
  insert into public.budget_lines (organization_id, budget_id, gl_account_id, period, amount)
  select b.organization_id, v_id, l.gl_account_id, l.period, l.amount
  from jsonb_to_recordset(coalesce(p_lines, '[]'::jsonb)) as l(gl_account_id uuid, period date, amount numeric);
  return v_id;
end;
$$;

/** Saves a draft budget's grid: upserts and removals succeed or fail together. */
create or replace function public.save_budget_lines(p_budget uuid, p_upserts jsonb, p_removals jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_org uuid;
  v_status public.budget_status;
  v_n integer := 0;
  v_m integer := 0;
begin
  select organization_id, status into v_org, v_status from public.budgets where id = p_budget;
  if v_org is null then
    raise exception 'The budget was not found or your role cannot change it' using errcode = 'P0002';
  end if;
  if v_status <> 'draft' then
    raise exception 'Only draft budgets can be edited' using errcode = '23514';
  end if;
  insert into public.budget_lines (organization_id, budget_id, gl_account_id, period, amount)
  select v_org, p_budget, l.gl_account_id, l.period, l.amount
  from jsonb_to_recordset(coalesce(p_upserts, '[]'::jsonb)) as l(gl_account_id uuid, period date, amount numeric)
  on conflict (budget_id, gl_account_id, period) do update set amount = excluded.amount;
  get diagnostics v_n = row_count;
  delete from public.budget_lines bl
  using jsonb_to_recordset(coalesce(p_removals, '[]'::jsonb)) as x(gl_account_id uuid, period date)
  where bl.budget_id = p_budget and bl.gl_account_id = x.gl_account_id and bl.period = x.period;
  get diagnostics v_m = row_count;
  return v_n + v_m;
end;
$$;

/** Creates or updates a vendor and sets the properties it serves in one transaction. */
create or replace function public.save_vendor(p_id uuid, p_vendor jsonb, p_property_ids uuid[])
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v public.vendors;
  v_id uuid;
  v_org uuid;
  v_ids uuid[] := coalesce(p_property_ids, '{}');
begin
  v := jsonb_populate_record(null::public.vendors, p_vendor);
  if p_id is null then
    insert into public.vendors (
      organization_id, name, category, contact_name, email, phone, address, insurance_expires_on, status, notes,
      contract_start_date, contract_end_date, contract_amount, contract_terms)
    values (
      v.organization_id, v.name, v.category, v.contact_name, v.email, v.phone, v.address, v.insurance_expires_on,
      coalesce(v.status, 'active'), v.notes, v.contract_start_date, v.contract_end_date, v.contract_amount, v.contract_terms)
    returning id, organization_id into v_id, v_org;
  else
    update public.vendors set
      name = v.name, category = v.category, contact_name = v.contact_name, email = v.email, phone = v.phone,
      address = v.address, insurance_expires_on = v.insurance_expires_on, status = coalesce(v.status, status), notes = v.notes,
      contract_start_date = v.contract_start_date, contract_end_date = v.contract_end_date,
      contract_amount = v.contract_amount, contract_terms = v.contract_terms
    where id = p_id
    returning id, organization_id into v_id, v_org;
    if v_id is null then
      raise exception 'The vendor was not found or your role cannot change it' using errcode = 'P0002';
    end if;
  end if;
  -- Only links the user can see are removed (RLS), so a property-scoped user
  -- does not detach a vendor from properties they do not manage.
  delete from public.vendor_properties where vendor_id = v_id and property_id <> all (v_ids);
  insert into public.vendor_properties (organization_id, vendor_id, property_id)
  select v_org, v_id, x.p from (select distinct unnest(v_ids) as p) x
  where not exists (select 1 from public.vendor_properties vp where vp.vendor_id = v_id and vp.property_id = x.p);
  return v_id;
end;
$$;

/** Records an uploaded statement: its document row and statement row together. */
create or replace function public.register_uploaded_statement(p_document jsonb, p_statement jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  d public.documents;
  s public.operating_statements;
  v_doc uuid;
  v_stmt uuid;
begin
  d := jsonb_populate_record(null::public.documents, p_document);
  s := jsonb_populate_record(null::public.operating_statements, p_statement);
  if d.organization_id is distinct from s.organization_id or d.property_id is distinct from s.property_id then
    raise exception 'The document and statement must belong to the same organization and property' using errcode = '23514';
  end if;
  insert into public.documents (
    organization_id, storage_bucket, storage_path, file_name, mime_type, size_bytes, checksum_sha256,
    document_type, property_id, uploaded_by)
  values (
    d.organization_id, d.storage_bucket, d.storage_path, d.file_name, d.mime_type, d.size_bytes, d.checksum_sha256,
    'operating_statement', d.property_id, (select auth.uid()))
  returning id into v_doc;
  insert into public.operating_statements (
    organization_id, property_id, statement_type, period_start, period_end, source, document_id, status, basis,
    asset_class, uploaded_by)
  values (
    s.organization_id, s.property_id, s.statement_type, s.period_start, s.period_end, 'uploaded', v_doc, 'pending',
    s.basis, s.asset_class, (select auth.uid()))
  returning id into v_stmt;
  return v_stmt;
end;
$$;

/**
 * Replaces a statement's extracted lines and records the extraction in one
 * transaction, so a failed write never leaves a statement half-extracted.
 */
create or replace function public.replace_statement_lines(p_statement uuid, p_lines jsonb, p_extraction jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_org uuid;
  v_status public.statement_status;
  v_n integer;
begin
  select organization_id, status into v_org, v_status from public.operating_statements where id = p_statement for update;
  if v_org is null then
    raise exception 'The statement was not found or your role cannot change it' using errcode = 'P0002';
  end if;
  if v_status = 'approved' or v_status = 'discarded' then
    raise exception 'This statement is % and cannot be re-extracted', v_status using errcode = '23514';
  end if;
  delete from public.operating_statement_lines where statement_id = p_statement;
  insert into public.operating_statement_lines (
    organization_id, statement_id, line_order, line_label, source_label, source_account_code, source_amount,
    source_location, section, row_type, actual_amount, budget_amount, prior_period_amount, period_amounts,
    suggested_category, suggested_gl_account_id, gl_account_id, category, mapping_confidence, mapping_source,
    mapping_status, mapping_reason, notes)
  select
    v_org, p_statement, l.line_order, l.line_label, l.source_label, l.source_account_code, l.source_amount,
    l.source_location, l.section, l.row_type, l.actual_amount, l.budget_amount, l.prior_period_amount, l.period_amounts,
    l.suggested_category, l.suggested_gl_account_id, l.gl_account_id, l.category, l.mapping_confidence, l.mapping_source,
    l.mapping_status, l.mapping_reason, l.notes
  from jsonb_populate_recordset(null::public.operating_statement_lines, coalesce(p_lines, '[]'::jsonb)) as l;
  get diagnostics v_n = row_count;
  update public.operating_statements set
    status = 'processed',
    extracted_at = now(),
    extraction_model = p_extraction ->> 'model',
    extraction_meta = p_extraction -> 'meta',
    extraction_error = null,
    -- A new extraction invalidates earlier commentary.
    analysis_status = 'not_started', analysis_summary = null, analyzed_at = null,
    analysis_reviewed_by = null, analysis_reviewed_at = null
  where id = p_statement;
  return v_n;
end;
$$;

/**
 * Deletes an unapproved uploaded statement (its lines go with it) after
 * checking its status under a row lock, and returns its document's id and
 * storage path. The caller then removes the file (the document row still
 * grants access to it) and finally the document row.
 */
create or replace function public.delete_uploaded_statement(p_statement uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_status public.statement_status;
  v_doc uuid;
  v_path text;
  v_n integer;
begin
  select status, document_id into v_status, v_doc from public.operating_statements where id = p_statement for update;
  if v_status is null then
    raise exception 'The statement was not found or your role cannot change it' using errcode = 'P0002';
  end if;
  if v_status in ('approved', 'processing') then
    raise exception 'A statement that is % cannot be deleted', v_status using errcode = '23514';
  end if;
  if v_doc is not null and not exists (
    select 1 from public.documents d where d.id = v_doc
      and (d.organization_id in (select private.org_wide_ids_with('documents.write'))
           or d.property_id in (select private.assigned_property_ids('documents.write')))) then
    raise exception 'Your role cannot delete the statement''s document' using errcode = '42501';
  end if;
  delete from public.operating_statements where id = p_statement;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    raise exception 'Your role cannot delete this statement' using errcode = '42501';
  end if;
  select storage_path into v_path from public.documents where id = v_doc;
  return jsonb_build_object('document_id', v_doc, 'storage_path', v_path);
end;
$$;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.save_lease(uuid, jsonb, uuid[])',
    'public.create_budget(jsonb, jsonb)',
    'public.save_budget_lines(uuid, jsonb, jsonb)',
    'public.save_vendor(uuid, jsonb, uuid[])',
    'public.register_uploaded_statement(jsonb, jsonb)',
    'public.replace_statement_lines(uuid, jsonb, jsonb)',
    'public.delete_uploaded_statement(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end;
$$;

-- Functions created above: only the explicit grants to `authenticated` remain.
revoke execute on all functions in schema private from public, anon;
