-- =============================================================================
-- 0100 Foundation: schemas, enum types, shared trigger functions
-- -----------------------------------------------------------------------------
-- `private` holds helper functions used by RLS policies and triggers. It is not
-- exposed through the Supabase Data API (only `public` is), so these functions
-- cannot be called directly by clients except where explicitly granted.
-- =============================================================================

create schema if not exists private;

-- ---------------------------------------------------------------------------
-- Enum types. Stable, low-cardinality vocabularies only; anything an
-- organization may want to customise (GL categories, vendor categories,
-- maintenance categories) is plain text instead.
-- ---------------------------------------------------------------------------

create type public.member_status as enum ('invited', 'active', 'suspended');

create type public.investment_strategy as enum (
  'core', 'core_plus', 'value_add', 'opportunistic', 'development'
);

create type public.record_status as enum ('active', 'archived');

create type public.property_status as enum (
  'active', 'under_contract', 'in_development', 'disposed'
);

create type public.business_plan as enum (
  'core_hold', 'value_add', 'repositioning', 'lease_up', 'disposition'
);

create type public.space_type as enum ('residential_unit', 'commercial_suite');

create type public.unit_status as enum (
  'vacant', 'occupied', 'notice', 'down', 'model'
);

create type public.tenant_type as enum ('resident', 'commercial');

create type public.lease_type as enum (
  'residential', 'gross', 'modified_gross', 'nnn', 'percentage', 'ground'
);

create type public.lease_status as enum (
  'draft', 'pending', 'active', 'month_to_month', 'expired', 'terminated'
);

create type public.charge_frequency as enum ('monthly', 'quarterly', 'annual', 'one_time');

create type public.gl_account_type as enum (
  'income', 'expense', 'asset', 'liability', 'equity'
);

create type public.financial_record_source as enum (
  'manual', 'import', 'system', 'statement_upload'
);

create type public.budget_status as enum ('draft', 'submitted', 'approved', 'archived');

create type public.statement_type as enum ('monthly', 'quarterly', 'annual', 't12', 'ytd');

create type public.statement_source as enum ('generated', 'uploaded');

create type public.statement_status as enum (
  'pending', 'processing', 'processed', 'failed', 'reviewed'
);

create type public.analysis_status as enum (
  'not_started', 'queued', 'running', 'completed', 'failed'
);

create type public.maintenance_priority as enum ('low', 'medium', 'high', 'emergency');

create type public.maintenance_status as enum (
  'open', 'assigned', 'in_progress', 'on_hold', 'completed', 'cancelled'
);

create type public.document_type as enum (
  'operating_statement', 'lease', 'budget', 'invoice',
  'insurance_certificate', 'photo', 'other'
);

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
