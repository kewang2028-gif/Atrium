-- =============================================================================
-- 0800 Storage: private `documents` bucket with organization-scoped policies.
-- Object names must be "<organization_id>/<anything>".
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documents',
  'documents',
  false,
  104857600,  -- 100 MB, matches documents.size_bytes check
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'text/csv',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/png',
    'image/jpeg'
  ]
)
on conflict (id) do nothing;

-- Returns the organization id encoded in the first path segment, or null when
-- the segment is not a UUID (so malformed paths never match a policy).
create or replace function private.storage_path_org(p_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when split_part(p_name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then split_part(p_name, '/', 1)::uuid
    else null
  end;
$$;

grant execute on function private.storage_path_org(text) to authenticated;

create policy documents_bucket_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'documents'
    and private.storage_path_org(name) in (select private.org_ids_with('documents.read'))
  );

create policy documents_bucket_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'documents'
    and private.storage_path_org(name) in (select private.org_ids_with('documents.write'))
  );

create policy documents_bucket_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'documents'
    and private.storage_path_org(name) in (select private.org_ids_with('documents.write'))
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
  );
