-- =============================================================================
-- 0300 Portfolio / property hierarchy
-- Organization -> Portfolio -> Property -> Unit/Suite
--
-- Pattern: every tenant-scoped table carries organization_id and exposes
-- UNIQUE (organization_id, id). Children reference parents with a composite
-- foreign key (organization_id, parent_id), so a row can never point at a
-- parent that belongs to another organization, even via a buggy server path
-- that bypasses RLS.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Asset classes: global reference data.
-- ---------------------------------------------------------------------------
create table public.asset_classes (
  code        text primary key check (code ~ '^[a-z_]+$'),
  name        text not null,
  description text,
  space_type  public.space_type not null,
  sort_order  smallint not null default 0
);

insert into public.asset_classes (code, name, description, space_type, sort_order) values
  ('multifamily', 'Multifamily', 'Residential apartment communities', 'residential_unit', 1),
  ('retail',      'Retail',      'Shopping centers and street retail', 'commercial_suite', 2),
  ('office',      'Office',      'Office buildings and campuses',      'commercial_suite', 3);

-- ---------------------------------------------------------------------------
-- Portfolios
-- ---------------------------------------------------------------------------
create table public.portfolios (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name            text not null,
  code            text not null check (code ~ '^[A-Z0-9-]{2,20}$'),
  description     text,
  strategy        public.investment_strategy not null,
  inception_date  date,
  target_irr_pct  numeric(5, 2) check (target_irr_pct between -100 and 100),
  status          public.record_status not null default 'active',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint portfolios_org_id_key unique (organization_id, id),
  constraint portfolios_org_code_key unique (organization_id, code)
);

create trigger portfolios_set_updated_at
  before update on public.portfolios
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Properties
-- ---------------------------------------------------------------------------
create table public.properties (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations (id) on delete cascade,
  portfolio_id         uuid not null,
  asset_class          text not null references public.asset_classes (code),
  name                 text not null,
  code                 text not null check (code ~ '^[A-Z0-9-]{2,20}$'),
  address_line1        text not null,
  address_line2        text,
  city                 text not null,
  state_region         text not null,
  postal_code          text not null,
  country              char(2) not null default 'US',
  market               text,
  submarket            text,
  latitude             numeric(9, 6) check (latitude between -90 and 90),
  longitude            numeric(9, 6) check (longitude between -180 and 180),
  year_built           smallint check (year_built between 1800 and 2100),
  rentable_sf          numeric(12, 2) check (rentable_sf >= 0),
  unit_count           integer check (unit_count >= 0),
  land_acres           numeric(10, 3) check (land_acres >= 0),
  acquisition_date     date,
  acquisition_price    numeric(16, 2) check (acquisition_price >= 0),
  current_valuation    numeric(16, 2) check (current_valuation >= 0),
  valuation_date       date,
  debt_balance         numeric(16, 2) not null default 0 check (debt_balance >= 0),
  business_plan        public.business_plan not null default 'core_hold',
  status               public.property_status not null default 'active',
  property_manager_id  uuid references public.profiles (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint properties_org_id_key unique (organization_id, id),
  constraint properties_org_code_key unique (organization_id, code),
  constraint properties_portfolio_fk foreign key (organization_id, portfolio_id)
    references public.portfolios (organization_id, id) on delete restrict
);

create index properties_portfolio_idx on public.properties (portfolio_id);
create index properties_asset_class_idx on public.properties (organization_id, asset_class);
create index properties_manager_idx on public.properties (property_manager_id);

create trigger properties_set_updated_at
  before update on public.properties
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Units and commercial suites (one table, discriminated by space_type).
-- ---------------------------------------------------------------------------
create table public.units (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id) on delete cascade,
  property_id       uuid not null,
  unit_number       text not null,
  space_type        public.space_type not null,
  floor             text,
  floor_plan        text,
  bedrooms          smallint check (bedrooms between 0 and 10),
  bathrooms         numeric(3, 1) check (bathrooms between 0 and 10),
  rentable_sf       numeric(12, 2) not null check (rentable_sf > 0),
  usable_sf         numeric(12, 2) check (usable_sf > 0),
  market_rent       numeric(14, 2) check (market_rent >= 0),  -- monthly
  status            public.unit_status not null default 'vacant',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint units_org_id_key unique (organization_id, id),
  constraint units_property_id_key unique (property_id, id),
  constraint units_property_number_key unique (property_id, unit_number),
  constraint units_property_fk foreign key (organization_id, property_id)
    references public.properties (organization_id, id) on delete cascade,
  constraint units_residential_fields check (
    space_type = 'residential_unit' or (bedrooms is null and bathrooms is null)
  ),
  constraint units_usable_le_rentable check (usable_sf is null or usable_sf <= rentable_sf)
);

create index units_status_idx on public.units (property_id, status);

create trigger units_set_updated_at
  before update on public.units
  for each row execute function private.set_updated_at();
