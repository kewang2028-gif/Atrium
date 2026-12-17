-- =============================================================================
-- 0600 Operations and documents: vendors, maintenance requests, documents,
-- operating statements
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Vendors
-- ---------------------------------------------------------------------------
create table public.vendors (
  id                     uuid primary key default gen_random_uuid(),
  organization_id        uuid not null references public.organizations (id) on delete cascade,
  name                   text not null,
  category               text not null,   -- hvac, plumbing, janitorial, ...
  contact_name           text,
  email                  text,
  phone                  text,
  address                text,
  insurance_expires_on   date,
  status                 public.record_status not null default 'active',
  notes                  text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint vendors_org_id_key unique (organization_id, id),
  constraint vendors_org_name_key unique (organization_id, name)
);

create trigger vendors_set_updated_at
  before update on public.vendors
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Maintenance requests (work orders)
-- ---------------------------------------------------------------------------
create table public.maintenance_requests (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  property_id     uuid not null,
  unit_id         uuid,
  tenant_id       uuid,
  vendor_id       uuid,
  request_number  text not null,
  title           text not null,
  description     text,
  category        text not null,
  priority        public.maintenance_priority not null default 'medium',
  status          public.maintenance_status not null default 'open',
  reported_at     timestamptz not null default now(),
  scheduled_for   timestamptz,
  completed_at    timestamptz,
  estimated_cost  numeric(14, 2) check (estimated_cost >= 0),
  actual_cost     numeric(14, 2) check (actual_cost >= 0),
  assigned_to     uuid references public.profiles (id) on delete set null,
  created_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint maintenance_requests_org_id_key unique (organization_id, id),
  constraint maintenance_requests_number_key unique (property_id, request_number),
  constraint maintenance_requests_property_fk foreign key (organization_id, property_id)
    references public.properties (organization_id, id) on delete cascade,
  constraint maintenance_requests_unit_fk foreign key (property_id, unit_id)
    references public.units (property_id, id) on delete set null (unit_id),
  constraint maintenance_requests_tenant_fk foreign key (organization_id, tenant_id)
    references public.tenants (organization_id, id) on delete set null (tenant_id),
  constraint maintenance_requests_vendor_fk foreign key (organization_id, vendor_id)
    references public.vendors (organization_id, id) on delete set null (vendor_id),
  constraint maintenance_requests_completion check (
    (status = 'completed') = (completed_at is not null)
  )
);

create index maintenance_requests_property_status_idx on public.maintenance_requests (property_id, status);
create index maintenance_requests_vendor_idx on public.maintenance_requests (vendor_id);
create index maintenance_requests_open_idx on public.maintenance_requests (organization_id, priority)
  where status not in ('completed', 'cancelled');

create trigger maintenance_requests_set_updated_at
  before update on public.maintenance_requests
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Uploaded documents. File bytes live in Supabase Storage (bucket
-- `documents`); this table holds metadata. Storage paths must start with the
-- organization id so storage policies can enforce isolation.
-- ---------------------------------------------------------------------------
create table public.documents (
  id                     uuid primary key default gen_random_uuid(),
  organization_id        uuid not null references public.organizations (id) on delete cascade,
  storage_bucket         text not null default 'documents',
  storage_path           text not null,
  file_name              text not null,
  mime_type              text not null,
  size_bytes             bigint not null check (size_bytes > 0 and size_bytes <= 104857600),
  checksum_sha256        text check (checksum_sha256 ~ '^[a-f0-9]{64}$'),
  document_type          public.document_type not null default 'other',
  property_id            uuid,
  lease_id               uuid,
  tenant_id              uuid,
  vendor_id              uuid,
  maintenance_request_id uuid,
  description            text,
  uploaded_by            uuid references public.profiles (id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint documents_org_id_key unique (organization_id, id),
  constraint documents_path_key unique (storage_bucket, storage_path),
  constraint documents_path_scoped check (storage_path like organization_id::text || '/%'),
  constraint documents_property_fk foreign key (organization_id, property_id)
    references public.properties (organization_id, id) on delete set null (property_id),
  constraint documents_lease_fk foreign key (organization_id, lease_id)
    references public.leases (organization_id, id) on delete set null (lease_id),
  constraint documents_tenant_fk foreign key (organization_id, tenant_id)
    references public.tenants (organization_id, id) on delete set null (tenant_id),
  constraint documents_vendor_fk foreign key (organization_id, vendor_id)
    references public.vendors (organization_id, id) on delete set null (vendor_id),
  constraint documents_maintenance_fk foreign key (organization_id, maintenance_request_id)
    references public.maintenance_requests (organization_id, id) on delete set null (maintenance_request_id)
);

create index documents_property_idx on public.documents (property_id);
create index documents_org_type_idx on public.documents (organization_id, document_type);

create trigger documents_set_updated_at
  before update on public.documents
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Operating statements: generated from financial records or uploaded (and,
-- in a later phase, parsed and analysed). Lines keep the raw label as it
-- appeared on the statement plus an optional mapping to the chart of accounts.
-- ---------------------------------------------------------------------------
create table public.operating_statements (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  property_id      uuid not null,
  statement_type   public.statement_type not null,
  period_start     date not null,
  period_end       date not null,
  source           public.statement_source not null,
  document_id      uuid,
  status           public.statement_status not null default 'pending',
  analysis_status  public.analysis_status not null default 'not_started',
  analysis_summary jsonb,
  analyzed_at      timestamptz,
  uploaded_by      uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint operating_statements_org_id_key unique (organization_id, id),
  constraint operating_statements_period_valid check (period_end >= period_start),
  constraint operating_statements_upload_has_document check (source <> 'uploaded' or document_id is not null),
  constraint operating_statements_property_fk foreign key (organization_id, property_id)
    references public.properties (organization_id, id) on delete cascade,
  constraint operating_statements_document_fk foreign key (organization_id, document_id)
    references public.documents (organization_id, id) on delete restrict
);

create index operating_statements_property_period_idx on public.operating_statements (property_id, period_end desc);

create trigger operating_statements_set_updated_at
  before update on public.operating_statements
  for each row execute function private.set_updated_at();

create table public.operating_statement_lines (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references public.organizations (id) on delete cascade,
  statement_id        uuid not null,
  gl_account_id       uuid,
  line_order          integer not null,
  line_label          text not null,
  category            text,
  actual_amount       numeric(16, 2),
  budget_amount       numeric(16, 2),
  prior_period_amount numeric(16, 2),
  notes               text,
  constraint operating_statement_lines_order_key unique (statement_id, line_order),
  constraint operating_statement_lines_statement_fk foreign key (organization_id, statement_id)
    references public.operating_statements (organization_id, id) on delete cascade,
  constraint operating_statement_lines_account_fk foreign key (organization_id, gl_account_id)
    references public.gl_accounts (organization_id, id) on delete set null (gl_account_id)
);
