# Project: Architecture and Design

## Purpose

A commercial real estate operating platform for owners and operators of
multifamily, retail and office assets. Yardi Voyager is the functional
reference for scope (rent roll, leasing, GL-based financials, budgets, work
orders, vendors), not a design to copy. The visual language is inspired by
Apple's Liquid Glass and kept restrained: glass appears only where it helps
orientation, and solid surfaces carry financial content.

## Stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Framework | Next.js 16.5 (App Router), React 19.3 | `cacheComponents` and `partialPrefetching` enabled; request-time data sits inside `<Suspense>`. Dev and build use webpack with Next.js's WebAssembly compiler, because Windows Smart App Control blocks the native one on the development machine; Turbopack remains available as `npm run dev:turbo` where the native compiler loads |
| Styling pipeline | Tailwind 4 through PostCSS (`@tailwindcss/postcss`) | Works with both webpack and Turbopack; replaced the Turbopack-only loader |
| Language | TypeScript 5 (strict, `noUncheckedIndexedAccess`) | |
| Styling | Tailwind CSS 4.3 (CSS-first `@theme`) | Brand tokens and glass utilities in `src/app/globals.css` |
| Components | shadcn/ui (Radix, "nova" preset) | Primitives in `src/components/ui`, restyled by tokens |
| Charts | Recharts 3 | Wrapped in `ChartCard` with a chart/table toggle |
| Icons | lucide-react | |
| Database and auth | Supabase (PostgreSQL, Auth, Storage) via `@supabase/ssr` | Every page reads and writes through the signed-in user's session; RLS enforces access |
| Validation | zod 4 | Server-action input validation (added in Phase 2) |
| Database testing | PGlite (WASM Postgres), dev only | Verifies migrations, RLS, triggers and views without a Supabase project |
| AI | Claude API through `@anthropic-ai/sdk` 1.21 (Phase 3), server only | Model `claude-opus-5-5`; structured outputs validated with zod; server-side refusal fallback enabled |
| Spreadsheets | SheetJS `xlsx` 0.20.3 from the SheetJS CDN (Phase 3), server only | Reads .xlsx/.xls into text for extraction |
| End-to-end testing | Playwright 1.66 with `@axe-core/playwright` (Phase 4), dev only | Runs in the installed Microsoft Edge; local hosts only |
| Hosting (planned) | Vercel (app) + Supabase (database, auth, storage) | Runbook in README; not deployed |

No technology from the brief was replaced. Additions: zod (form validation in
server actions), PGlite (dev-only test database), `server-only` (guards
server modules), in Phase 3 the Anthropic SDK (the official client for the
Claude API) and SheetJS, and in Phase 4 Playwright and axe-core (dev only,
for browser and accessibility tests; approved by the project owner). SheetJS is installed from its own CDN because the
`xlsx` package on npm stopped at 0.18.5, which has known vulnerabilities
(prototype pollution, ReDoS); 0.20.3 is the maintained release.

## Application structure

```
Browser
  └─ src/proxy.ts                         refreshes Supabase auth cookies; redirects signed-out users to /login
      └─ app/(app)/layout.tsx             AppShell (getShellData: org, permissions, search index, derived alerts)
          └─ app/(app)/<section>/page.tsx static shell + <Suspense> child that awaits data
                ├─ lib/data/<module>.ts   loaders: Supabase queries under the user's session (RLS enforced)
                │     └─ lib/finance/*    pure, decimal-safe calculations (unit tested)
                └─ <section>/actions.ts   server actions: authorize(permission) → zod parse → write → revalidate
```

- **All data comes from Supabase.** There are no static arrays or hard-coded
  financial values in the application. Sample data exists only as a seeded,
  clearly flagged organization (`organizations.is_sample = true`), which shows a
  "fictional sample organization" banner.
- **Every query is scoped twice:** the loader filters by the active organization
  and RLS enforces the same rule in the database. `fetchAll` pages past
  PostgREST's 1,000-row cap.
- **Writes** go through server actions. Each one re-authenticates
  (`authorize(permission)`), validates with zod (`src/lib/actions/fields.ts`),
  writes as the user (RLS applies) and maps database errors to plain messages
  (`describeDbError`). The UI hides controls the role cannot use; the database
  rejects them regardless.
- **Server components by default.** Interactive tables, filters, dialogs and
  charts are small client components. Only plain data crosses that boundary.
- **URL state:** filters (`portfolio`, `property`, `class`, `period`, `asOf`,
  `from`, `to`), tabs (`tab`), lease scope (`scope`), the selected statement,
  and for the large lists their search, page, sort and filters (`q`, `page`,
  `sort`, `dir`, `type`, `status`, `occ`, `alerts`, `view`, `priority`) are
  search params, so views are shareable and reload-safe. Unknown or
  out-of-range values fall back to defaults (`src/lib/data/list-query.ts`).
- **Server-side lists.** Tenants, units, leases and work orders are searched,
  sorted and paged on the server (50 rows per page, `src/lib/data/pm-lists.ts`);
  only the requested page is sent to the browser. Properties and vendors are
  small and stay client-side.
- **Multi-step writes are transactions.** Saving a lease with its units, a
  budget with its lines, a vendor with its properties, and registering,
  re-extracting or deleting an uploaded statement each run in one database
  function, so a failure leaves nothing half-written.
- **Browser storage** holds only the sidebar-collapsed preference and the active
  organization cookie. No financial data is stored in the browser.

### Routes

| Route | Content |
| --- | --- |
| `/` Portfolio Overview | KPIs (value, NOI, revenue, opex, occupancy, property and portfolio counts); NOI trend; actual vs budget with coverage; performance by asset class; property rankings; upcoming lease expirations; outstanding maintenance. Filters: portfolio, property, class, period, as-of, custom range |
| `/asset-management` | Property directory (search, filter, sort) and property create |
| `/asset-management/[id]` | Tabs: Overview, Financials (T12/YTD/month statement vs budget and prior, 24-month history, manual actuals), Budget (versions, monthly grid editor, submit/approve/return workflow, variance), Capex (projects, cost entries, remaining), Metrics (asset-class KPIs), History (audit log) |
| `/portfolio-management` | Portfolio CRUD and property assignment; consolidated KPIs; NOI, revenue/expense, occupancy and allocation charts; budget variances; comparison by class and portfolio; rankings |
| `/property-management` | Tabs: Properties, Tenants, Units & suites (rent roll and availability), Leases (alerts, history), Maintenance (work orders), Vendors. Property selector; create, edit and delete dialogs |
| `/property-management/tenants/[id]` | Tenant contact, lease history, billed vs collected rent, maintenance requests |
| `/ai-analysis` | Statement upload (property, type, period, actual or budget), Claude API status, upload history with filters (property, month, status), and statements generated from the ledger with rule-based variance flags |
| `/ai-analysis/[statementId]` | Review of one upload, in workflow order: details, extraction, line mapping (approve, edit, exclude with reason, custom accounts, saved preferences), validation and reconciliation, comparison (prior period, prior year, approved budget or a chosen period; charts and significant changes), AI commentary, approval. Original file download; discard, restore, delete |
| `/settings` | Organization, connection status, members, role/permission matrix (from the database), organization-wide change history |
| `/login`, `/welcome` | Email/password sign-in; create an organization when the user has none |

## Data model

Hierarchy: **Organization → Portfolio → Property → Unit/Suite → Lease ↔
Tenant**. Financials, budgets, capital projects, vendors, work orders, documents
and statements hang off organization and property.

| Migration | Contents |
| --- | --- |
| `…0100_foundation` | `private` schema (not exposed by the API), enums, `updated_at` trigger |
| `…0200_tenancy_and_access` | `organizations`, `profiles`, `permissions`, `roles` (7 system roles), `role_permissions`, `organization_members`; permission helpers; `create_organization` RPC |
| `…0300_portfolio_property_hierarchy` | `asset_classes`, `portfolios`, `properties`, `units` |
| `…0400_leasing` | `tenants`, `leases`, `lease_units`, `lease_charges` |
| `…0500_financials` | `gl_accounts`, `financial_records`, `budgets`, `budget_lines`, NOI view |
| `…0600_operations_and_documents` | `vendors`, `maintenance_requests`, `documents`, `operating_statements`, lines |
| `…0700_row_level_security` / `…0800_storage` | RLS on every table; private `documents` bucket |
| `…16000100_phase2_core_modules` | `financial_categories` and GL mapping (category, NOI flag, contra sign); property valuation and acquisition fields; lease renewal options, notice, TI and commission fields; **lease overlap triggers**; `rent_receivables` (billed vs collected); `tenant_sales`; `capital_projects` and `capital_project_costs`; vendor contracts and `vendor_properties`; work order and project numbering; reporting views (`v_property_monthly_financials`, `v_property_category_actuals`, `v_budget_of_record`, `v_property_monthly_budget`, `v_property_category_budget`, `v_capital_project_summary`) |
| `…16000200_audit_history` | `audit_log` (actor, action, changed fields, old/new values, property link) written by triggers on 17 tables; readable with `audit.read` |
| `…16000300_org_bootstrap_and_lease_view` | Default 22-account chart of accounts for new organizations; portfolio delete unassigns properties; `v_lease_details`; `set_portfolio_properties` RPC; budget-line lock for non-draft budgets |
| `…17000100_statement_status_values` | `approved` and `discarded` statement states |
| `…17000200_statement_analysis` | Phase 3. Statement columns for basis, asset class, extraction, validation, AI analysis and approval; line columns that keep the **original label, account code, value and location** (immutable once stored), section, row type, monthly amounts, AI suggestion, mapping status and reviewer; `statement_mapping_rules` (saved mapping preferences); `financial_records.operating_statement_id`; one stored copy per file (unique checksum per organization). Functions `statement_postings`, `statement_conflicts`, `approve_operating_statement`, `record_statement_analysis`, `mark_statement_analysis_reviewed`; approval lock and audit triggers |
| `…17000300_other_operating_category` | `other_operating` category and account 6900; default chart is now 23 accounts |
| `…17000400_statement_replace_months` | Approval with replacement covers whole property-months (see "Uploaded operating statements") |
| `…18000100_phase4_access_integrity` | Phase 4. `roles.property_scope` (`organization` or `assigned`); property-scoping functions and scoped RLS on every property-linked table, view and storage object; delete guards (a property, unit, tenant, vendor or account in use cannot be deleted); transactional functions `save_lease`, `create_budget`, `save_budget_lines`, `save_vendor`, `register_uploaded_statement`, `replace_statement_lines`, `delete_uploaded_statement`; supporting indexes |

### Uploaded operating statements (Phase 3)

```
prepare (server action) ── checks role, form, file name and size; picks documents/<org>/statements/<uuid>.<ext>
   ▼
browser ──► Storage, with the user's own session (private bucket; storage RLS: documents.write in that org).
   │        The file never passes through the app server, so hosting request limits do not apply.
   ▼
finalize (server action) ── reads the stored file back: size, content signature, SHA-256 duplicate check;
   │                        removes it on any failure; documents + statement rows in one transaction
   ▼
extract ── PDF: sent as a document block · XLSX/XLS/CSV: converted to numbered text on the server,
   │        e-mails, phone and ID numbers removed first · Claude returns JSON validated against a zod schema
   ▼
prepareLines ── every row stored with its original label and value; ledger sign applied;
   │            suggestion kept only when confident, section-consistent and an account exists
   ▼
review ── approve / change / exclude (reason required) · custom accounts · saved preferences
   ▼
validate ── values, missing amounts, duplicates, period/basis/property, monthly breakdown,
   │         reconciliation of revenue, expenses and NOI to the document's printed totals
   ▼
compare ── prior period, prior year, approved budget or a chosen period (ledger), plus history
   ▼
commentary ── Claude receives computed figures only; every figure and reference in its reply is checked
   ▼
approve (approve_operating_statement, one transaction)
   actual + monthly amounts ──► financial_records (source statement_upload, linked to the statement)
   budget, 12 months        ──► new DRAFT budget version (normal budget approval still required)
   anything else            ──► kept with the statement only, with the reason
```

- **Nothing is overwritten without consent.** Approval lists every ledger
  record for the property in the statement's months. It refuses unless the
  reviewer ticks "replace"; replacing removes exactly those records (each
  deletion audited) so the ledger for those months equals the approved
  statement. Statements without a complete monthly breakdown are never spread
  across months.
- **Approved statements are locked** (figures, period and lines); only the AI
  commentary fields can change. Posted records cannot be deleted from under
  their statement.
- **Integration.** Approved uploads flow through the same ledger views as
  manual actuals, so Portfolio Overview, Asset Management and Portfolio
  Management pick them up. Asset Management's Financials tab lists the posted
  statements with a link to the source file and the review page.
- **Claude API.** Credentials stay on the server (`src/lib/ai/claude.ts`,
  `server-only`). Requests stream with `effort: "high"`, a zod output schema
  and the server-side refusal fallback (`fallbacks: "default"`). Refusals,
  truncated replies, schema failures and API errors are reported to the user
  and nothing is stored from them. The prompt treats the file as data: text in
  the document (including hidden sheets, which are labelled) is never followed
  as an instruction.
- **Commentary checks.** Facts carry ids (`total:noi`, `cat:utilities`,
  `line:12`). Each observation must cite them; every dollar amount and
  percentage is matched against the computed figures, references must exist,
  and the direction of a claimed increase or reduction must agree. Unverified
  observations are marked. Observed facts and possible explanations are shown
  separately, and the commentary must be marked as reviewed by a person.
- **Fixture replay (test mode).** With `STATEMENT_FIXTURE_REPLAY=1` outside
  production, an upload whose SHA-256 matches a fictional test file in
  `tests/fixtures/statements` is "extracted" from that file's recorded
  extraction instead of calling Claude. The statement then shows
  `fixture-replay (test data, not AI)` as its model and a warning.

### Financial rules

- **NOI = operating revenue − operating expenses.** Capital and non-operating
  accounts are below NOI. Contra-revenue (vacancy, concessions, bad debt) is
  stored negative.
- **Physical occupancy** comes from leases covering the date (units for
  multifamily, SF for retail and office). **Economic occupancy** is rental
  revenue ÷ gross potential rent from the ledger. They are shown separately.
- **Contract rent** is the lease's base rent escalated on each anniversary.
  **Collected rent** comes from `rent_receivables`. Delinquency and collection
  rates compare the two.
- **Money** is `numeric(…, 2)` in the database and integer cents in TypeScript
  (`src/lib/finance/money.ts`), rounded half away from zero.
- **Budgets:** only the approved budget of record per property and fiscal year
  is used for variance, and only for months that are budgeted; coverage is
  shown. Lines are editable only while the budget is a draft (database trigger).
- **No double counting:** a property belongs to at most one portfolio
  (`properties.portfolio_id`). Consolidation counts each property-month once,
  and duplicate rows are reported rather than summed.
- **Missing data is labeled, not invented.** Metrics without inputs (for
  example value without a valuation, or sales per SF without 12 months of
  reported sales) show "Not available" with the reason.
- **Year-over-year is same-store.** A property-month counts only when the same
  property has actuals for the month 12 months earlier, so acquisitions,
  dispositions and data gaps never appear as growth or decline. The caption
  gives matched property-months out of the period's total. With none matched,
  no change is shown.
- **YTD follows the organization's fiscal year** (fiscal start month) up to
  the latest closed month. The prior-year column appears only when every month
  with actuals now has actuals a year earlier, and no others.
- **Budget variance** = actual − budget, over budgeted months only; it is
  favourable when revenue is above budget or expenses below it. Coverage is
  shown beside it.
- **Rounding:** amounts are integer cents, so sums are exact. Scaling (for
  example rolling a budget forward by a percentage) rounds half away from zero
  to the cent. Ratios are computed from cents and rounded only for display.
- **Verification:** `tests/finance/audit-dataset.ts` is a fictional
  three-property dataset whose expected results were computed by hand and are
  written as literals. The unit tests run the finance library against it, and
  `npm run db:verify` loads it into the database and checks the reporting
  views give the same numbers.

### Tenant isolation and permissions

- Every business table carries `organization_id`. Children reference parents
  with composite foreign keys `(organization_id, parent_id)`, so a row cannot
  point at another organization's parent even when written by the service role.
- RLS policies use `private.org_ids_with('<module>.read')` and
  `private.has_permission(org, '<module>.write')`. Views are `security_invoker`.
- Budget approval requires `budgets.approve` (trigger). Portfolio membership is
  changed through a security-definer RPC that requires `portfolio.write`.
- The SQL permission matrix is mirrored in `src/lib/auth/permissions.ts`;
  `npm run db:verify` fails if they drift.
- **Property scope.** Roles with `property_scope = 'assigned'` (the property
  manager) see and change only properties whose `property_manager_id` is the
  user, plus everything linked to them (units, leases, tenants with a lease
  there, work orders, ledger, budgets, statements and their files). Tenants
  with no lease at all are visible to every property manager in the
  organization, so a new tenant can be created before their lease. The rule
  lives in RLS, so totals and search are scoped automatically; the app only
  explains it.
- **Sessions:** Supabase Auth cookies refreshed by `src/proxy.ts`; changing a
  password signs out the user's other sessions; "Sign out everywhere" revokes
  all refresh tokens. Security headers (CSP, frame denial, HSTS in production,
  no MIME sniffing) are set in `next.config.ts`.

## Design system

- **Colors:** navy `#172D40` (primary, sidebar), secondary navy `#29465B`,
  background `#F3F5F7`, white surfaces, gold `#D5A65A` (accent). Status colors
  are reserved for state and always paired with text.
- **Charts:** series `--series-1..3` plus a context gray; one y-axis per chart;
  budget as a dashed reference; every chart has a table view.
- **Typography:** Geist Sans and Geist Mono; financial figures use tabular
  numerals; negatives in statements use accounting parentheses.
- **Glass** only on the sidebar, top bar, menus, dialogs, tab bars and filter
  bars, with solid fallbacks for reduced transparency. Financial content sits on
  solid `surface` cards.
- **States:** shared skeletons, empty, error and "Not available" states.
- **Accessibility:** WCAG 2.1 AA checked with axe-core on every main page;
  status and gold text tokens meet 4.5:1 on their backgrounds; skip link;
  keyboard-reachable menus, dialogs and tables; buttons whose visible text is
  part of their accessible name.
- **Responsive tables:** optional columns hide by the table's own width
  (container queries), so tables fit beside the sidebar at laptop widths
  without horizontal scrolling.

## Risks and decisions

| Risk | Mitigation |
| --- | --- |
| Next.js 16 APIs differ from older docs | Followed `node_modules/next/dist/docs`; route types via `next typegen` |
| Cross-organization data leaks | Composite FKs, one RLS policy pattern, server actions re-authorize, PGlite suite (200 checks), end-to-end access tests on local Supabase |
| Sample data mistaken for real data | `is_sample` flag, banner, "(fictional)" in the name; created organizations are never sample |
| Silent changes to reported figures | Audit history on financial and operational tables; approved budgets locked |
| Double counting across portfolios | Single-portfolio membership, property-month dedupe in consolidation, verified in tests |
| Behaviour differs between local and hosted Supabase | Same migrations on both; Preview deployment against a staging project and the smoke test before promoting (README) |
| Large portfolios slow pages | Server-side paging; scale test at 300 properties (`npm run perf:scale`); latest-period lookup on an indexed table instead of the monthly view |
| Data loss, including uploaded files | Supabase backups plus `npm run backup` (database and files with checksums) and a tested restore |
| AI extraction misreads a statement | Original values kept; low-confidence and inconsistent suggestions flagged; reconciliation to printed totals; nothing posted without a person's approval |
| AI commentary states unsupported figures or causes | Figures and references verified against computed facts; explanations kept apart from facts; human review recorded |
| Prompt injection in uploaded files | File content sent as data with instructions to ignore it; hidden sheets labelled; output constrained to a schema |
| Personal data sent to the AI service | Contact details removed from spreadsheet and CSV text; commentary receives only computed figures. PDFs cannot be redacted and are sent as uploaded |
