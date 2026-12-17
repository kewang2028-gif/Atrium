# Tasks

## Phase 1: Foundation, architecture and UI design (complete)

- [x] Next.js 16 + TypeScript + Tailwind 4 + shadcn/ui scaffold, design tokens, glass and solid surfaces
- [x] App shell, reusable components, global search
- [x] Supabase schema, composite-FK tenant isolation, RLS, storage policies
- [x] PGlite verification suite, README, PROJECT, TASKS

## Phase 2: Core CRE management modules (complete; approved)

- [x] Authentication: email/password sign-in, protected routes, organization switcher, create-organization flow
- [x] Schema extensions: financial categories and GL mapping, lease renewal/TI/LC fields, lease overlap triggers, rent receivables, tenant sales, capital projects and costs, vendor contracts and property links, reporting views
- [x] Audit history (`audit_log`) on 17 tables, shown per property and in Settings
- [x] Default chart of accounts for new organizations; budget-line lock; portfolio assignment RPC
- [x] Data layer on Supabase for every page (no static or hard-coded financial data)
- [x] Decimal-safe finance library: NOI, statements, variances, occupancy (physical and economic), contract vs collected rent, WALT, rollover, concentration, sales/SF, TI/LC, exposure, consolidation without double counting
- [x] **Portfolio Overview**: KPIs, asset-class performance, actual vs budget, NOI trend, rankings, expirations, maintenance, filters and drilldowns
- [x] **Asset Management**: directory; property profile with financials, budget management (create, grid edit, submit/approve), capex, asset-class metrics and history; property create and edit
- [x] **Portfolio Management**: portfolio CRUD, property assignment, consolidated financials, comparisons, charts, budget variances
- [x] **Property Management**: tenants, units and suites (rent roll, availability), leases (alerts, renewal options, deposits), maintenance work orders, vendors; tenant detail page; create, edit and delete with confirmation
- [x] AI Analysis and Settings moved onto live data (AI features remain labeled as not built)
- [x] Tests: 33 unit tests (finance and validation), 91 database checks (migrations, seed, RLS, triggers, views, permissions, audit, work order numbering)
- [x] **Live review, owner role** (local Supabase, Dec 15–16 2026): all 12 migrations and both seeds apply on real Postgres; Overview, Asset Management (all tabs, manual actuals, budget edit → submit → approve), Portfolio Management (create, assign, move, delete; totals unchanged at every step), Property Management (properties, tenants, tenant detail, units, leases incl. overlap rejection, work orders start/complete/delete, vendors) checked against the database
- [x] **Live review, other pages and roles** (Dec 16 2026, on webpack with the WebAssembly compiler): AI Analysis (statement list, generated statement vs budget, rule-based flags), Settings (organization, members, permission matrix, change history); viewer (`grace.whitaker`): only permitted tabs, no write controls, lease and financial figures shown as unavailable rather than zero; property manager (`mateo.alvarez`): all Property Management tabs, work order create/delete audited under their name, no portfolio create or budget approval
- [x] **`npm run check` passes** (Dec 16 2026): typecheck, lint (no warnings), 33 unit tests, 91 database checks and the production build (webpack, 13 routes)

### Fixed during the live review

- The current calendar month counted as "latest closed": a partial entry moved every trailing-12 report onto an almost empty month. The current month is now always open.
- "Today" and displayed dates used UTC; they now follow the organization's time zone (an entry on the evening of Dec 15 showed as Dec 16).
- Work order and vendor categories: the forms offered codes ("hvac") while records hold labels ("HVAC", "Life safety"), so saving an edit silently changed the category. Forms now use the labels and always offer the record's current value.
- Forms cleared every field when the server rejected a submission; they now keep what was typed.
- Work order numbers came from one global counter (`WO-5000`); they now continue each property's sequence (`WO-ALR-1042`). Migration `20261216000400`.
- Unit availability showed the lease's last day instead of the day after.
- Draft and pending leases were hidden from the default lease view ("Current & pending" now).
- Month-to-month tenants showed a past end date; duplicate tenant names were indistinguishable in the lease form.
- Change history shows local times, member names and formatted amounts instead of raw values and IDs.
- Smaller: capital projects past target are flagged; accessible names for checkboxes; "72 emergency" read as one number; pluralization in the delete-portfolio message; "Month-to-month" and "HVAC" labels; deprecated `auth.email.enable_signup` in `config.toml`.
- Sample data: work order vendors now match the trade and serve the property; office suite numbers are 210, 220 … instead of 200, 250, 2100.
- Roles without lease access saw physical occupancy as 0.0%, every unit as "Vacant" and "0 available", because occupancy was computed from an empty lease list. These now show as not available (Overview, Asset Management directory and property header, Portfolio Management, Property Management).
- Roles without statement access were told "No operating statements"; the page now says they are hidden for the role. Portfolio Management gave "No gross potential rent recorded" as the reason economic occupancy was missing for roles without financial access.
- The permission matrix in Settings had no text for screen readers ("Granted" / "Not granted"); statement types read "MONTHLY statement".

## Phase 3: AI operating statement analysis (complete except the live AI run, deferred)

> **Decision (Dec 16 2026):** the project owner chose to move on to Phase 4 without the live Claude API run, because the Console organization has no API credits. Extraction and commentary are therefore **untested against the real API**. Everything before and after the API call is tested. Planned for after Phase 4 (estimated $5–10 of API credits, including re-runs).

- [x] Upload of PDF, XLSX, XLS and CSV statements (monthly, quarterly, annual; actual or budget) to the private Storage bucket; signature check by extension; 8 MB limit; duplicate files rejected by SHA-256; upload audited
- [x] Claude extraction on the server (`claude-opus-5-5`, streaming, zod output schema, refusal fallback): PDF as a document block, spreadsheets and CSV as numbered text with contact details removed; refusals, truncation, schema failures and API errors reported, nothing stored from them
- [x] Every extracted row stored with its original label, account code, value and location (immutable); totals and headings kept for reconciliation; ledger sign conventions applied with a note on each changed line
- [x] Mapping review: confident suggestions pre-filled, uncertain, wrong-section, below-NOI and unmappable lines flagged; approve in bulk or one by one; change account, row type or amount; exclude with a required reason; create custom accounts per asset class; save mapping preferences (organization or asset class)
- [x] Validation: missing values, duplicates, period, basis, property and asset class checks, monthly breakdown, negative values, reconciliation of revenue, expenses and NOI to the document's totals, the document's own NOI arithmetic
- [x] Comparison with prior period, prior year, approved budget or a chosen period; category and line variances with sign conventions; significant changes (10% and $5,000); margins; actual vs comparison and NOI history charts with table views; missing months shown as missing
- [x] AI commentary from computed figures only: executive summary and observations with cited line items and periods, facts separate from possible explanations, data limitations; every figure, reference and direction verified; human review recorded
- [x] Approval in one transaction: actuals posted to the ledger linked to the statement and file, full-year budgets to a new draft budget, everything else kept with the statement; existing ledger records only replaced with explicit consent; approved statements locked; approval audited
- [x] Asset Management shows statements posted from uploads with the source file and review links; Portfolio Overview and Portfolio Management read the same ledger
- [x] Five fictional test statements (`npm run fixtures:statements`): multifamily PDF, retail quarterly XLSX with a hidden injection sheet, office CSV with negative expenses, office annual budget CSV, multifamily CSV with deliberate errors; fixture replay for testing without the API
- [x] Tests: 56 unit tests (23 new for the statement pipeline), 138 database checks (47 new for uploads, approval, locks, permissions and audit)
- [x] Browser run-through with fixture replay (Dec 16 2026): Northfield CSV (custom account, saved preference, warning acknowledgement, posted NOI equals the document), Linden PDF (wrong AI mapping caught by reconciliation, corrected; ledger conflict refused, then replaced with consent; NOI equals the document), duplicate upload rejected, Asset Management link-back; Westgate quarterly XLSX (19 suggestions approved in bulk, below-NOI leasing commissions confirmed, 50 existing account-months listed including 12 on accounts the statement does not use, replaced with consent; July, August and September revenue, expenses and NOI equal the document to the cent)
- [x] **`npm run check` passes** (Dec 16 2026): typecheck, lint, 56 unit tests, 138 database checks and the production build
- [ ] **Live Claude API run** on the five fictional statements: needs credentials (see README, "Claude API"). Compare the live extraction with the fixtures' ground truth and review the commentary before Phase 4

### Fixed during Phase 3 testing

- Approval with replacement removed only the accounts on the statement, so other ledger records for the same months stayed and the quarter's NOI no longer matched the document (found by the database checks). Replacement now covers the whole property-month. Migration `20261217000400`.
- Every line showed "1 issue"; generic issues are no longer counted per line.
- The account picker offered accounts from other asset classes; the server now refuses them too.
- The approval panel said there were no ledger conflicts before lines were reviewed; it now says conflicts are checked once every line is reviewed.
- The comparison step showed "No comparison data" (and later "Done") before extraction; budget values in the line dialog were unlabelled posting-sign values.

## Phase 4: Integration, security, testing and deployment readiness (complete; test deployment online)

- [x] **Access:** property managers limited to the properties they manage (`roles.property_scope`), in RLS for every property-linked table, view and stored file; the app explains the narrower view. Delete guards for records in use
- [x] **Integrity:** multi-step writes moved into transactional database functions (lease + units, budget + lines, vendor + properties, statement register / re-extract / delete); missing foreign-key indexes added. Migration `20261218000100`
- [x] **Authentication:** password policy (12–72, upper, lower, digit) in app and Supabase; change password (signs out other sessions); reset by email with one-time link; sign out everywhere; public sign-up off; refresh-token rotation
- [x] **Security:** CSP, frame denial, HSTS (production), no MIME sniffing, referrer and permissions policies; no `X-Powered-By`; public `/api/health` returns no data; upload and server-action body limits
- [x] **Financial accuracy audit:** fictional three-property dataset with hand-computed results (`tests/finance/audit-dataset.ts`), checked in the finance library and through the database views. Fixed: year-over-year now same-store; YTD follows the fiscal year; prior-year column only when like-for-like; scaling rounds half away from zero
- [x] **Performance:** tenants, units, leases and work orders searched, sorted and paged on the server (tenants page 829 KB → 364 KB of HTML, leases 722 → 259, units 634 → 247); latest-period lookup on an indexed table (326 ms → 14 ms at 300 properties). Scale test (`npm run perf:scale`): 300 properties, 194,400 ledger rows, 36,000 leases; 24-month actuals 0.3–0.5 s with no measurable RLS overhead; property-manager queries 39–53 ms
- [x] **UX and accessibility:** axe-core WCAG 2.1 AA scan clean on every main page (fixed: warning and gold text contrast, accessible names of the search, scope and account buttons); table columns hide by the table's width, so tables fit beside the sidebar at 1024 px; a search box that reverted to page 1 after paging (found by the tests) fixed
- [x] **Tests (Dec 16 2026, all executed and passing):** `npm run check` (typecheck, lint, 67 unit tests, 200 database checks, production build); 41 end-to-end tests (auth, access per role, navigation, paging, statement workflow, phone layout, accessibility) in Microsoft Edge. Fixed in the tests themselves: the change-password test could end before its restore finished (it matched the earlier success message), leaving a demo account with a temporary password; it now reloads and proves the restore by signing in
- [x] **Operations:** deployment runbook for Vercel and Supabase, monitoring, `npm run backup` (database + files + checksums) and `npm run backup:verify` (restore into a scratch database; passed locally), recovery procedures (README)
- [x] **Git:** repository initialized, first commit `66527e5` (local placeholder author)
- [x] **Uploads without the hosting size limit** (Dec 17 2026): the browser uploads statements straight to Supabase Storage and the server checks the stored file; downloads redirect to a 60-second Storage link. Server actions back to the 1 MB default. Tested: a 6 MB file uploads with no request to the app server above 64 KB and downloads byte-for-byte; a 9 MB file is refused before anything is uploaded
- [x] **Test deployment** (Dec 17 2026, owner-approved): `https://atrium-two-eta.vercel.app` on Vercel, hosted Supabase project `txbdaxwvlcayirptdxsj` with the 17 migrations, the fictional Harborline organization (counts match the seed) and its seven demo people locked (README, "Demo on a hosted project"). Checked online: `/api/health` 200 with Supabase ok; signed-out visit redirects to `/login`; CSP, HSTS and `X-Frame-Options: DENY` present; sign-in page renders with no browser errors; the owner signed in and uploaded a statement, then deleted it (audit log shows the document and statement inserted and deleted; no stored file left). **Not checked online:** property-manager scoping (the sample property manager is locked online; tested locally) and AI extraction (no Claude API key configured)
- [ ] **Production deployment:** paid plans if used commercially (Vercel Hobby is non-commercial; Supabase Free pauses after a week idle and has no daily backups), real email sender (SMTP), Vercel connected to GitHub for automatic deploys, real accounts and data
- [ ] **Live Claude API run** (from Phase 3)

## Later

1. Member invitations, role assignment and custom roles.
2. Rent charges and receivables posting from leases (currently seeded or manual).
3. Reporting and exports (investor reports, CSV/XLSX).
4. Persisted notifications.

## Known issues and limitations

- **Smart App Control blocks Next.js's native compiler on this machine** (since Dec 16 2026). Dev and build therefore run on webpack with the WebAssembly compiler through `scripts/next.mjs` (README, "Compiler: why webpack and WebAssembly"). Pages compile more slowly on first visit than with Turbopack, and the workaround relies on `NEXT_TEST_WASM_DIR`, which Next.js marks unstable: recheck on upgrade.
- **An upload abandoned mid-way** (browser closed after the file reached storage but before it was checked) leaves the file in storage with no document row. Only its uploader can see it; there is no automatic clean-up yet.
- **"Page not found" is served with HTTP 200** for records that do not exist or are outside the user's access, because the page has already started streaming (Next.js with `cacheComponents`). The content is the not-found page and no data is shown.
- **Server-side lists still read all of the user's rows** for that list from the database on each request and page in the server; fine at the tested scale (36,000 leases), but database-side paging would be needed for much larger organizations.
- **Monthly reporting view** takes 0.3–0.5 s at 300 properties × 24 months (aggregation over 194,400 ledger rows); a materialized summary would be needed well beyond that.
- **The lease form lists every tenant of the matching type** (about 1,500 in the sample) in a searchable picker.
- **Tenants with no lease** are visible to all property managers in the organization (so a tenant can be created before the lease).
- **Work order assignees** list every member, including read-only viewers.
- **Signed-in sessions survive a local `supabase db reset`** until the access token expires (up to an hour), because the demo users are recreated with the same IDs.
- **Rent receivables are not generated from leases.** Collections metrics use seeded receivables; there is no billing or cash-receipt workflow yet.
- **Actuals entry is manual** (one month, one entry per account) or by approved statement upload. There is no direct GL import.
- **Live AI extraction and commentary have not been run yet** (no Claude API credentials on this machine). Everything up to and after the API call is tested; the calls themselves are not.
- **PDF content cannot be redacted** before it is sent to the Claude API; spreadsheet and CSV text can. Scanned (image-only) PDFs depend on the model reading the page images.
- **Upload size** is limited to 8 MB, and spreadsheets to about 350,000 characters of text; longer files are flagged as truncated and cannot be approved.
- **Quarterly and annual actuals post to the ledger only with a complete monthly breakdown**; otherwise they are kept with the statement for comparison.
- **Accessibility** is checked automatically (axe-core) and by keyboard on the main flows; no screen-reader session with real assistive technology has been done.
- **Not tested:** Safari and Firefox (tests run in Edge/Chromium). The end-to-end tests run against local Supabase only; the hosted test deployment has had the smoke checks listed under Phase 4.
- **Password-reset emails online** use Supabase's built-in sender, which is rate-limited (a few emails an hour) and meant for testing.
- **The sample property manager role** (`mateo.alvarez`) has no `statements.analyze`, so it can review and approve uploads but not run AI commentary; asset managers, portfolio managers, analysts and owners can.
- **Discarded uploads keep their stored file** until deleted, and an uploaded budget creates a draft version each time it is approved (approval of that draft is a separate step in Budgets).
- **Sales per SF** requires 12 consecutive months of reported sales and is otherwise shown as not available.
- **Property value** is the current valuation entered on the property; there is no valuation history. Properties without one are excluded from value totals and the count is shown.
- **Members and roles are read-only** in Settings (no invitations or role edits). Last-owner protection and owner-role escalation rules are still to be added.
- **Bulk operations** (CSV import of units, tenants or leases) are not built.
- `src/lib/analytics` is an empty folder that cannot be deleted: its permissions came from the OneDrive copy. It is unused.
- Product name "Atrium" is a placeholder (`src/lib/config/brand.ts`).
- The working copy is `C:\dev\cre-platform`. The older copy in OneDrive (`OneDrive\Claude Code\cre-platform`) is out of date.
