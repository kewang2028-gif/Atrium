-- Scale test (LOCAL DATABASE ONLY). Run with: npm run perf:scale
--
-- Builds a large FICTIONAL organization ("Scale Test Holdings (fictional)")
-- inside one transaction, times the queries the dashboards and lists issue
-- (as signed-in users, so Row Level Security applies), then ROLLS BACK:
-- nothing is left in the database.
--
--   300 properties (100 per asset class), 36 months of actuals on 18 accounts
--   -> 194,400 GL rows; 18,000 units; 36,000 leases and tenants; 6,000 work orders.
--
-- Never run this against a hosted or production project.

\set ON_ERROR_STOP on
\timing off
begin;

insert into auth.users (id, email, aud, role) values
  ('eeeeeeee-0000-4000-8000-000000000001', 'scale.owner@example.test', 'authenticated', 'authenticated'),
  ('eeeeeeee-0000-4000-8000-000000000002', 'scale.pm@example.test', 'authenticated', 'authenticated');

select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-4000-8000-000000000001","role":"authenticated"}', true);
select public.create_organization('Scale Test Holdings (fictional)', 'scale-test-holdings') as org \gset

insert into public.organization_members (organization_id, user_id, role_id, status, joined_at)
select :'org', 'eeeeeeee-0000-4000-8000-000000000002', r.id, 'active', now()
from public.roles r where r.organization_id is null and r.key = 'property_manager';

insert into public.properties (organization_id, asset_class, name, code, address_line1, city, state_region, postal_code, property_manager_id)
select :'org', (array['multifamily','retail','office'])[1 + (i % 3)],
       'Scale Property ' || i || ' (fictional)', 'SCL-' || lpad(i::text, 4, '0'), i || ' Test Way', 'Testville', 'TX', '00000',
       case when i <= 10 then 'eeeeeeee-0000-4000-8000-000000000002'::uuid end
from generate_series(1, 300) i;

-- 36 months x 18 accounts per property
insert into public.financial_records (organization_id, property_id, gl_account_id, period, amount, source)
select :'org', p.id, a.id, (date '2024-01-01' + make_interval(months => m))::date,
       round((case when a.account_number like '40%' and a.account_number <> '4000' then -1 else 1 end) * (1000 + random() * 9000)::numeric, 2),
       'import'
from public.properties p
cross join generate_series(0, 35) m
cross join lateral (
  select id, account_number from public.gl_accounts g
  where g.organization_id = :'org' and g.account_number in
    ('4000','4010','4020','4030','4040','4100','4200','4300','6010','6100','6150','6200','6300','6350','6400','6500','6600','7100')
) a
where p.organization_id = :'org';

insert into public.units (organization_id, property_id, unit_number, space_type, rentable_sf, market_rent, bedrooms, bathrooms)
select :'org', p.id, lpad(u::text, 4, '0'),
       case when p.asset_class = 'multifamily' then 'residential_unit' else 'commercial_suite' end::space_type,
       case when p.asset_class = 'multifamily' then 850 else 2500 end, 1500,
       case when p.asset_class = 'multifamily' then 1 + (u % 3) end, case when p.asset_class = 'multifamily' then 1 end
from public.properties p cross join generate_series(1, 60) u
where p.organization_id = :'org';

-- Two tenants and two leases per unit: one expired, one current.
create temporary table scale_units on commit drop as
  select u.id unit_id, u.property_id, row_number() over () n from public.units u where u.organization_id = :'org';

insert into public.tenants (organization_id, tenant_type, display_name, email)
select :'org', 'resident', 'Scale Tenant ' || n || '-' || k, 'scale' || n || '-' || k || '@example.test'
from scale_units cross join generate_series(1, 2) k;

create temporary table scale_tenants on commit drop as
  select id, (regexp_match(display_name, 'Scale Tenant (\d+)-(\d)'))[1]::bigint n, (regexp_match(display_name, 'Scale Tenant (\d+)-(\d)'))[2]::int k
  from public.tenants where organization_id = :'org';

insert into public.leases (organization_id, property_id, tenant_id, lease_number, lease_type, status, start_date, end_date, base_rent_monthly)
select :'org', su.property_id, t.id, 'SCL-' || su.n || '-' || t.k, 'residential',
       case when t.k = 1 then 'expired' else 'active' end::lease_status,
       case when t.k = 1 then date '2023-01-01' else date '2025-01-01' end,
       case when t.k = 1 then date '2024-12-31' else date '2026-12-31' end + (su.n % 365)::int,
       1400 + (su.n % 300)
from scale_units su join scale_tenants t on t.n = su.n;

insert into public.lease_units (organization_id, lease_id, unit_id, property_id)
select :'org', l.id, su.unit_id, su.property_id
from public.leases l join scale_units su on l.lease_number like 'SCL-' || su.n || '-%' and l.property_id = su.property_id
where l.organization_id = :'org';

insert into public.maintenance_requests (organization_id, property_id, request_number, title, category, priority, status, reported_at, completed_at)
select :'org', p.id, 'SCL-WO-' || p.code || '-' || w, 'Scale work order ' || w, 'general',
       (array['low','medium','high','emergency'])[1 + (w % 4)]::maintenance_priority,
       case when w % 3 = 0 then 'open' else 'completed' end::maintenance_status, now() - make_interval(days => w * 7),
       case when w % 3 = 0 then null else now() - make_interval(days => w * 7 - 2) end
from public.properties p cross join generate_series(1, 20) w
where p.organization_id = :'org';

analyze public.financial_records, public.leases, public.lease_units, public.units, public.tenants, public.maintenance_requests, public.properties;

select 'rows' as check, (select count(*) from public.financial_records where organization_id = :'org') gl,
       (select count(*) from public.units where organization_id = :'org') units,
       (select count(*) from public.leases where organization_id = :'org') leases,
       (select count(*) from public.maintenance_requests where organization_id = :'org') work_orders;

\timing on
\echo '== baseline without RLS (database owner): 24 months of monthly actuals =='
select count(*), sum(noi) from public.v_property_monthly_financials where organization_id = :'org' and period between '2025-01-01' and '2026-12-01';
\timing off

-- ---------------------------------------------------------------------------
-- Timed queries, as the organization owner (RLS on)
-- ---------------------------------------------------------------------------
set local role authenticated;
\timing on
\echo '== owner: 24 months of monthly actuals (dashboard / reports) =='
select count(*), sum(noi) from public.v_property_monthly_financials where organization_id = :'org' and period between '2025-01-01' and '2026-12-01';
\echo '== owner: latest closed period (through the monthly view) =='
select period from public.v_property_monthly_financials where organization_id = :'org' and period < '2026-12-01' order by period desc limit 1;
\echo '== owner: latest closed period (financial_records index, as the app now queries) =='
select period from public.financial_records where organization_id = :'org' and period < '2026-12-01' order by period desc limit 1;
\echo '== owner: current leases with spaces (rent roll, occupancy) =='
select count(*) from public.v_lease_details where organization_id = :'org' and status in ('active','month_to_month');
\echo '== owner: all tenants (tenant list) =='
select count(*) from public.tenants where organization_id = :'org';
\echo '== owner: one property statement (36 months) =='
select count(*) from public.v_property_monthly_financials where organization_id = :'org' and property_id = (select id from public.properties where code = 'SCL-0150' and organization_id = :'org');
\timing off

-- ---------------------------------------------------------------------------
-- The same as a property manager assigned 10 of the 300 properties
-- ---------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
\timing on
\echo '== property manager: 24 months of monthly actuals (10 properties visible) =='
select count(*), count(distinct property_id) from public.v_property_monthly_financials where organization_id = :'org' and period between '2025-01-01' and '2026-12-01';
\echo '== property manager: current leases =='
select count(*) from public.v_lease_details where organization_id = :'org' and status in ('active','month_to_month');
\echo '== property manager: tenants =='
select count(*) from public.tenants where organization_id = :'org';
\timing off

rollback;
\echo 'Rolled back: no scale-test data remains.'
