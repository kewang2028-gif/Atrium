# Atrium: Commercial Real Estate Operating Platform

> "Atrium" is a placeholder product name, set in `src/lib/config/brand.ts`.

A management platform for multifamily, retail and office portfolios: portfolio
overview, asset management, portfolio management, property management and
operating statement analysis.

**Status:** Phases 1–4 are built. Phase 4 added property-level access for
property managers, transactional database functions, password and session
management, server-side pagination, an independently computed financial audit
dataset, end-to-end and accessibility tests, a scale test, backups with a
tested restore, and the deployment runbook below. The AI statement analysis
(Phase 3) has **not yet run against the live Claude API** (see "Claude API");
that run is planned next. **Nothing has been deployed**: deployment needs the
project owner's approval.
See [TASKS.md](TASKS.md) for status and limitations and
[PROJECT.md](PROJECT.md) for architecture and financial rules.

## Requirements

- Node.js 22.18 or newer (developed on Node 26). Scripts run TypeScript files
  directly with Node's built-in type stripping.
- npm 10+.
- Docker Desktop (with WSL 2 on Windows) for the local Supabase stack.

## Run locally with Supabase (recommended)

1. **Docker on Windows** needs WSL 2. In an administrator PowerShell, run
   `wsl --install --no-distribution`, restart, then start Docker Desktop and
   accept its agreement.
2. Install dependencies and start Supabase. `supabase/config.toml` is included,
   so there is no `init` step:

   ```powershell
   npm install
   npx supabase start
   npx supabase db reset
   ```

   `db reset` applies every migration in `supabase/migrations` and loads both
   seed files (`supabase/seeds`).
3. Run `npx supabase status`. Copy the API URL and the publishable (or anon) key
   into a new `.env.local`, following `.env.example`. Never commit `.env.local`.
4. Start the app and open the URL it prints:

   ```powershell
   npm run dev
   ```

### Fictional demo data

The seed creates **"Harborline Capital Partners (fictional)"**, marked
`is_sample = true` and shown with a banner. Every person, property, tenant and
figure in it is invented: 3 portfolios, 9 properties, 1,564 tenants, 2,225
leases (current and historical), 24 months of actuals to November 2026,
approved FY2025 and FY2026 budgets, draft FY2027 budgets, capital projects,
receivables, vendors and work orders.

It also creates seven demo users, one per role, at
`<first>.<last>@harborline.example`:

| User | Role |
| --- | --- |
| avery.lindqvist | Owner |
| jordan.okafor | Asset manager |
| priya.raman | Portfolio manager |
| mateo.alvarez, hannah.brooks | Property manager |
| samuel.chen | Analyst |
| grace.whitaker | Viewer |

They share one local-only password, defined as `DEMO_PASSWORD` in
`scripts/sample-data/generate.ts`. These accounts exist only in your local
database. Do not load `01_demo_users.sql` into a hosted project.

### Roles and access

Roles are stored in the database (`roles`, `role_permissions`) and enforced by
row-level security; the app hides what a role cannot use, and the database
refuses it regardless. Settings › Members shows the full matrix.

| Role | Sees | Can change |
| --- | --- | --- |
| Owner, Administrator | Everything in the organization | Everything, including members and settings |
| Asset Manager | All properties: financials, budgets, leases, tenants, statements, change history | Properties, actuals, budgets (and approve them), portfolios, statements |
| Portfolio Manager | All properties, as above | Portfolios; approves budgets; runs AI commentary. No property or ledger edits |
| Property Manager | **Only the properties they manage** (`properties.property_manager_id`) and their units, leases, tenants, work orders, ledger and statements | Properties, units, tenants, leases, work orders, vendors, actuals, draft budgets and statements for those properties. Cannot approve budgets |
| Analyst | All properties, read only, including change history | Runs AI commentary only |
| Viewer (read-only) | Properties, portfolios and work orders. **No** financial, lease, tenant or statement data | Nothing |

A property manager's totals on every page (Overview, Portfolio Management,
reports) cover only their properties, and the app says so.

### Passwords and sessions

- Passwords: 12–72 characters with upper- and lower-case letters and a digit,
  checked in the app and by Supabase Auth.
- Settings › Account: change password (asks for the current one and signs out
  every other session) and "Sign out everywhere".
- Sign-in page › "Forgot password": a one-time email link, valid for an hour,
  that returns only to `/auth/callback` on this site. Locally the emails land
  in Mailpit at `http://127.0.0.1:54324`.
- Access tokens last one hour and refresh tokens rotate (`supabase/config.toml`).
  Public sign-up is off: accounts are created by an administrator.

A user who signs up and belongs to no organization is sent to `/welcome` to
create one. New organizations get a default chart of accounts and are never
marked as sample data.

### Claude API (statement extraction and commentary)

Reading an uploaded statement and writing AI commentary call the Claude API
from the server. Without credentials, files can still be uploaded and stored,
and the AI Analysis page says the API is not configured.

On a development machine, sign in with Anthropic's CLI (`ant`): it opens a
browser where you sign in to the Claude Console (a Console account, separate
from claude.ai) and pick a workspace; API usage is billed to that Console
organization. No API key is created or stored in the project:

```powershell
ant auth login   # or set ANTHROPIC_API_KEY in .env.local
```

If you use Claude Code: should it warn that its own `/login` is about to
expire or has ended, run `/login` first. Otherwise Claude Code can switch to
this Console sign-in without asking, which sends the conversation so far to
the Console organization and bills it.

On a server, set `ANTHROPIC_API_KEY` in the host's secret settings. The key is
read only by server code (`src/lib/ai/claude.ts`) and never reaches the
browser.

The app uses `claude-opus-5-5` with the server-side refusal fallback enabled
(`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`): if the model
declines a request, the API retries it on a fallback model it chooses. The
statement records the model named in the API's reply.

**Test mode without the API.** `STATEMENT_FIXTURE_REPLAY=1` in `.env.local`
(ignored in production) makes uploads of the five fictional test statements in
`tests/fixtures/statements` use their recorded extraction instead of Claude.
Such statements are labelled `fixture-replay (test data, not AI)`. Remove the
line to use the live API for them. Regenerate the test files with
`npm run fixtures:statements`.

### Dates and reporting periods

"Today" is the current date in the organization's time zone (America/New_York
for the sample), and timestamps are shown in that zone. A month is reported
once it has ended: actuals entered for the current month are saved
immediately but appear in reports from the 1st of the next month.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Next.js dev server (webpack, WebAssembly compiler; see below) |
| `npm run dev:turbo` | Dev server on Turbopack, for machines where the native compiler loads |
| `npm run build` / `npm start` | Production build (webpack) / serve it |
| `npm run typecheck` | Generates route types (`next typegen`), then `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm test` | Unit tests: finance calculations (including the independent audit dataset), list paging and search, form validation and the statement pipeline (`tests/`) |
| `npm run db:verify` | Applies all migrations and the seed to in-memory Postgres (PGlite) and runs 200 RLS, scoping, trigger, view, transaction, approval, financial-audit and integrity checks |
| `npm run test:e2e` | Playwright end-to-end tests against the local app and local Supabase (see "Testing") |
| `npm run perf:scale` | Times the main queries on a generated 300-property organization inside a transaction that is rolled back |
| `npm run backup` / `npm run backup:verify` | Backs up the database and stored files; proves a backup restores (see "Backups and recovery") |
| `npm run fixtures:statements` | Writes the five fictional test statements (PDF, XLSX, CSV) and their ground truth to `tests/fixtures/statements` |
| `npm run db:seed:generate` | Regenerates `supabase/seeds/*.sql` from the sample-data generator |
| `npm run db:types` | Generates `src/types/database.ts` from the local Supabase stack |
| `npm run check` | typecheck, lint, test, db:verify and build, in that order |

## Testing

All tests use fictional data only.

| Suite | Command | Covers |
| --- | --- | --- |
| Unit | `npm test` | Finance library against a hand-computed dataset (`tests/finance/audit-dataset.ts`: one multifamily, one retail and one office property, with a missing month, contra revenue, capital below NOI, a draft budget that must be ignored, and same-store comparison); paging, search and sort; validation; the statement pipeline on the five fixture files |
| Database | `npm run db:verify` | Every migration and the seed on PGlite; RLS for every role; property-manager scoping; cross-organization isolation; delete guards; transactional functions roll back on error; the audit dataset loaded through the real views gives the hand-computed totals |
| End-to-end | `npm run test:e2e` | Sign-in, sign-out, wrong password, change password, reset by email (Mailpit), security headers, health check; access per role (property manager, viewer, owner); every section loads without errors; global search, skip link, server-side paging, search and sort; statement upload → fixture extraction → validation blocks approval → delete; a 6 MB upload goes straight to storage and downloads intact, a 9 MB one is refused; no horizontal overflow on a phone; axe-core WCAG 2.1 AA scan of every main page |

End-to-end tests need the local stack (`npx supabase start`), the seed, and
`STATEMENT_FIXTURE_REPLAY=1` in `.env.local`. They start the dev server on
port 3100 if it is not running, use the installed Microsoft Edge
(`E2E_CHANNEL=chromium` uses Playwright's Chromium after
`npx playwright install chromium`), and refuse to run against anything but
localhost. The change-password and reset tests restore the demo password
before they finish.

## Production deployment (Vercel + Supabase)

> Do not deploy, or migrate production data, without the project owner's
> approval. Nothing in this repository deploys by itself.

### 1. Supabase project

1. Create a project (region close to the Vercel region). Enable
   **Point-in-Time Recovery** or at least daily backups (Pro plan).
2. Apply the schema from this repository:

   ```powershell
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push
   ```

   `db push` applies `supabase/migrations` only. **Do not** run the seed files:
   `01_demo_users.sql` creates accounts with a known password. To show the
   fictional organization in a staging project, load
   `supabase/seeds/02_sample_data.sql` with `psql` (about 3.6 MB).
3. **Authentication › Providers › Email:** email sign-in on, **public sign-up
   off**, **Confirm email on**, **Secure password change on**, minimum
   password length **12**, required characters **lower, upper and digits**.
4. **Authentication › URL Configuration:** Site URL = the production URL;
   Redirect URLs = `https://<your-domain>/auth/callback` only.
5. **Authentication › Sessions:** JWT expiry 3600 s, refresh-token rotation on.
   Optionally set an inactivity timeout.
6. **Authentication › SMTP:** configure a real email sender (Supabase's
   built-in sender is rate-limited and meant for testing), or reset emails will
   not arrive.
7. **Storage:** `db push` creates the private `documents` bucket and its
   policies. Check it is not public.
8. Create the first user under Authentication › Users, then add them to an
   organization (the `/welcome` page creates one and makes them its owner).

### 2. Vercel project

1. Import the repository. Framework: Next.js. Build command `npm run build`,
   install command `npm ci`, Node.js 22 or newer. (The build uses webpack; on
   Vercel's Linux builders the native compiler loads, so the WebAssembly
   workaround has no effect there.)
2. Environment variables (Production, and Preview pointing at a staging
   Supabase project):

   | Variable | Value | Exposed to browser |
   | --- | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` | yes (safe) |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the project's publishable key | yes (safe: RLS enforces access) |
   | `NEXT_PUBLIC_SITE_URL` | `https://<your-domain>` (used in reset emails) | yes |
   | `ANTHROPIC_API_KEY` | Claude Console key, mark as **Sensitive** | **no** |

   Never set `STATEMENT_FIXTURE_REPLAY` (it is ignored in production builds
   anyway), and never add a Supabase secret or service-role key to Vercel: the
   application does not use one.
3. Deploy a **Preview** first and run the smoke test below against it, then
   promote to Production.
4. Uploads and downloads do not pass through Vercel: the browser uploads
   statements (up to 8 MB) straight to Supabase Storage, and downloads use a
   60-second Supabase link. Vercel's 4.5 MB request and response limits
   therefore do not apply.

### 3. Smoke test after each deployment

1. `GET /api/health` returns 200 with `"supabase":"ok"`.
2. Sign in, open each section, sign out.
3. As a property manager, confirm only their properties are listed.
4. Upload a small fictional statement, check it appears, then delete it.
5. Check the response headers include `Content-Security-Policy`,
   `Strict-Transport-Security` (production builds only) and
   `X-Frame-Options: DENY`.

### Demo on a hosted project

The current test deployment (`https://atrium-two-eta.vercel.app`, Supabase
project `txbdaxwvlcayirptdxsj`) holds **only the fictional Harborline
organization**. It was set up from the command line as follows:

1. **Schema:** `npx supabase db push --remote --yes` (all migrations).
2. **Demo people, locked:** `npx supabase db query --remote --yes -f
   scripts/hosted/demo-users-locked.sql`. This creates the seven fictional
   users that the sample data refers to, each with a random password nobody
   knows and a permanent ban, so **none of them can sign in online**. Never
   load `supabase/seeds/01_demo_users.sql` into a hosted project.
3. **Sample organization:** `supabase/seeds/02_sample_data.sql` is too large
   for one `db query` request (HTTP 413), so it was split at statement
   boundaries into pieces under 500 KB, each loaded in its own transaction
   with `app.skip_audit` on. (`psql` against the project's connection string
   loads it in one go instead.)
4. **Real sign-ins:** create the user in the Supabase dashboard (Authentication
   › Users › Add user, auto-confirm), then add an `organization_members` row
   with the system `owner` role (or a narrower one) for organization
   `5a010000-0000-4000-8000-000000000001`.
5. **Auth settings:** `supabase/config.toml` has a `[remotes.production]` block
   (site URL, redirect URL, email confirmations, storage limit), applied with
   `npx supabase config push --yes`. Sign-up off and the password rules were
   set in the dashboard.
6. **Vercel:** `npx vercel link --project atrium`; `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `NEXT_PUBLIC_SITE_URL` added
   with `vercel env add … --environment production`; deployed with
   `npx vercel deploy --prod` from a clean `git archive` of `HEAD`, so only
   committed files are uploaded. The project is not yet connected to GitHub,
   so pushing does not deploy by itself.

The address is reachable by anyone who has it, but public sign-up is off: only
accounts added in the dashboard can sign in. The Supabase Free plan pauses a
project after a week without activity and keeps no daily backups.

### Monitoring

- **Uptime:** point an uptime monitor at `/api/health` (no sign-in, returns no
  data). 200 = app and Supabase Auth reachable; 503 = Supabase unreachable.
- **Errors:** Vercel › Logs for function errors; Supabase › Logs for
  Postgres, Auth and Storage. (No third-party error tracker is installed; add
  one only after reviewing what it would receive.)
- **Usage:** Supabase › Reports for database size, connections and slow
  queries; Claude Console › Usage for AI spend.
- **Audit:** every financial, lease, budget, statement and approval change is
  in `audit_log` (Settings › Change history).

## Backups and recovery

Supabase's own backups (daily, or Point-in-Time Recovery) are the first line.
They **do not include Storage files**, so the uploaded statements need their
own copy. `npm run backup` takes an independent backup of both:

```powershell
npm run backup -- --out D:\secure\cre-backups
```

It writes a timestamped folder with `db.dump` (pg_dump custom format),
`storage/documents/…` (every file) and `manifest.json` (SHA-256 of each file,
row counts, and a check that every `documents` row has its file with a matching
checksum). It exits with an error if anything is missing. For a hosted project
set `SUPABASE_DB_URL`, `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SECRET_KEY` in
the shell of the machine running it (not in Vercel, not in Git) and have
pg_dump 17 on PATH. Locally, add `--local` (uses the Docker container).
Backups contain financial and tenant data: keep them on encrypted storage with
restricted access. The `backups/` folder is ignored by Git.

**Prove a backup restores** (local Docker only; never touches live data):

```powershell
npm run backup:verify -- backups\<timestamp>
```

It restores `db.dump` into a scratch database, compares row counts with the
manifest, checks auth users and RLS policies came back, re-hashes every file,
and drops the scratch database. Last run (Dec 16 2026, local): every check
passed. pg_restore reports three errors for Supabase platform objects
(`realtime` functions and `vault.secrets`), which belong to the platform, not
the application.

**Recovery**

1. *Bad change to a few records:* find the old values in Settings › Change
   history (`audit_log` keeps old and new values) and correct them through the
   app, so the correction is itself audited.
2. *Database damaged or data lost:* restore with Supabase › Database ›
   Backups (or Point-in-Time Recovery to just before the incident). If that is
   not available, create a new project, `npx supabase db push`, then
   `pg_restore --data-only --disable-triggers` the tables from `db.dump`
   (with the database owner's connection string), and run the smoke test.
3. *Files lost:* re-upload `storage/documents/...` from the backup to the
   same paths (the `documents` rows point at them), then run `npm run backup`
   again to confirm every checksum matches.
4. *Bad deployment:* Vercel › Deployments › promote the previous deployment.
   Migrations are forward-only; a schema change that must be undone needs a new
   migration.

## Project layout

```
src/
  app/(app)/            routes: overview, asset-, portfolio-, property-management, ai-analysis, settings
  app/(app)/**/actions.ts  server actions (authorize → validate → write → revalidate)
  components/           layout, navigation, data (tables, KPI cards, statements), charts, forms, feedback states
  lib/data/             loaders: Supabase queries scoped to the active organization
  lib/finance/          pure, decimal-safe financial calculations
  lib/actions/          action helpers, zod field validators, database error messages
  lib/auth/             session, permissions (mirrors the SQL)
  lib/supabase/         server/browser clients and session proxy
supabase/migrations/    schema, RLS, triggers, views, audit history
supabase/seeds/         generated demo users and fictional sample organization
scripts/                seed generator, PGlite database verifier, backup/, perf/ (scale test)
tests/                  unit tests (node:test), finance audit dataset, statement fixtures
e2e/                    Playwright end-to-end and accessibility tests
```

## Windows notes

Keep the project outside OneDrive (the working copy is `C:\dev\cre-platform`).
Syncing `node_modules` and `.next` is slow and can stall the dev server.

### Compiler: why webpack and WebAssembly

On the development machine, Windows Smart App Control blocks Next.js's native
compiler (`@next/swc-win32-x64-msvc`, *An Application Control policy has
blocked this file*; logged under Event Viewer › *Microsoft › Windows ›
CodeIntegrity › Operational*). Moving the project does not help; the block
follows the file. Whether to allow it is the machine owner's decision, and this
project does not change security settings. Instead:

- `@next/swc-wasm-nodejs` (pinned to the Next.js version) is a dev dependency.
  It is the same compiler built as WebAssembly, so no native file is loaded.
- WebAssembly does not support Turbopack, so `dev` and `build` pass `--webpack`.
  Tailwind runs through PostCSS (`postcss.config.mjs`), which both bundlers read.
- Next.js 16.5 does not find the installed WebAssembly package on Windows by
  itself, and its download fallback cannot start npm. `scripts/next.mjs` runs
  the Next.js CLI with `NEXT_TEST_WASM_DIR` pointing at the installed package.
  This variable is marked unstable in Next.js; recheck it when upgrading.

Webpack compiles each page on first visit more slowly than Turbopack (about
10 seconds here). On a machine where the native compiler loads, everything
still works, and `npm run dev:turbo` uses Turbopack.

## Secrets

No secrets are stored in this repository. `.env.example` contains placeholders
only. Publishable or anon keys are safe in the browser because RLS enforces
access. Never expose a secret or service-role key to client code. The same
applies to `ANTHROPIC_API_KEY`: keep it in `.env.local` or the host's secret
store, never in a `NEXT_PUBLIC_` variable.
