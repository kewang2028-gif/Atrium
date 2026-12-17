-- =============================================================================
-- Demo users for a HOSTED project, locked.
--
-- The fictional sample organization (supabase/seeds/02_sample_data.sql) refers
-- to seven demo users by id: they own records, manage properties and appear in
-- the change history. This file creates those users so the sample data loads,
-- but nobody can sign in as them:
--   * the password is random and never stored or shown anywhere, and
--   * the account is banned until the year 9999.
-- Use it instead of 01_demo_users.sql, whose shared password is in the code.
-- Emails use the reserved .example domain, so no email can reach anyone.
--
-- Load order on a hosted project (after `supabase db push`):
--   npx supabase db query --remote --yes -f scripts/hosted/demo-users-locked.sql
--   npx supabase db query --remote --yes -f supabase/seeds/02_sample_data.sql
-- Then add your own account to the organization (see README, "Demo on a
-- hosted project").
-- =============================================================================

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, banned_until,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select
  '00000000-0000-0000-0000-000000000000', t.id::uuid, 'authenticated', 'authenticated', t.email,
  extensions.crypt(encode(extensions.gen_random_bytes(32), 'hex'), extensions.gen_salt('bf')),
  now(), '9999-12-31'::timestamptz,
  '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object('full_name', t.full_name), now(), now(), '', '', '', ''
from (values
  ('5a0d0000-0000-4000-8000-000000000001', 'avery.lindqvist@harborline.example', 'Avery Lindqvist'),
  ('5a0d0000-0000-4000-8000-000000000002', 'jordan.okafor@harborline.example', 'Jordan Okafor'),
  ('5a0d0000-0000-4000-8000-000000000003', 'priya.raman@harborline.example', 'Priya Raman'),
  ('5a0d0000-0000-4000-8000-000000000004', 'mateo.alvarez@harborline.example', 'Mateo Alvarez'),
  ('5a0d0000-0000-4000-8000-000000000005', 'hannah.brooks@harborline.example', 'Hannah Brooks'),
  ('5a0d0000-0000-4000-8000-000000000006', 'samuel.chen@harborline.example', 'Samuel Chen'),
  ('5a0d0000-0000-4000-8000-000000000007', 'grace.whitaker@harborline.example', 'Grace Whitaker')
) as t(id, email, full_name)
on conflict (id) do nothing;
