-- =============================================================================
-- Uploaded statements replace whole property-months, not single accounts.
--
-- An approved operating statement is the statement of record for its property
-- and months. Replacing only the accounts that appear on it left other ledger
-- records for the same months in place (e.g. an account the statement does not
-- use), so the ledger no longer matched the approved statement and a line
-- mapped to a different account than before would be counted twice.
--
-- Conflicts now list every existing ledger record for the property in the
-- months the statement posts to (with the statement's amount, or null when the
-- account is not on the statement). Approval still refuses to proceed unless
-- the user explicitly chooses to replace them; replacing deletes exactly those
-- records (each delete is audited) and posts the statement.
-- =============================================================================

create or replace function public.statement_conflicts(p_statement uuid)
returns table (gl_account_id uuid, period date, existing_amount numeric, existing_count integer, sources text[], new_amount numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with p as (
    select * from public.statement_postings(p_statement)
  ), s as (
    select property_id from public.operating_statements where id = p_statement
  )
  select fr.gl_account_id, fr.period, sum(fr.amount), count(fr.id)::integer,
         array_agg(distinct fr.source::text),
         (select p.amount from p where p.gl_account_id = fr.gl_account_id and p.period = fr.period)
  from public.financial_records fr
  join s on fr.property_id = s.property_id
  where fr.period in (select distinct p.period from p)
    and fr.operating_statement_id is distinct from p_statement
  group by fr.gl_account_id, fr.period
  order by fr.period, fr.gl_account_id;
$$;

revoke all on function public.statement_conflicts(uuid) from public, anon;
grant execute on function public.statement_conflicts(uuid) to authenticated;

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
      raise exception 'The ledger already holds % account-month(s) for this property in the statement''s months; review them and choose to replace them, or correct the statement', v_conflicts
        using errcode = '23505';
    end if;
    if v_conflicts > 0 then
      delete from public.financial_records fr
      where fr.property_id = s.property_id
        and fr.period in (select distinct p.period from public.statement_postings(p_statement) p);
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
