-- =============================================================================
-- 20261217000300 "Other operating expenses" category
--
-- Uploaded statements often carry a miscellaneous operating expense line.
-- Without a standard category for it, such lines would have to be forced into
-- an unrelated category. It rolls up into operating expenses (inside NOI).
-- =============================================================================

insert into public.financial_categories (code, name, section, report_group, is_contra, sort_order)
values ('other_operating', 'Other operating expenses', 'operating_expense', 'operating_expenses', false, 210)
on conflict (code) do nothing;

-- New organizations get a matching account.
create or replace function private.seed_default_chart_of_accounts(p_org uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.gl_accounts (organization_id, account_number, name, account_type, category, asset_class, sort_order)
  values
    (p_org, '4000', 'Gross Potential Rent',                    'income',  'gross_potential_rent', null,          10),
    (p_org, '4010', 'Loss to Lease',                           'income',  'loss_to_lease',        null,          20),
    (p_org, '4020', 'Vacancy Loss',                            'income',  'vacancy_loss',         null,          30),
    (p_org, '4030', 'Concessions',                             'income',  'concessions',          null,          40),
    (p_org, '4040', 'Bad Debt',                                'income',  'bad_debt',             null,          50),
    (p_org, '4100', 'Expense Recoveries (CAM, Tax, Insurance)', 'income',  'expense_recoveries',   null,          60),
    (p_org, '4150', 'Percentage Rent',                         'income',  'percentage_rent',      'retail',      70),
    (p_org, '4200', 'Parking Income',                          'income',  'parking_income',       null,          80),
    (p_org, '4300', 'Other Income',                            'income',  'other_income',         null,          90),
    (p_org, '6010', 'Payroll & Benefits',                      'expense', 'payroll',              null,         100),
    (p_org, '6100', 'Repairs & Maintenance',                   'expense', 'repairs_maintenance',  null,         110),
    (p_org, '6150', 'Contract Services',                       'expense', 'contract_services',    null,         120),
    (p_org, '6200', 'Utilities',                               'expense', 'utilities',            null,         130),
    (p_org, '6300', 'Real Estate Taxes',                       'expense', 'real_estate_taxes',    null,         140),
    (p_org, '6350', 'Insurance',                               'expense', 'insurance',            null,         150),
    (p_org, '6400', 'Management Fees',                         'expense', 'management_fees',      null,         160),
    (p_org, '6500', 'General & Administrative',                'expense', 'general_admin',        null,         170),
    (p_org, '6600', 'Marketing & Leasing',                     'expense', 'marketing_leasing',    null,         180),
    (p_org, '6700', 'Turnover & Make-Ready',                   'expense', 'turnover',             'multifamily', 190),
    (p_org, '6900', 'Other Operating Expenses',                'expense', 'other_operating',      null,         195),
    (p_org, '7100', 'Capital Expenditures',                    'expense', 'capital_expenditures', null,         200),
    (p_org, '7200', 'Tenant Improvements',                     'expense', 'tenant_improvements',  null,         210),
    (p_org, '7300', 'Leasing Commissions',                     'expense', 'leasing_commissions',  null,         220)
  on conflict (organization_id, account_number) do nothing;
$$;

revoke all on function private.seed_default_chart_of_accounts(uuid) from public;

-- Existing organizations: add the account unless the number is taken.
insert into public.gl_accounts (organization_id, account_number, name, account_type, category, asset_class, sort_order)
select o.id, '6900', 'Other Operating Expenses', 'expense', 'other_operating', null, 195
from public.organizations o
on conflict (organization_id, account_number) do nothing;
