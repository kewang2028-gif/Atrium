-- =============================================================================
-- 0400 Leasing: tenants, leases, lease_units, lease_charges
-- Property -> Unit/Suite -> Tenant -> Lease
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Tenants are organization-level so one tenant (e.g. a national retailer) can
-- hold leases at several properties.
-- ---------------------------------------------------------------------------
create table public.tenants (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  tenant_type        public.tenant_type not null,
  display_name       text not null,
  legal_name         text,
  contact_first_name text,
  contact_last_name  text,
  email              text,
  phone              text,
  industry           text,
  notes              text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint tenants_org_id_key unique (organization_id, id)
);

create index tenants_org_name_idx on public.tenants (organization_id, display_name);

create trigger tenants_set_updated_at
  before update on public.tenants
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Leases
-- ---------------------------------------------------------------------------
create table public.leases (
  id                    uuid primary key default gen_random_uuid(),
  organization_id       uuid not null references public.organizations (id) on delete cascade,
  property_id           uuid not null,
  tenant_id             uuid not null,
  lease_number          text not null,
  lease_type            public.lease_type not null,
  status                public.lease_status not null default 'draft',
  start_date            date not null,
  end_date              date,
  move_in_date          date,
  move_out_date         date,
  base_rent_monthly     numeric(14, 2) not null check (base_rent_monthly >= 0),
  security_deposit      numeric(14, 2) not null default 0 check (security_deposit >= 0),
  annual_escalation_pct numeric(5, 2) check (annual_escalation_pct between 0 and 25),
  notes                 text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint leases_org_id_key unique (organization_id, id),
  constraint leases_property_number_key unique (property_id, lease_number),
  constraint leases_dates_valid check (end_date is null or end_date >= start_date),
  constraint leases_move_dates_valid check (move_out_date is null or move_in_date is null or move_out_date >= move_in_date),
  constraint leases_property_fk foreign key (organization_id, property_id)
    references public.properties (organization_id, id) on delete cascade,
  constraint leases_tenant_fk foreign key (organization_id, tenant_id)
    references public.tenants (organization_id, id) on delete restrict
);

create index leases_property_status_idx on public.leases (property_id, status);
create index leases_tenant_idx on public.leases (tenant_id);
create index leases_end_date_idx on public.leases (organization_id, end_date) where status in ('active', 'month_to_month');

create trigger leases_set_updated_at
  before update on public.leases
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- A commercial lease can cover several suites; a residential lease covers one
-- unit. The unit must belong to the lease's property.
-- ---------------------------------------------------------------------------
create table public.lease_units (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  lease_id        uuid not null,
  unit_id         uuid not null,
  property_id     uuid not null,
  primary key (lease_id, unit_id),
  constraint lease_units_lease_fk foreign key (organization_id, lease_id)
    references public.leases (organization_id, id) on delete cascade,
  constraint lease_units_unit_fk foreign key (property_id, unit_id)
    references public.units (property_id, id) on delete cascade,
  constraint lease_units_property_fk foreign key (organization_id, property_id)
    references public.properties (organization_id, id) on delete cascade
);

create index lease_units_unit_idx on public.lease_units (unit_id);

-- The lease and the unit must be on the same property.
create or replace function private.enforce_lease_unit_property()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.leases l
    where l.id = new.lease_id and l.property_id = new.property_id
  ) then
    raise exception 'Unit % and lease % are on different properties', new.unit_id, new.lease_id
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger lease_units_enforce_property
  before insert or update on public.lease_units
  for each row execute function private.enforce_lease_unit_property();

-- ---------------------------------------------------------------------------
-- Recurring and one-time charges on a lease (rent steps, CAM, tax, parking).
-- ---------------------------------------------------------------------------
create table public.lease_charges (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  lease_id        uuid not null,
  charge_code     text not null check (charge_code ~ '^[a-z_]{2,40}$'),
  description     text,
  amount          numeric(14, 2) not null,
  frequency       public.charge_frequency not null default 'monthly',
  start_date      date not null,
  end_date        date,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint lease_charges_dates_valid check (end_date is null or end_date >= start_date),
  constraint lease_charges_lease_fk foreign key (organization_id, lease_id)
    references public.leases (organization_id, id) on delete cascade
);

create index lease_charges_lease_idx on public.lease_charges (lease_id);

create trigger lease_charges_set_updated_at
  before update on public.lease_charges
  for each row execute function private.set_updated_at();
