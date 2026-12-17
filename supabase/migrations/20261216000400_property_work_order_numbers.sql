-- Work order numbers follow the property's own sequence, matching the format
-- used by existing records: WO-<first part of the property code>-<n>, e.g.
-- WO-ALR-1007 for the eighth request at ALR-DEN. Replaces the single global
-- counter (WO-5000, WO-5001, ...) that ignored the property.

create or replace function private.assign_request_number()
returns trigger
language plpgsql
-- Definer rights so the maximum is read across all of the property's requests,
-- not only those the inserting user can see (which could repeat a number).
security definer
set search_path = ''
as $$
declare
  v_prefix text;
  v_next integer;
begin
  if coalesce(new.request_number, '') <> '' then
    return new;
  end if;

  select upper(split_part(code, '-', 1)) into v_prefix
  from public.properties
  where id = new.property_id;

  -- Two inserts for the same property must not pick the same number: hold a
  -- transaction-scoped lock per property while reading the current maximum.
  perform pg_advisory_xact_lock(hashtextextended('maintenance_request:' || new.property_id::text, 0));

  v_prefix := 'WO-' || coalesce(nullif(v_prefix, ''), 'P') || '-';

  -- Only numbers already in this format count, so manually entered or older
  -- numbers (e.g. WO-5000) do not move the sequence.
  select coalesce(max(substr(request_number, length(v_prefix) + 1)::integer), 999) + 1
  into v_next
  from public.maintenance_requests
  where property_id = new.property_id
    and starts_with(request_number, v_prefix)
    and substr(request_number, length(v_prefix) + 1) ~ '^\d{1,9}$';

  new.request_number := v_prefix || v_next;
  return new;
end;
$$;

-- The global counter is no longer used.
drop sequence if exists public.maintenance_request_number_seq;