-- =============================================================================
-- Audit history for important financial and operational changes.
--
-- A generic AFTER trigger writes one row per insert, update or delete on the
-- audited tables: who (auth.uid()), when, which fields changed, and the old
-- and new row images. Rows are written by a security definer function;
-- clients can only read them (audit.read), never insert, edit or delete.
--
-- Bulk loads (the sample seed) can set `app.skip_audit = 'on'` for their own
-- session to avoid thousands of rows of noise. Normal app traffic never sets it.
-- =============================================================================

create table public.audit_log (
  id              bigint generated always as identity primary key,
  -- Deliberately not a foreign key: the history must survive (and must not
  -- block) cascading deletes of the rows it describes.
  organization_id uuid not null,
  table_name      text not null,
  record_id       text not null,
  action          text not null check (action in ('insert', 'update', 'delete')),
  actor_id        uuid,
  changed_fields  text[],
  old_data        jsonb,
  new_data        jsonb,
  -- The property the change belongs to (directly or through its parent), so
  -- a property's history can be listed without scanning JSON.
  property_id     uuid,
  changed_at      timestamptz not null default now()
);

create index audit_log_org_time_idx on public.audit_log (organization_id, changed_at desc);
create index audit_log_record_idx on public.audit_log (table_name, record_id, changed_at desc);
create index audit_log_property_idx on public.audit_log (property_id, changed_at desc) where property_id is not null;

create or replace function private.write_audit_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_org uuid;
  v_record text;
  v_changed text[];
  v_property uuid;
begin
  if coalesce(current_setting('app.skip_audit', true), '') = 'on' then
    return null;
  end if;

  if tg_op in ('UPDATE', 'DELETE') then v_old := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := to_jsonb(new); end if;

  v_org := coalesce(v_new ->> 'organization_id', v_old ->> 'organization_id')::uuid;
  -- Join tables have no id column: use their composite key instead.
  v_record := coalesce(
    v_new ->> 'id', v_old ->> 'id',
    concat_ws(':',
      coalesce(coalesce(v_new, v_old) ->> 'lease_id', coalesce(v_new, v_old) ->> 'vendor_id'),
      coalesce(coalesce(v_new, v_old) ->> 'unit_id', coalesce(v_new, v_old) ->> 'property_id')));

  if tg_op = 'UPDATE' then
    select array_agg(key order by key) into v_changed
    from jsonb_each(v_new) n
    where key not in ('updated_at')
      and n.value is distinct from (v_old -> key);
    if v_changed is null then
      return null; -- nothing meaningful changed
    end if;
  end if;

  v_property := case
    when tg_table_name = 'properties' then coalesce(v_new ->> 'id', v_old ->> 'id')::uuid
    else nullif(coalesce(v_new ->> 'property_id', v_old ->> 'property_id'), '')::uuid
  end;
  if v_property is null and tg_table_name = 'budget_lines' then
    select b.property_id into v_property from public.budgets b
    where b.id = coalesce(v_new ->> 'budget_id', v_old ->> 'budget_id')::uuid;
  elsif v_property is null and tg_table_name = 'capital_project_costs' then
    select p.property_id into v_property from public.capital_projects p
    where p.id = coalesce(v_new ->> 'project_id', v_old ->> 'project_id')::uuid;
  end if;

  insert into public.audit_log (organization_id, table_name, record_id, action, actor_id, changed_fields, old_data, new_data, property_id)
  values (v_org, tg_table_name, v_record, lower(tg_op), (select auth.uid()), v_changed, v_old, v_new, v_property);

  return null;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'portfolios', 'properties', 'units', 'tenants', 'leases', 'lease_units',
    'gl_accounts', 'financial_records', 'budgets', 'budget_lines',
    'capital_projects', 'capital_project_costs', 'rent_receivables',
    'vendors', 'vendor_properties', 'maintenance_requests', 'organization_members'
  ]
  loop
    execute format(
      'create trigger %1$I after insert or update or delete on public.%2$I
         for each row execute function private.write_audit_log()',
      t || '_audit', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Permission and access
-- ---------------------------------------------------------------------------
insert into public.permissions (code, module, description) values
  ('audit.read', 'admin', 'View the audit history of changes');

insert into public.role_permissions (role_id, permission_code)
select r.id, 'audit.read'
from public.roles r
where r.is_system and r.key in ('owner', 'admin', 'asset_manager', 'portfolio_manager', 'analyst');

alter table public.audit_log enable row level security;
grant select on public.audit_log to authenticated;

create policy audit_log_select on public.audit_log
  for select to authenticated
  using (organization_id in (select private.org_ids_with('audit.read')));

revoke all on function private.write_audit_log() from public;
