-- =============================================================================
-- 20261217000200 AI operating statement analysis (Phase 3)
--
-- Workflow: upload -> extract (Claude, server side) -> review mappings ->
-- validate -> compare -> AI commentary -> approve. Nothing reaches the
-- general ledger until a user approves the statement, and approval never
-- overwrites existing records unless the user explicitly chooses to replace
-- them. Every step is recorded in the audit log.
--
--   documents                 the stored file (private bucket), with SHA-256
--                             so the same file cannot be uploaded twice
--   operating_statements      what the user identified (property, asset class,
--                             period, type, actual or budget) plus extraction,
--                             validation, analysis and approval state
--   operating_statement_lines every row read from the document, with the
--                             original label and value preserved, the
--                             suggested and the approved mapping
--   statement_mapping_rules   saved mapping preferences for future uploads
--   financial_records         approved actuals, linked back to the statement
--
-- Custom categories are organization GL accounts (gl_accounts) that roll up
-- to a standard financial category, so NOI and every report stay consistent.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Documents: one copy of each statement file per organization.
-- ---------------------------------------------------------------------------
create unique index documents_statement_checksum_key
  on public.documents (organization_id, checksum_sha256)
  where checksum_sha256 is not null and document_type = 'operating_statement';

-- ---------------------------------------------------------------------------
-- Statements: identification, extraction, validation, analysis, approval.
-- ---------------------------------------------------------------------------
alter table public.operating_statements
  add column basis              text not null default 'actual' check (basis in ('actual', 'budget')),
  add column asset_class        text references public.asset_classes (code),
  add column extraction_model   text,
  add column extraction_started_at timestamptz,
  add column extracted_at       timestamptz,
  add column extraction_error   text,
  -- What the document itself says: stated property, period, columns, units,
  -- sign convention and reported totals. Validated against a schema in the app.
  add column extraction_meta    jsonb,
  add column validation_results jsonb,
  add column validated_at       timestamptz,
  add column analysis_model     text,
  add column analysis_error     text,
  add column analysis_reviewed_by uuid references public.profiles (id) on delete set null,
  add column analysis_reviewed_at timestamptz,
  add column approved_by        uuid references public.profiles (id) on delete set null,
  add column approved_at        timestamptz,
  -- How approval posted the figures: ledger (financial_records), draft budget,
  -- or kept with the statement only (no monthly breakdown to post).
  add column posting_target     text check (posting_target in ('ledger', 'budget_draft', 'statement_only')),
  add column posted_budget_id   uuid,
  add column replaced_record_count integer not null default 0,
  add constraint operating_statements_approval_consistent check ((status = 'approved') = (approved_at is not null)),
  add constraint operating_statements_posted_budget_fk foreign key (organization_id, posted_budget_id)
    references public.budgets (organization_id, id) on delete set null (posted_budget_id);

-- Only one approved uploaded statement per property, period, type and basis.
create unique index operating_statements_one_approved_key
  on public.operating_statements (organization_id, property_id, statement_type, period_start, period_end, basis)
  where status = 'approved' and source = 'uploaded';

create index operating_statements_org_created_idx on public.operating_statements (organization_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Statement lines: original values preserved next to the reviewed mapping.
--
--   source_label / source_amount   exactly as read from the document; never
--                                  changed after extraction
--   actual_amount                  the amount to post, normalized to the
--                                  ledger sign convention (income and expense
--                                  positive, contra revenue negative)
--   gl_account_id / category       the approved mapping
-- ---------------------------------------------------------------------------
alter table public.operating_statement_lines
  add column source_label        text,
  add column source_account_code text,
  add column source_amount       numeric(16, 2),
  add column source_location     text,
  add column section             text not null default 'unknown'
    check (section in ('revenue', 'operating_expense', 'capital', 'non_operating', 'other', 'unknown')),
  add column row_type            text not null default 'line' check (row_type in ('line', 'subtotal', 'total', 'heading')),
  -- Monthly amounts when the document has month columns (quarterly/annual).
  add column period_amounts      jsonb,
  add column suggested_category  text references public.financial_categories (code),
  add column suggested_gl_account_id uuid,
  add column mapping_confidence  numeric(4, 3) check (mapping_confidence between 0 and 1),
  add column mapping_source      text check (mapping_source in ('ai', 'preference', 'user')),
  add column mapping_status      text not null default 'needs_review'
    check (mapping_status in ('suggested', 'needs_review', 'approved', 'excluded')),
  add column mapping_reason      text,
  add column amount_edited       boolean not null default false,
  add column reviewed_by         uuid references public.profiles (id) on delete set null,
  add column reviewed_at         timestamptz,
  add constraint operating_statement_lines_category_fk foreign key (category) references public.financial_categories (code),
  add constraint operating_statement_lines_suggested_account_fk foreign key (organization_id, suggested_gl_account_id)
    references public.gl_accounts (organization_id, id) on delete set null (suggested_gl_account_id),
  -- A line item is only left out of posting on purpose, with a reason.
  add constraint operating_statement_lines_exclusion_reason check (
    mapping_status <> 'excluded' or row_type <> 'line' or nullif(btrim(coalesce(notes, '')), '') is not null),
  -- An approved line item names the account it posts to and an amount.
  add constraint operating_statement_lines_approved_complete check (
    mapping_status <> 'approved' or row_type <> 'line' or (gl_account_id is not null and actual_amount is not null)),
  add constraint operating_statement_lines_period_amounts_array check (
    period_amounts is null or jsonb_typeof(period_amounts) = 'array');

create index operating_statement_lines_statement_idx on public.operating_statement_lines (statement_id, line_order);

-- Original values cannot be edited once written (corrections go in actual_amount).
create or replace function private.protect_statement_line_source()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.source_label is distinct from old.source_label
     or new.source_amount is distinct from old.source_amount
     or new.source_account_code is distinct from old.source_account_code then
    raise exception 'The original label and value read from the document cannot be changed' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger operating_statement_lines_protect_source
  before update on public.operating_statement_lines
  for each row execute function private.protect_statement_line_source();

-- Lines of an approved statement are frozen (the ledger was posted from them).
create or replace function private.enforce_statement_line_lock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.statement_status;
begin
  select status into v_status from public.operating_statements
  where id = coalesce(new.statement_id, old.statement_id);
  if v_status = 'approved' then
    raise exception 'This statement is approved and its lines can no longer be changed' using errcode = '23514';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger operating_statement_lines_enforce_lock
  before insert or update or delete on public.operating_statement_lines
  for each row execute function private.enforce_statement_line_lock();

-- ---------------------------------------------------------------------------
-- Saved mapping preferences. A normalized source label (lower case, single
-- spaces, punctuation stripped) maps to a GL account, optionally only for one
-- asset class. Applied before AI suggestions on future uploads.
-- ---------------------------------------------------------------------------
create table public.statement_mapping_rules (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  normalized_label text not null check (normalized_label = lower(normalized_label) and length(normalized_label) between 1 and 200),
  asset_class      text references public.asset_classes (code),
  gl_account_id    uuid not null,
  example_label    text not null,
  use_count        integer not null default 0,
  last_used_at     timestamptz,
  created_by       uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint statement_mapping_rules_org_id_key unique (organization_id, id),
  constraint statement_mapping_rules_account_fk foreign key (organization_id, gl_account_id)
    references public.gl_accounts (organization_id, id) on delete cascade
);

create unique index statement_mapping_rules_label_key
  on public.statement_mapping_rules (organization_id, normalized_label, coalesce(asset_class, ''));

create trigger statement_mapping_rules_set_updated_at
  before update on public.statement_mapping_rules
  for each row execute function private.set_updated_at();

alter table public.statement_mapping_rules enable row level security;
grant select, insert, update, delete on public.statement_mapping_rules to authenticated;

create policy statement_mapping_rules_select on public.statement_mapping_rules
  for select to authenticated using (organization_id in (select private.org_ids_with('statements.read')));
create policy statement_mapping_rules_insert on public.statement_mapping_rules
  for insert to authenticated with check (organization_id in (select private.org_ids_with('statements.write')));
create policy statement_mapping_rules_update on public.statement_mapping_rules
  for update to authenticated
  using (organization_id in (select private.org_ids_with('statements.write')))
  with check (organization_id in (select private.org_ids_with('statements.write')));
create policy statement_mapping_rules_delete on public.statement_mapping_rules
  for delete to authenticated using (organization_id in (select private.org_ids_with('statements.write')));

-- ---------------------------------------------------------------------------
-- Approved actuals link back to their statement (and through it the file).
-- ---------------------------------------------------------------------------
alter table public.financial_records
  add column operating_statement_id uuid,
  add constraint financial_records_statement_fk foreign key (organization_id, operating_statement_id)
    references public.operating_statements (organization_id, id) on delete restrict,
  add constraint financial_records_statement_source check (
    (source = 'statement_upload') = (operating_statement_id is not null));

create index financial_records_statement_idx on public.financial_records (operating_statement_id)
  where operating_statement_id is not null;
create index financial_records_property_account_period_idx on public.financial_records (property_id, gl_account_id, period);

-- ---------------------------------------------------------------------------
-- Postings a statement would make: one row per account and month. Monthly
-- statements post their single column to the statement month; quarterly and
-- annual statements post their month columns, and only when every posted line
-- has a complete monthly breakdown (splitting a total would invent data).
-- security invoker: RLS on the caller applies.
-- ---------------------------------------------------------------------------
create or replace function public.statement_postings(p_statement uuid)
returns table (gl_account_id uuid, period date, amount numeric, line_count integer)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  s public.operating_statements%rowtype;
  v_months integer;
  v_incomplete integer;
begin
  select * into s from public.operating_statements where id = p_statement;
  if not found then
    raise exception 'Statement not found' using errcode = 'P0002';
  end if;
  v_months := (extract(year from s.period_end) - extract(year from s.period_start)) * 12
            + (extract(month from s.period_end) - extract(month from s.period_start)) + 1;

  if v_months = 1 then
    return query
      select l.gl_account_id, date_trunc('month', s.period_start)::date, sum(l.actual_amount), count(*)::integer
      from public.operating_statement_lines l
      where l.statement_id = p_statement and l.row_type = 'line' and l.mapping_status = 'approved'
      group by l.gl_account_id;
    return;
  end if;

  -- Every approved line must carry exactly one amount per month of the period,
  -- and the months must add up to the line total.
  select count(*) into v_incomplete
  from public.operating_statement_lines l
  where l.statement_id = p_statement and l.row_type = 'line' and l.mapping_status = 'approved'
    and (
      l.period_amounts is null
      or (select count(distinct (e ->> 'period')::date) from jsonb_array_elements(l.period_amounts) e
          where (e ->> 'period')::date between date_trunc('month', s.period_start)::date and s.period_end) <> v_months
      or jsonb_array_length(l.period_amounts) <> v_months
      or (select coalesce(sum((e ->> 'amount')::numeric), 0) from jsonb_array_elements(l.period_amounts) e) <> l.actual_amount
    );
  if v_incomplete > 0 then
    return; -- nothing can be posted month by month
  end if;

  return query
    select l.gl_account_id, (e ->> 'period')::date, sum((e ->> 'amount')::numeric(16, 2)), count(*)::integer
    from public.operating_statement_lines l
    cross join lateral jsonb_array_elements(l.period_amounts) e
    where l.statement_id = p_statement and l.row_type = 'line' and l.mapping_status = 'approved'
    group by l.gl_account_id, (e ->> 'period')::date;
end;
$$;

revoke all on function public.statement_postings(uuid) from public, anon;
grant execute on function public.statement_postings(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Existing ledger records that approval would collide with (same property,
-- account and month), so the user can decide before anything is written.
-- ---------------------------------------------------------------------------
create or replace function public.statement_conflicts(p_statement uuid)
returns table (gl_account_id uuid, period date, existing_amount numeric, existing_count integer, sources text[], new_amount numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.gl_account_id, p.period, sum(fr.amount), count(fr.id)::integer,
         array_agg(distinct fr.source::text), p.amount
  from public.statement_postings(p_statement) p
  join public.operating_statements s on s.id = p_statement
  join public.financial_records fr
    on fr.property_id = s.property_id and fr.gl_account_id = p.gl_account_id and fr.period = p.period
  group by p.gl_account_id, p.period, p.amount
  order by p.period, p.gl_account_id;
$$;

revoke all on function public.statement_conflicts(uuid) from public, anon;
grant execute on function public.statement_conflicts(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Approve a reviewed statement in one transaction.
--
--   actual basis: posts to financial_records (source statement_upload).
--     Existing records for the same property, account and month block the
--     approval unless p_replace is true, in which case exactly those records
--     are deleted first (each delete is in the audit log).
--   budget basis: a full fiscal year with monthly amounts becomes a new DRAFT
--     budget version; it still goes through the normal budget approval.
--   Anything that cannot be posted month by month is approved as a statement
--     of record only, and the reason is returned.
--
-- security invoker: the caller's RLS and permissions apply to every write.
-- ---------------------------------------------------------------------------
create or replace function public.approve_operating_statement(p_statement uuid, p_replace boolean default false)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  s public.operating_statements%rowtype;
  v_uid uuid := (select auth.uid());
  v_open integer;
  v_postings integer;
  v_conflicts integer;
  v_replaced integer := 0;
  v_inserted integer := 0;
  v_target text;
  v_budget uuid;
  v_fy smallint;
  v_fy_start smallint;
  v_version text;
  v_note text;
begin
  select * into s from public.operating_statements where id = p_statement for update;
  if not found then
    raise exception 'Statement not found' using errcode = 'P0002';
  end if;
  if not private.has_permission(s.organization_id, 'statements.write') then
    raise exception 'Your role cannot approve operating statements' using errcode = '42501';
  end if;
  if s.source <> 'uploaded' then
    raise exception 'Only uploaded statements are approved here' using errcode = '23514';
  end if;
  if s.status <> 'processed' then
    raise exception 'The statement must be extracted and reviewed before approval (status is %)', s.status using errcode = '23514';
  end if;

  select count(*) into v_open from public.operating_statement_lines
  where statement_id = p_statement and row_type = 'line' and mapping_status in ('suggested', 'needs_review');
  if v_open > 0 then
    raise exception '% line(s) still need a reviewed mapping', v_open using errcode = '23514';
  end if;

  select count(*) into v_postings from public.statement_postings(p_statement);

  if s.basis = 'actual' and v_postings > 0 then
    if not private.has_permission(s.organization_id, 'financials.write') then
      raise exception 'Posting actuals requires permission to post financial records' using errcode = '42501';
    end if;
    select count(*) into v_conflicts from public.statement_conflicts(p_statement);
    if v_conflicts > 0 and not p_replace then
      raise exception 'Approval would collide with % existing account-month(s); review them and choose to replace, or correct the statement', v_conflicts
        using errcode = '23505';
    end if;
    if v_conflicts > 0 then
      with doomed as (
        select fr.id
        from public.statement_postings(p_statement) p
        join public.financial_records fr
          on fr.property_id = s.property_id and fr.gl_account_id = p.gl_account_id and fr.period = p.period
      )
      delete from public.financial_records fr using doomed d where fr.id = d.id;
      get diagnostics v_replaced = row_count;
    end if;
    insert into public.financial_records
      (organization_id, property_id, gl_account_id, period, amount, source, operating_statement_id, reference, description, created_by)
    select s.organization_id, s.property_id, p.gl_account_id, p.period, p.amount, 'statement_upload', s.id,
           'Statement ' || left(s.id::text, 8),
           'Approved uploaded operating statement', v_uid
    from public.statement_postings(p_statement) p;
    get diagnostics v_inserted = row_count;
    v_target := 'ledger';

  elsif s.basis = 'budget' and v_postings > 0 then
    if not private.has_permission(s.organization_id, 'budgets.write') then
      raise exception 'Creating a draft budget requires permission to edit budgets' using errcode = '42501';
    end if;
    select o.fiscal_year_start_month into v_fy_start from public.organizations o where o.id = s.organization_id;
    v_fy := (extract(year from s.period_start) + case when extract(month from s.period_start) >= v_fy_start and v_fy_start > 1 then 1 else 0 end)::smallint;
    if (select count(distinct period) from public.statement_postings(p_statement)) <> 12 then
      v_target := 'statement_only';
      v_note := 'A budget upload becomes a draft budget only when it covers a full fiscal year with monthly amounts.';
    else
      v_version := 'Uploaded ' || to_char(now(), 'YYYY-MM-DD HH24:MI') || ' (' || left(s.id::text, 8) || ')';
      insert into public.budgets (organization_id, property_id, fiscal_year, version_name, status, notes, created_by)
      values (s.organization_id, s.property_id, v_fy, v_version, 'draft',
              'Created from an approved uploaded budget statement. Review and approve it in Budgets.', v_uid)
      returning id into v_budget;
      insert into public.budget_lines (organization_id, budget_id, gl_account_id, period, amount)
      select s.organization_id, v_budget, p.gl_account_id, p.period, p.amount
      from public.statement_postings(p_statement) p;
      get diagnostics v_inserted = row_count;
      v_target := 'budget_draft';
    end if;
  else
    v_target := 'statement_only';
    v_note := 'No monthly breakdown was available to post, so the figures are kept with the statement.';
  end if;

  update public.operating_statements
  set status = 'approved', approved_by = v_uid, approved_at = now(),
      posting_target = v_target, posted_budget_id = v_budget, replaced_record_count = v_replaced
  where id = p_statement;

  return jsonb_build_object(
    'posting_target', v_target, 'inserted', v_inserted, 'replaced', v_replaced,
    'budget_id', v_budget, 'note', v_note);
end;
$$;

revoke all on function public.approve_operating_statement(uuid, boolean) from public, anon;
grant execute on function public.approve_operating_statement(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- An approved statement keeps its identification and figures; only the AI
-- analysis fields may still change (commentary can be regenerated/reviewed).
-- ---------------------------------------------------------------------------
create or replace function private.enforce_statement_approval_lock()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_changed text[];
begin
  if old.status <> 'approved' then
    return new;
  end if;
  select array_agg(key) into v_changed
  from jsonb_each(to_jsonb(new)) n
  where n.value is distinct from (to_jsonb(old) -> key)
    and key not in ('updated_at', 'analysis_status', 'analysis_summary', 'analyzed_at', 'analysis_model',
                    'analysis_error', 'analysis_reviewed_by', 'analysis_reviewed_at');
  if v_changed is not null then
    raise exception 'An approved statement cannot be changed (%)', array_to_string(v_changed, ', ') using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger operating_statements_enforce_approval_lock
  before update on public.operating_statements
  for each row execute function private.enforce_statement_approval_lock();

-- ---------------------------------------------------------------------------
-- AI analysis is saved by roles with statements.analyze, which may not hold
-- statements.write (analysts, portfolio managers). These functions update
-- only the analysis columns, after checking that permission.
-- ---------------------------------------------------------------------------
create or replace function public.record_statement_analysis(
  p_statement uuid, p_status public.analysis_status, p_summary jsonb, p_model text, p_error text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from public.operating_statements where id = p_statement;
  if v_org is null or not private.has_permission(v_org, 'statements.analyze') then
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
  v_org uuid;
  v_status public.analysis_status;
begin
  select organization_id, analysis_status into v_org, v_status from public.operating_statements where id = p_statement;
  if v_org is null or not private.has_permission(v_org, 'statements.analyze') then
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

revoke all on function public.record_statement_analysis(uuid, public.analysis_status, jsonb, text, text) from public, anon;
revoke all on function public.mark_statement_analysis_reviewed(uuid) from public, anon;
grant execute on function public.record_statement_analysis(uuid, public.analysis_status, jsonb, text, text) to authenticated;
grant execute on function public.mark_statement_analysis_reviewed(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Audit: statements, lines, documents and mapping rules join the audited set.
-- The trigger function learns how to find the property of a statement line.
-- ---------------------------------------------------------------------------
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
  elsif v_property is null and tg_table_name = 'operating_statement_lines' then
    select s.property_id into v_property from public.operating_statements s
    where s.id = coalesce(v_new ->> 'statement_id', v_old ->> 'statement_id')::uuid;
  end if;

  insert into public.audit_log (organization_id, table_name, record_id, action, actor_id, changed_fields, old_data, new_data, property_id)
  values (v_org, tg_table_name, v_record, lower(tg_op), (select auth.uid()), v_changed, v_old, v_new, v_property);

  return null;
end;
$$;

revoke all on function private.write_audit_log() from public;

do $$
declare
  t text;
begin
  foreach t in array array['documents', 'operating_statements', 'operating_statement_lines', 'statement_mapping_rules']
  loop
    execute format(
      'create trigger %1$I after insert or update or delete on public.%2$I
         for each row execute function private.write_audit_log()',
      t || '_audit', t);
  end loop;
end;
$$;
