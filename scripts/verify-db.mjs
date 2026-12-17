#!/usr/bin/env node
/**
 * Database verification harness (no Supabase project required).
 *
 * Boots an in-process PostgreSQL (PGlite), installs minimal stand-ins for the
 * Supabase-managed `auth` and `storage` schemas and roles, applies every file
 * in supabase/migrations in order, loads supabase/seed.sql, and then runs
 * Row Level Security assertions as different users.
 *
 * The stubs mimic only what the migrations touch. Passing here means the SQL
 * is valid and the policies behave as intended under Postgres semantics; it is
 * not a substitute for testing against a real Supabase project.
 *
 * Usage: npm run db:verify
 */
import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEMO_USERS, getSampleDataset } from "./sample-data/generate.ts";
import * as AUDIT from "../tests/finance/audit-dataset.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const migrationsDir = path.join(root, "supabase", "migrations");
const seedFile = path.join(root, "supabase", "seeds", "02_sample_data.sql");

/** Exact cents from a numeric value returned by Postgres (string or number). */
function cents(v) {
  if (v === null || v === undefined) return 0;
  const s = String(v);
  const neg = s.startsWith("-");
  const [w, f = ""] = s.replace("-", "").split(".");
  const c = Number(w) * 100 + Number((f + "00").slice(0, 2));
  return neg ? -c : c;
}

const SUPABASE_STUBS = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;

  create schema auth;
  create table auth.users (
    id uuid primary key,
    email text,
    raw_user_meta_data jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
  );
  create function auth.uid() returns uuid language sql stable as $$
    select coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
    )::uuid
  $$;

  create schema storage;
  create table storage.buckets (
    id text primary key, name text not null, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text not null, owner uuid, owner_id text, created_at timestamptz default now()
  );
  alter table storage.objects enable row level security;

  grant usage on schema public, auth, storage to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated;
  grant select, insert, update, delete on storage.objects to authenticated;
`;

let failures = 0;
let passes = 0;
function check(label, condition, detail = "") {
  if (condition) {
    passes += 1;
    console.log(`  PASS  ${label}`);
  } else {
    failures += 1;
    console.log(`  FAIL  ${label}${detail ? `  (${detail})` : ""}`);
  }
}

async function asUser(db, userId, fn) {
  await db.exec(`set role authenticated`);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [
    JSON.stringify({ sub: userId, role: "authenticated" }),
  ]);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`);
  }
}

async function asAnon(db, fn) {
  await db.exec(`set role anon`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role`);
  }
}

async function expectError(fn) {
  try {
    await fn();
    return null;
  } catch (error) {
    return error;
  }
}

async function count(db, sql, params = []) {
  const res = await db.query(sql, params);
  return Number(res.rows[0].n);
}

async function main() {
  const db = new PGlite();
  await db.exec(SUPABASE_STUBS);

  // ---- 1. Migrations ------------------------------------------------------
  console.log("\nApplying migrations");
  const files = (await readdir(migrationsDir)).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    const sql = await readFile(path.join(migrationsDir, file), "utf8");
    try {
      await db.exec(sql);
      check(file, true);
    } catch (error) {
      check(file, false, error.message);
      throw new Error(`Migration ${file} failed; aborting.`);
    }
  }

  const rlsOff = await db.query(
    `select tablename from pg_tables where schemaname = 'public' and not rowsecurity`,
  );
  check(
    "RLS enabled on every public table",
    rlsOff.rows.length === 0,
    rlsOff.rows.map((r) => r.tablename).join(", "),
  );

  // Permission matrix must match the TypeScript copy used by the UI.
  const tsMatrixPath = path.join(root, "src", "lib", "auth", "permissions.ts");
  if (existsSync(tsMatrixPath)) {
    const { ROLE_PERMISSIONS, PERMISSIONS } = await import(
      new URL(`file:///${tsMatrixPath.replace(/\\/g, "/")}`).href
    );
    const dbPerms = await db.query(`select code from public.permissions order by code`);
    const tsPerms = PERMISSIONS.map((p) => p.code).sort();
    check(
      "Permission catalogue matches src/lib/auth/permissions.ts",
      JSON.stringify(dbPerms.rows.map((r) => r.code)) === JSON.stringify(tsPerms),
    );
    const dbMatrix = await db.query(
      `select r.key, array_agg(rp.permission_code order by rp.permission_code) as perms
       from public.roles r join public.role_permissions rp on rp.role_id = r.id
       where r.is_system group by r.key`,
    );
    let matrixOk = true;
    const mismatches = [];
    for (const row of dbMatrix.rows) {
      const ts = [...(ROLE_PERMISSIONS[row.key] ?? [])].sort();
      if (JSON.stringify(ts) !== JSON.stringify(row.perms)) {
        matrixOk = false;
        mismatches.push(row.key);
      }
    }
    check("Role/permission matrix matches TypeScript copy", matrixOk, mismatches.join(", "));
  }

  // ---- 2. Seed ------------------------------------------------------------
  if (!existsSync(seedFile)) {
    console.log("\nNo supabase/seeds/02_sample_data.sql found; run npm run db:seed:generate.");
    return finish();
  }
  console.log("\nLoading supabase/seeds/02_sample_data.sql");
  // Stand-ins for the demo sign-ins created by 01_demo_users.sql on real Supabase.
  for (const u of DEMO_USERS) {
    await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [
      u.id, u.email, JSON.stringify({ full_name: u.fullName }),
    ]);
  }
  try {
    await db.exec(await readFile(seedFile, "utf8"));
    check("sample seed loads (overlap, FK and category triggers all pass)", true);
  } catch (error) {
    check("sample seed loads", false, error.message);
    return finish();
  }

  const orgA = (await db.query(`select id from public.organizations order by created_at limit 1`)).rows[0].id;
  const totals = {
    properties: await count(db, `select count(*) n from public.properties where organization_id = $1`, [orgA]),
    financial: await count(db, `select count(*) n from public.financial_records where organization_id = $1`, [orgA]),
    tenants: await count(db, `select count(*) n from public.tenants where organization_id = $1`, [orgA]),
    leases: await count(db, `select count(*) n from public.leases where organization_id = $1`, [orgA]),
  };
  console.log(
    `  info  seeded org: ${totals.properties} properties, ${totals.tenants} tenants, ${totals.leases} leases, ${totals.financial} financial records`,
  );
  check("seed has properties", totals.properties > 0);

  // ---- 3. Users and memberships -------------------------------------------
  console.log("\nRow Level Security");
  const users = {
    ownerA: "aaaaaaaa-0000-4000-8000-000000000001",
    viewerA: "aaaaaaaa-0000-4000-8000-000000000002",
    pmA: "aaaaaaaa-0000-4000-8000-000000000003",
    ownerB: "bbbbbbbb-0000-4000-8000-000000000001",
    outsider: "cccccccc-0000-4000-8000-000000000001",
  };
  for (const [name, id] of Object.entries(users)) {
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `${name}@example.test`]);
  }
  check(
    "profiles created by auth trigger",
    (await count(db, `select count(*) n from public.profiles where email like '%@example.test'`)) === 5,
  );
  const roleId = async (key) =>
    (await db.query(`select id from public.roles where is_system and key = $1`, [key])).rows[0].id;
  await db.query(
    `insert into public.organization_members (organization_id, user_id, role_id) values
     ($1, $2, $3), ($1, $4, $5), ($1, $6, $7)`,
    [orgA, users.ownerA, await roleId("owner"), users.viewerA, await roleId("viewer"), users.pmA, await roleId("property_manager")],
  );
  // Property Manager is a property-scoped role: pmA manages every org A
  // property except Magnolia Square, which belongs to a second manager.
  users.pmOther = "aaaaaaaa-0000-4000-8000-000000000004";
  await db.query(`insert into auth.users (id, email) values ($1, 'pmOther@example.test')`, [users.pmOther]);
  await db.query(`insert into public.organization_members (organization_id, user_id, role_id) values ($1, $2, $3)`,
    [orgA, users.pmOther, await roleId("property_manager")]);
  await db.query(`update public.properties set property_manager_id = $2 where organization_id = $1`, [orgA, users.pmA]);
  const otherProperty = (await db.query(`select id from public.properties where organization_id = $1 and code = 'MSQ-ATL'`, [orgA])).rows[0].id;
  await db.query(`update public.properties set property_manager_id = $2 where id = $1`, [otherProperty, users.pmOther]);
  const pmLeases = await count(db, `select count(*) n from public.leases where organization_id = $1 and property_id <> $2`, [orgA, otherProperty]);

  // Org B is created through the bootstrap RPC as ownerB.
  const orgB = await asUser(db, users.ownerB, async () => {
    const res = await db.query(`select public.create_organization('Org B Test', 'org-b-test') as id`);
    return res.rows[0].id;
  });
  check("create_organization RPC creates org and owner membership", Boolean(orgB));

  await asUser(db, users.ownerB, async () => {
    const pf = await db.query(
      `insert into public.portfolios (organization_id, name, code, strategy)
       values ($1, 'B Fund', 'BF-1', 'core') returning id`,
      [orgB],
    );
    await db.query(
      `insert into public.properties (organization_id, portfolio_id, asset_class, name, code,
         address_line1, city, state_region, postal_code)
       values ($1, $2, 'office', 'B Tower', 'BT-1', '1 Test St', 'Testville', 'TX', '00000')`,
      [orgB, pf.rows[0].id],
    );
  });
  check("owner can insert portfolio and property in own org", true);

  // ---- 4. Isolation assertions --------------------------------------------
  await asUser(db, users.ownerA, async () => {
    const n = await count(db, `select count(*) n from public.properties`);
    check("owner A sees exactly org A properties", n === totals.properties, `saw ${n}`);
    const nB = await count(db, `select count(*) n from public.properties where organization_id = $1`, [orgB]);
    check("owner A cannot see org B properties", nB === 0);
    const fin = await count(db, `select count(*) n from public.financial_records`);
    check("owner A sees org A financial records", fin === totals.financial, `saw ${fin}`);
    const noi = await count(db, `select count(*) n from public.v_property_monthly_financials`);
    check("security_invoker financials view returns rows for owner A", noi > 0);
    const err = await expectError(() =>
      db.query(
        `insert into public.portfolios (organization_id, name, code, strategy) values ($1, 'Intrusion', 'XX-1', 'core')`,
        [orgB],
      ),
    );
    check("owner A cannot insert into org B", err !== null && /row-level security/i.test(err.message), err?.message);
    const orgs = await count(db, `select count(*) n from public.organizations`);
    check("owner A sees only own organization", orgs === 1, `saw ${orgs}`);
  });

  await asUser(db, users.ownerB, async () => {
    const n = await count(db, `select count(*) n from public.properties`);
    check("owner B sees only org B property", n === 1, `saw ${n}`);
    const t = await count(db, `select count(*) n from public.tenants`);
    check("owner B sees no org A tenants", t === 0, `saw ${t}`);
  });

  await asUser(db, users.viewerA, async () => {
    const n = await count(db, `select count(*) n from public.properties`);
    check("viewer sees properties", n === totals.properties, `saw ${n}`);
    const fin = await count(db, `select count(*) n from public.financial_records`);
    check("viewer cannot read financial records", fin === 0, `saw ${fin}`);
    const ten = await count(db, `select count(*) n from public.tenants`);
    check("viewer cannot read tenant records", ten === 0, `saw ${ten}`);
    const res = await db.query(
      `update public.properties set name = name || ' (edited)' where organization_id = $1`,
      [orgA],
    );
    check("viewer update affects zero rows", (res.affectedRows ?? 0) === 0, `affected ${res.affectedRows}`);
  });

  await asUser(db, users.pmA, async () => {
    const budget = (await db.query(`select id from public.budgets where status = 'draft' limit 1`)).rows[0];
    if (budget) {
      const err = await expectError(() =>
        db.query(`update public.budgets set status = 'approved', approved_at = now() where id = $1`, [budget.id]),
      );
      check("property manager cannot approve a budget", err !== null && /budgets\.approve/.test(err.message), err?.message);
    } else {
      check("draft budget present in seed for approval test", false);
    }
    const lr = await count(db, `select count(*) n from public.leases`);
    check("property manager reads the leases of their assigned properties only", lr === pmLeases && lr < totals.leases, `saw ${lr}, expected ${pmLeases}`);
  });

  await asUser(db, users.outsider, async () => {
    const n = await count(db, `select count(*) n from public.properties`);
    check("user with no membership sees nothing", n === 0, `saw ${n}`);
  });

  await asAnon(db, async () => {
    const err = await expectError(() => db.query(`select count(*) from public.properties`));
    check("anon has no table privileges", err !== null && /permission denied/i.test(err.message), err?.message);
  });

  // ---- 5. Structural integrity (as table owner, bypassing RLS) ------------
  const propB = (await db.query(`select id from public.properties where organization_id = $1`, [orgB])).rows[0].id;
  const fkErr = await expectError(() =>
    db.query(
      `insert into public.units (organization_id, property_id, unit_number, space_type, rentable_sf)
       values ($1, $2, 'X-1', 'commercial_suite', 1000)`,
      [orgA, propB],
    ),
  );
  check("composite FK blocks cross-org child rows", fkErr !== null && /foreign key/i.test(fkErr.message), fkErr?.message);

  // ---- 6. Storage policies -------------------------------------------------
  await asUser(db, users.ownerA, async () => {
    await db.query(`insert into storage.objects (bucket_id, name) values ('documents', $1)`, [`${orgA}/statements/test.pdf`]);
    check("owner A can upload under own org prefix", true);
    const err = await expectError(() =>
      db.query(`insert into storage.objects (bucket_id, name) values ('documents', $1)`, [`${orgB}/x.pdf`]),
    );
    check("owner A cannot upload under org B prefix", err !== null, err?.message);
    const err2 = await expectError(() =>
      db.query(`insert into storage.objects (bucket_id, name) values ('documents', 'not-a-uuid/x.pdf')`),
    );
    check("malformed storage path rejected", err2 !== null, err2?.message);
  });
  await asUser(db, users.ownerB, async () => {
    const n = await count(db, `select count(*) n from storage.objects`);
    check("owner B cannot list org A objects", n === 0, `saw ${n}`);
  });

  await phase2Checks(db, { orgA, orgB, users });
  await phase3Checks(db, { orgA, users });
  await phase4Checks(db, { orgA, orgB, users, otherProperty });
  await financialAuditChecks(db);
  return finish();
}

// ---------------------------------------------------------------------------
// Financial accuracy audit: SQL views against hand-computed literals
// (tests/finance/audit-dataset.ts; the TypeScript side is tests/finance/audit.test.ts)
// ---------------------------------------------------------------------------
async function financialAuditChecks(db) {
  console.log("\nFinancial accuracy audit (independent fictional dataset)");
  const ownerC = "dddddddd-0000-4000-8000-000000000001";
  await db.query(`insert into auth.users (id, email) values ($1, 'auditor@example.test')`, [ownerC]);
  const org = await asUser(db, ownerC, async () =>
    (await db.query(`select public.create_organization($1, $2) as id`, [AUDIT.AUDIT_ORG.name, AUDIT.AUDIT_ORG.slug])).rows[0].id);

  await asUser(db, ownerC, async () => {
    const accounts = new Map((await db.query(`select account_number, id from public.gl_accounts where organization_id = $1`, [org])).rows
      .map((r) => [r.account_number, r.id]));
    const props = new Map();
    for (const p of AUDIT.PROPERTIES) {
      const id = (await db.query(
        `insert into public.properties (organization_id, asset_class, name, code, address_line1, city, state_region, postal_code)
         values ($1, $2, $3, $4, '1 Audit Way', 'Testville', 'TX', '00000') returning id`,
        [org, p.assetClass, p.name, p.code])).rows[0].id;
      props.set(p.key, id);
    }
    for (const t of AUDIT.POSTINGS) {
      await db.query(
        `insert into public.financial_records (organization_id, property_id, gl_account_id, period, amount, source, created_by)
         values ($1, $2, $3, $4, $5, 'manual', $6)`,
        [org, props.get(t.property), accounts.get(t.account), t.period, t.amount, ownerC]);
    }
    for (const b of AUDIT.BUDGETS) {
      const lines = b.lines.map((l) => ({ gl_account_id: accounts.get(l.account), period: l.period, amount: l.amount }));
      const id = (await db.query(`select public.create_budget($1::jsonb, $2::jsonb) as id`, [
        JSON.stringify({ organization_id: org, property_id: props.get(b.property), fiscal_year: 2026, version_name: b.version }),
        JSON.stringify(lines),
      ])).rows[0].id;
      if (b.approve) await db.query(`update public.budgets set status = 'approved', approved_at = now() where id = $1`, [id]);
    }

    const keyOf = (propertyId, period) => {
      const k = [...props.entries()].find(([, v]) => v === propertyId)?.[0];
      return `${k}|${String(period instanceof Date ? period.toISOString().slice(0, 10) : period).slice(0, 10)}`;
    };
    const view = (await db.query(
      `select property_id, period::text as period, gross_potential_rent, vacancy_loss, rent_adjustments, other_income,
              total_revenue, operating_expenses, noi, capital
       from public.v_property_monthly_financials where organization_id = $1`, [org])).rows;
    check("monthly view has exactly the expected property-months (missing month absent, not zero)",
      view.length === Object.keys(AUDIT.EXPECTED_MONTHLY).length
        && AUDIT.MISSING_MONTHS.every((m) => !view.some((r) => keyOf(r.property_id, r.period) === m)),
      `rows ${view.length}`);
    const mismatches = [];
    for (const r of view) {
      const key = keyOf(r.property_id, r.period);
      const e = AUDIT.EXPECTED_MONTHLY[key];
      if (!e) { mismatches.push(`${key}: unexpected row`); continue; }
      const pairs = [
        ["gpr", r.gross_potential_rent, e.gpr], ["vacancy", r.vacancy_loss, e.vacancy], ["adjustments", r.rent_adjustments, e.adjustments],
        ["other", r.other_income, e.other], ["revenue", r.total_revenue, e.revenue], ["opex", r.operating_expenses, e.opex],
        ["noi", r.noi, e.noi], ["capital", r.capital, e.capital],
      ];
      for (const [name, got, want] of pairs) if (cents(got) !== cents(want)) mismatches.push(`${key} ${name}: ${got} vs ${want}`);
    }
    check("v_property_monthly_financials matches every hand-computed figure (NOI, contra revenue, credits, capital)", mismatches.length === 0, mismatches.join("; "));

    const budget = (await db.query(
      `select property_id, period::text as period, total_revenue, operating_expenses, noi
       from public.v_property_monthly_budget where organization_id = $1`, [org])).rows;
    const bMismatch = [];
    for (const r of budget) {
      const key = keyOf(r.property_id, r.period);
      const e = AUDIT.EXPECTED_MONTHLY_BUDGET[key];
      if (!e) { bMismatch.push(`${key}: unexpected (draft budgets must be excluded)`); continue; }
      if (cents(r.total_revenue) !== cents(e.revenue) || cents(r.operating_expenses) !== cents(e.opex) || cents(r.noi) !== cents(e.noi)) {
        bMismatch.push(`${key}: ${r.total_revenue}/${r.operating_expenses}/${r.noi}`);
      }
    }
    check("v_property_monthly_budget uses only the approved budget and matches by hand",
      bMismatch.length === 0 && budget.length === Object.keys(AUDIT.EXPECTED_MONTHLY_BUDGET).length, bMismatch.join("; ") || `rows ${budget.length}`);

    // Window totals summed in SQL equal the hand-computed portfolio totals.
    const tot = (await db.query(
      `select sum(total_revenue) rev, sum(operating_expenses) opex, sum(noi) noi, sum(capital) cap, count(*) n,
              sum(gross_potential_rent) gpr, sum(gross_potential_rent + vacancy_loss + rent_adjustments) rental
       from public.v_property_monthly_financials where organization_id = $1 and period between $2 and $3`,
      [org, AUDIT.WINDOW[0], AUDIT.WINDOW[AUDIT.WINDOW.length - 1]])).rows[0];
    const T = AUDIT.EXPECTED_TOTALS;
    check("window totals: revenue, opex, NOI, capital, GPR and rental revenue match by hand",
      Number(tot.n) === T.months && cents(tot.rev) === Math.round(T.totalRevenue * 100) && cents(tot.opex) === Math.round(T.operatingExpenses * 100)
        && cents(tot.noi) === Math.round(T.noi * 100) && cents(tot.cap) === Math.round(T.capital * 100)
        && cents(tot.gpr) === Math.round(T.grossPotentialRent * 100) && cents(tot.rental) === Math.round(T.rentalRevenue * 100),
      JSON.stringify(tot));
  });

  // The audit organization is isolated from every other organization.
  const n = await asUser(db, "aaaaaaaa-0000-4000-8000-000000000001", () =>
    count(db, `select count(*) n from public.v_property_monthly_financials where organization_id = $1`, [org]));
  check("another organization's owner sees none of the audit figures", n === 0, `saw ${n}`);
}

// ---------------------------------------------------------------------------
// Phase 2: financial views, calculations, lease rules, audit history
// ---------------------------------------------------------------------------
async function phase2Checks(db, { orgA, orgB, users }) {
  const ds = getSampleDataset();
  const rowsOf = (t) => ds.tables.find((x) => x.table === t)?.rows ?? [];

  console.log("\nFinancial views and calculations");
  const sampleFlag = (await db.query(`select is_sample from public.organizations where id = $1`, [orgA])).rows[0].is_sample;
  check("sample organization is flagged is_sample", sampleFlag === true);
  check("seed wrote no audit rows (bulk load opt-out)",
    (await count(db, `select count(*) n from public.audit_log where table_name in ('financial_records', 'leases', 'budget_lines')`)) === 0);

  // Independent NOI: recompute from the generator's raw GL rows in JS cents.
  const glType = new Map(rowsOf("gl_accounts").map((g) => [g.id, g.category]));
  const cats = (await db.query(`select code, section from public.financial_categories`)).rows;
  const section = new Map(cats.map((c) => [c.code, c.section]));
  let rev = 0, opex = 0, cap = 0;
  for (const r of rowsOf("financial_records")) {
    const s = section.get(glType.get(r.gl_account_id));
    const c = Math.round(Number(r.amount) * 100);
    if (s === "revenue") rev += c;
    else if (s === "operating_expense") opex += c;
    else if (s === "capital") cap += c;
  }
  const view = (await db.query(
    `select sum(total_revenue) rev, sum(operating_expenses) opex, sum(noi) noi, sum(capital) cap from public.v_property_monthly_financials`,
  )).rows[0];
  check("view revenue equals raw GL revenue (exact cents)", cents(view.rev) === rev, `${cents(view.rev)} vs ${rev}`);
  check("view opex equals raw GL opex (exact cents)", cents(view.opex) === opex, `${cents(view.opex)} vs ${opex}`);
  check("NOI = operating revenue - operating expenses (portfolio)", cents(view.noi) === rev - opex, `${cents(view.noi)} vs ${rev - opex}`);
  check("capital items are excluded from NOI", cents(view.cap) === cap && cap > 0);
  const identity = await count(db,
    `select count(*) n from public.v_property_monthly_financials where noi <> total_revenue - operating_expenses
       or total_revenue <> gross_potential_rent + vacancy_loss + rent_adjustments + other_income`);
  check("NOI and revenue identities hold on every property-month", identity === 0, `${identity} rows off`);
  const neg = await count(db, `select count(*) n from public.v_property_monthly_financials where vacancy_loss > 0`);
  check("vacancy loss is stored as a contra (never positive)", neg === 0);

  // Portfolio aggregation: sum by portfolio equals the org total; no property counted twice.
  const byPortfolio = (await db.query(
    `select sum(f.noi) noi from public.v_property_monthly_financials f join public.properties p on p.id = f.property_id group by p.portfolio_id`,
  )).rows.reduce((s, r) => s + cents(r.noi), 0);
  check("portfolio NOI totals add up to the organization total", byPortfolio === rev - opex);
  const dupes = await count(db,
    `select count(*) n from (select property_id, period from public.v_property_monthly_financials group by 1, 2 having count(*) > 1) d`);
  check("one financial summary row per property and month", dupes === 0);

  const bor = await count(db, `select count(*) n from public.v_budget_of_record where organization_id = $1`, [orgA]);
  check("budget of record: one approved budget per property-year (9 x 2)", bor === 18, `saw ${bor}`);
  const budgetVsLines = (await db.query(
    `select (select sum(noi) from public.v_property_monthly_budget where period between '2026-01-01' and '2026-12-01') a,
            (select sum(case when fc.section = 'revenue' then bl.amount when fc.section = 'operating_expense' then -bl.amount else 0 end)
               from public.budget_lines bl join public.budgets b on b.id = bl.budget_id
               join public.gl_accounts g on g.id = bl.gl_account_id join public.financial_categories fc on fc.code = g.category
              where b.fiscal_year = 2026 and b.status = 'approved') b`,
  )).rows[0];
  check("budget NOI view equals approved budget lines", cents(budgetVsLines.a) === cents(budgetVsLines.b), `${budgetVsLines.a} vs ${budgetVsLines.b}`);

  const capexOff = await count(db,
    `select count(*) n from public.v_capital_project_summary where remaining_budget <> approved_budget - actual_spend`);
  check("capital project remaining = approved - actual", capexOff === 0);

  console.log("\nCategory and lease rules");
  const glErr = await expectError(() => db.query(
    `insert into public.gl_accounts (organization_id, account_number, name, account_type, category) values ($1, '9990', 'Bad map', 'expense', 'gross_potential_rent')`, [orgA]));
  check("revenue category on an expense account is rejected", glErr !== null, glErr?.message);
  const capAcct = (await db.query(
    `insert into public.gl_accounts (organization_id, account_number, name, account_type, category, is_noi) values ($1, '9991', 'Roof reserve', 'expense', 'capital_expenditures', true) returning is_noi`, [orgA])).rows[0];
  check("capital accounts are forced out of NOI", capAcct.is_noi === false);

  const occ = (await db.query(
    `select l.id lease_id, l.property_id, l.tenant_id, lu.unit_id, l.end_date from public.leases l join public.lease_units lu on lu.lease_id = l.id
      where l.status = 'active' and l.organization_id = $1 and l.end_date > '2027-03-01' limit 1`, [orgA])).rows[0];
  const lease = await db.query(
    `insert into public.leases (organization_id, property_id, tenant_id, lease_number, lease_type, status, start_date, end_date, base_rent_monthly)
     values ($1, $2, $3, 'TEST-OVERLAP', 'residential', 'active', '2027-01-01', '2027-12-31', 1000) returning id`,
    [orgA, occ.property_id, occ.tenant_id]);
  const overlapErr = await expectError(() => db.query(
    `insert into public.lease_units (organization_id, lease_id, unit_id, property_id) values ($1, $2, $3, $4)`,
    [orgA, lease.rows[0].id, occ.unit_id, occ.property_id]));
  check("overlapping lease on an occupied unit is rejected", overlapErr !== null && /overlapping lease/.test(overlapErr.message), overlapErr?.message);
  await db.query(`update public.leases set start_date = $2::date + 1, end_date = $2::date + 366, status = 'pending' where id = $1`, [lease.rows[0].id, occ.end_date]);
  await db.query(`insert into public.lease_units (organization_id, lease_id, unit_id, property_id) values ($1, $2, $3, $4)`,
    [orgA, lease.rows[0].id, occ.unit_id, occ.property_id]);
  check("follow-on lease starting after the current one ends is accepted", true);
  const moveErr = await expectError(() => db.query(`update public.leases set start_date = '2026-06-01' where id = $1`, [lease.rows[0].id]));
  check("moving a lease into an overlap is rejected", moveErr !== null, moveErr?.message);

  const mtm = (await db.query(
    `select l.property_id, l.tenant_id, lu.unit_id from public.leases l join public.lease_units lu on lu.lease_id = l.id where l.status = 'month_to_month' limit 1`)).rows[0];
  if (mtm) {
    const l2 = await db.query(
      `insert into public.leases (organization_id, property_id, tenant_id, lease_number, lease_type, status, start_date, end_date, base_rent_monthly)
       values ($1, $2, $3, 'TEST-MTM', 'residential', 'active', '2030-01-01', '2030-12-31', 1000) returning id`, [orgA, mtm.property_id, mtm.tenant_id]);
    const mtmErr = await expectError(() => db.query(
      `insert into public.lease_units (organization_id, lease_id, unit_id, property_id) values ($1, $2, $3, $4)`, [orgA, l2.rows[0].id, mtm.unit_id, mtm.property_id]));
    check("month-to-month lease blocks future leases until it ends", mtmErr !== null, mtmErr?.message);
  }

  const wo = (await db.query(
    `insert into public.maintenance_requests (organization_id, property_id, title, category) values ($1, $2, 'Test request', 'General') returning request_number`,
    [orgA, occ.property_id])).rows[0];
  const woPrefix = (await db.query(`select upper(split_part(code, '-', 1)) as p from public.properties where id = $1`, [occ.property_id])).rows[0].p;
  const woMax = (await db.query(
    `select max(substr(request_number, length($3) + 1)::int) as n from public.maintenance_requests
      where property_id = $1 and request_number <> $2 and request_number ~ ('^' || $3 || '\\d+$')`,
    [occ.property_id, wo.request_number, `WO-${woPrefix}-`])).rows[0].n;
  check("work order number is generated when omitted, in the property's sequence",
    wo.request_number === `WO-${woPrefix}-${(woMax ?? 999) + 1}`, wo.request_number);
  // A number in another format (manual or legacy) must not move the property's sequence.
  await db.query(`insert into public.maintenance_requests (organization_id, property_id, request_number, title, category) values ($1, $2, 'WO-99999', 'Legacy', 'General')`, [orgA, occ.property_id]);
  const wo2 = (await db.query(
    `insert into public.maintenance_requests (organization_id, property_id, title, category) values ($1, $2, 'Test request 2', 'General') returning request_number`,
    [orgA, occ.property_id])).rows[0];
  check("other number formats do not move the sequence", wo2.request_number === `WO-${woPrefix}-${(woMax ?? 999) + 2}`, wo2.request_number);

  console.log("\nAudit history and Phase 2 permissions");
  const roleId = async (key) => (await db.query(`select id from public.roles where is_system and key = $1`, [key])).rows[0].id;
  const analyst = "aaaaaaaa-0000-4000-8000-000000000009";
  await db.query(`insert into auth.users (id, email) values ($1, 'analyst@example.test')`, [analyst]);
  await db.query(`insert into public.organization_members (organization_id, user_id, role_id) values ($1, $2, $3)`, [orgA, analyst, await roleId("analyst")]);

  const target = (await db.query(`select id, name from public.properties where organization_id = $1 order by code limit 1`, [orgA])).rows[0];
  await asUser(db, users.ownerA, async () => {
    await db.query(`update public.properties set description = 'Audited change' where id = $1`, [target.id]);
  });
  const audit = (await db.query(
    `select actor_id, action, changed_fields from public.audit_log where table_name = 'properties' and record_id = $1 order by id desc limit 1`, [target.id])).rows[0];
  check("updates are written to the audit log with actor and changed fields",
    audit && audit.actor_id === users.ownerA && audit.action === "update" && JSON.stringify(audit.changed_fields) === JSON.stringify(["description"]),
    JSON.stringify(audit));

  await asUser(db, users.pmA, async () => {
    const res = await db.query(
      `insert into public.maintenance_requests (organization_id, property_id, title, category, priority) values ($1, $2, 'Leak in hallway', 'Plumbing', 'high') returning id`,
      [orgA, target.id]);
    check("property manager can create a work order", res.rows.length === 1);
    const n = await count(db, `select count(*) n from public.audit_log`);
    check("property manager cannot read the audit log", n === 0, `saw ${n}`);
    const err = await expectError(() => db.query(`insert into public.audit_log (organization_id, table_name, record_id, action) values ($1, 'x', 'y', 'insert')`, [orgA]));
    check("audit log cannot be written directly", err !== null, err?.message);
  });
  await asUser(db, analyst, async () => {
    check("analyst can read the audit log", (await count(db, `select count(*) n from public.audit_log`)) > 0);
    const res = await db.query(`update public.properties set name = 'x' where id = $1 returning id`, [target.id]);
    check("analyst cannot edit properties (update matches no rows)", res.rows.length === 0, `updated ${res.rows.length}`);
  });
  await asUser(db, users.viewerA, async () => {
    check("viewer cannot read rent receivables", (await count(db, `select count(*) n from public.rent_receivables`)) === 0);
    check("viewer cannot read capital projects", (await count(db, `select count(*) n from public.capital_projects`)) === 0);
    check("viewer cannot read financial summaries", (await count(db, `select count(*) n from public.v_property_monthly_financials`)) === 0);
  });
  await asUser(db, users.ownerB, async () => {
    check("org B owner sees none of org A's audit history", (await count(db, `select count(*) n from public.audit_log where organization_id = $1`, [orgA])) === 0);
    check("org B owner sees no org A receivables", (await count(db, `select count(*) n from public.rent_receivables`)) === 0);
    const flag = (await db.query(`select is_sample from public.organizations where id = $1`, [orgB])).rows[0].is_sample;
    check("organizations created through the app are not sample data", flag === false);
  });

  // ---- Organization bootstrap, lease view, portfolio assignment, budget lock
  console.log("\nBootstrap, portfolio assignment and budget lock");
  const orgBAccounts = await count(db, `select count(*) n from public.gl_accounts where organization_id = $1`, [orgB]);
  check("new organizations get the default chart of accounts (23 GL accounts)", orgBAccounts === 23, `saw ${orgBAccounts}`);
  const unmapped = await count(db, `select count(*) n from public.gl_accounts where organization_id = $1 and category is null`, [orgB]);
  check("every default GL account is mapped to a reporting category", unmapped === 0, `${unmapped} unmapped`);
  const leaseView = await count(db, `select count(*) n from public.v_lease_details where organization_id = $1`, [orgA]);
  const leaseRows = await count(db, `select count(*) n from public.leases where organization_id = $1`, [orgA]);
  check("lease details view has exactly one row per lease", leaseView === leaseRows, `${leaseView} vs ${leaseRows}`);

  const pmgr = "aaaaaaaa-0000-4000-8000-000000000010";
  await db.query(`insert into auth.users (id, email) values ($1, 'pmgr@example.test')`, [pmgr]);
  await db.query(`insert into public.organization_members (organization_id, user_id, role_id) values ($1, $2, $3)`, [orgA, pmgr, await roleId("portfolio_manager")]);
  const [p1, p2] = (await db.query(`select id, portfolio_id from public.properties where organization_id = $1 order by code limit 2`, [orgA])).rows;

  const newPortfolio = await asUser(db, pmgr, async () => {
    const id = (await db.query(
      `insert into public.portfolios (organization_id, name, code, strategy) values ($1, 'Test Fund', 'TEST-FUND', 'core') returning id`, [orgA])).rows[0].id;
    const changed = (await db.query(`select public.set_portfolio_properties($1, $2::uuid[]) as n`, [id, [p1.id, p2.id]])).rows[0].n;
    check("portfolio manager can assign properties through set_portfolio_properties", changed === 2, `changed ${changed}`);
    const moved = await count(db, `select count(*) n from public.properties where portfolio_id = $1`, [id]);
    check("assigned properties move to the new portfolio (one portfolio per property)", moved === 2, `saw ${moved}`);
    const again = (await db.query(`select public.set_portfolio_properties($1, $2::uuid[]) as n`, [id, [p1.id]])).rows[0].n;
    check("unchecked properties are unassigned", again === 1, `changed ${again}`);
    return id;
  });
  const p2After = (await db.query(`select portfolio_id from public.properties where id = $1`, [p2.id])).rows[0].portfolio_id;
  check("an unassigned property has no portfolio", p2After === null);
  await asUser(db, users.pmA, async () => {
    const err = await expectError(() => db.query(`select public.set_portfolio_properties($1, $2::uuid[])`, [newPortfolio, [p2.id]]));
    check("property manager cannot assign portfolio membership", err !== null && /portfolio\.write/.test(err.message), err?.message);
  });
  await asUser(db, users.ownerB, async () => {
    const err = await expectError(() => db.query(`select public.set_portfolio_properties($1, $2::uuid[])`, [newPortfolio, [p2.id]]));
    check("another organization's owner cannot assign org A properties", err !== null, err?.message);
  });
  await asUser(db, users.ownerA, async () => {
    await db.query(`delete from public.portfolios where id = $1`, [newPortfolio]);
  });
  const p1After = (await db.query(`select portfolio_id from public.properties where id = $1`, [p1.id])).rows[0].portfolio_id;
  check("deleting a portfolio unassigns its properties instead of deleting them", p1After === null);
  // Restore the seeded memberships so later runs see the original data.
  await db.query(`update public.properties set portfolio_id = $2 where id = $1`, [p1.id, p1.portfolio_id]);
  await db.query(`update public.properties set portfolio_id = $2 where id = $1`, [p2.id, p2.portfolio_id]);
  const dupMembership = await count(db,
    `select count(*) n from (select property_id from public.v_property_monthly_financials where organization_id = $1 group by property_id, period having count(*) > 1) d`, [orgA]);
  check("no property-month is counted twice after reassignment", dupMembership === 0);

  const approved = (await db.query(
    `select b.id, b.property_id, bl.id as line_id from public.budgets b join public.budget_lines bl on bl.budget_id = b.id
     where b.organization_id = $1 and b.status = 'approved' limit 1`, [orgA])).rows[0];
  const anyAccount = (await db.query(`select id from public.gl_accounts where organization_id = $1 and is_noi order by account_number limit 1`, [orgA])).rows[0].id;
  await asUser(db, users.ownerA, async () => {
    const err = await expectError(() => db.query(`update public.budget_lines set amount = amount + 1 where id = $1`, [approved.line_id]));
    check("lines of an approved budget cannot be edited", err !== null && /draft/.test(err.message), err?.message);
    const draft = (await db.query(
      `insert into public.budgets (organization_id, property_id, fiscal_year, version_name) values ($1, $2, 2031, 'Lock test') returning id`,
      [orgA, approved.property_id])).rows[0].id;
    await db.query(`insert into public.budget_lines (organization_id, budget_id, gl_account_id, period, amount) values ($1, $2, $3, '2031-01-01', 1000)`, [orgA, draft, anyAccount]);
    check("lines of a draft budget can be edited", true);
    const audited = (await db.query(
      `select property_id from public.audit_log where table_name = 'budget_lines' order by id desc limit 1`)).rows[0];
    check("budget line changes are recorded in the audit history for their property", audited?.property_id === approved.property_id, JSON.stringify(audited));
    await db.query(`update public.budgets set status = 'submitted' where id = $1`, [draft]);
    const err2 = await expectError(() => db.query(`insert into public.budget_lines (organization_id, budget_id, gl_account_id, period, amount) values ($1, $2, $3, '2031-02-01', 1000)`, [orgA, draft, anyAccount]));
    check("submitted budgets are locked too", err2 !== null, err2?.message);
    await db.query(`update public.budgets set status = 'draft' where id = $1`, [draft]);
    await db.query(`delete from public.budgets where id = $1`, [draft]);
    check("deleting a draft budget removes its lines", (await count(db, `select count(*) n from public.budget_lines where budget_id = $1`, [draft])) === 0);

    const project = (await db.query(`select id, property_id from public.capital_projects where organization_id = $1 limit 1`, [orgA])).rows[0];
    await db.query(`insert into public.capital_project_costs (organization_id, project_id, cost_date, amount, description) values ($1, $2, '2026-12-01', 250, 'Audit test')`, [orgA, project.id]);
    const costAudit = (await db.query(
      `select property_id from public.audit_log where table_name = 'capital_project_costs' order by id desc limit 1`)).rows[0];
    check("capital cost changes are recorded in the audit history for their property", costAudit?.property_id === project.property_id, JSON.stringify(costAudit));
  });
}

// ---------------------------------------------------------------------------
// Phase 3: uploaded operating statements (fictional fixtures)
// ---------------------------------------------------------------------------

async function phase3Checks(db, { orgA, users }) {
  const manifestPath = path.join(root, "tests", "fixtures", "statements", "manifest.json");
  if (!existsSync(manifestPath)) {
    check("statement fixtures exist (run npm run fixtures:statements)", false);
    return;
  }
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const fixture = (key) => manifest.fixtures.find((f) => f.key === key);
  const { prepareLines } = await import(new URL(`file:///${path.join(root, "src", "lib", "statements", "normalize.ts").replace(/\\/g, "/")}`).href);
  const demo = (role) => DEMO_USERS.find((u) => u.roleKey === role).id;
  const analyst = demo("analyst");
  const assetManager = demo("asset_manager");

  const categories = (await db.query(`select code, name, section, is_contra from public.financial_categories`)).rows
    .map((c) => ({ code: c.code, name: c.name, section: c.section, isContra: c.is_contra }));
  const accounts = (await db.query(`select id, account_number, name, category, asset_class, is_active from public.gl_accounts where organization_id = $1`, [orgA])).rows
    .map((a) => ({ id: a.id, accountNumber: a.account_number, name: a.name, category: a.category, assetClass: a.asset_class, isActive: a.is_active }));
  const propertyId = async (code) => (await db.query(`select id from public.properties where organization_id = $1 and code = $2`, [orgA, code])).rows[0].id;

  /** Creates a document + processed statement with lines prepared exactly as the app does. */
  async function stage(key, { approveAll = true, dropMonthly = false } = {}) {
    const f = fixture(key);
    const prop = await propertyId(f.upload.propertyCode);
    const doc = (await db.query(
      `insert into public.documents (organization_id, storage_path, file_name, mime_type, size_bytes, checksum_sha256, document_type, property_id, uploaded_by)
       values ($1, $7, $2, 'application/octet-stream', $3, $4, 'operating_statement', $5, $6) returning id`,
      [orgA, f.file, f.bytes, f.sha256, prop, users.ownerA, `${orgA}/statements/${randomUUID()}.bin`])).rows[0].id;
    const st = (await db.query(
      `insert into public.operating_statements (organization_id, property_id, statement_type, period_start, period_end, source, document_id, status, basis, asset_class, uploaded_by)
       values ($1, $2, $3, $4, $5, 'uploaded', $6, 'processed', $7, $8, $9) returning id`,
      [orgA, prop, f.upload.statementType, f.upload.periodStart, f.upload.periodEnd, doc, f.upload.basis, f.upload.assetClass, users.ownerA])).rows[0].id;
    const extraction = structuredClone(f.simulatedExtraction);
    if (dropMonthly) for (const l of extraction.lines) l.monthly = [];
    const lines = prepareLines({ extraction, categories, accounts, rules: [], assetClass: f.upload.assetClass });
    for (const l of lines) {
      const approve = approveAll && l.row_type === "line" && l.gl_account_id && l.actual_amount !== null;
      await db.query(
        `insert into public.operating_statement_lines (organization_id, statement_id, line_order, line_label, source_label, source_account_code, source_amount,
           source_location, section, row_type, actual_amount, budget_amount, period_amounts, suggested_category, gl_account_id, category,
           mapping_confidence, mapping_source, mapping_status, mapping_reason, notes)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)`,
        [orgA, st, l.line_order, l.line_label, l.source_label, l.source_account_code, l.source_amount, l.source_location, l.section, l.row_type,
          l.actual_amount, l.budget_amount, l.period_amounts ? JSON.stringify(l.period_amounts) : null, l.suggested_category, l.gl_account_id, l.category,
          l.mapping_confidence, l.mapping_source, approve ? "approved" : l.mapping_status, l.mapping_reason, l.notes]);
    }
    return { id: st, doc, prop, f, lines };
  }
  const approve = (id, replace = false) => db.query(`select public.approve_operating_statement($1, $2) as r`, [id, replace]).then((r) => r.rows[0].r);
  const sumCents = (rows, k) => rows.reduce((s, r) => s + cents(r[k]), 0);

  console.log("\nUploaded statements: documents and duplicates");
  const west = await asUser(db, users.ownerA, () => stage("westgate-2026-q3", { approveAll: false }));
  check("uploaded statement and its lines are stored", west.lines.length === fixture("westgate-2026-q3").simulatedExtraction.lines.length);
  await asUser(db, users.ownerA, async () => {
    const f = fixture("westgate-2026-q3");
    const err = await expectError(() => db.query(
      `insert into public.documents (organization_id, storage_path, file_name, mime_type, size_bytes, checksum_sha256, document_type, property_id)
       values ($1, $4, 'copy.xlsx', 'application/octet-stream', 10, $2, 'operating_statement', $3)`,
      [orgA, f.sha256, west.prop, `${orgA}/statements/dup.bin`]));
    check("the same statement file cannot be stored twice (checksum is unique per organization)", err !== null && /documents_statement_checksum_key|duplicate/.test(err.message), err?.message);
  });

  console.log("\nUploaded statements: review and approval");
  await asUser(db, users.pmA, async () => {
    const err = await expectError(() => approve(west.id));
    check("approval is refused while mappings are unreviewed", err !== null && /still need a reviewed mapping/.test(err.message), err?.message);
  });
  await asUser(db, users.ownerA, () => db.query(
    `update public.operating_statement_lines set mapping_status = 'approved' where statement_id = $1 and row_type = 'line' and gl_account_id is not null`, [west.id]));
  for (const [label, who] of [["viewer", users.viewerA], ["analyst (read and analyze only)", analyst], ["another organization's owner", users.ownerB]]) {
    await asUser(db, who, async () => {
      const err = await expectError(() => approve(west.id));
      check(`${label} cannot approve a statement`, err !== null, err?.message);
    });
  }
  const before = (await db.query(
    `select count(*) n, sum(amount) s from public.financial_records where property_id = $1 and period between '2026-07-01' and '2026-09-01'`, [west.prop])).rows[0];
  await asUser(db, users.pmA, async () => {
    const err = await expectError(() => approve(west.id));
    check("approval never overwrites existing ledger records silently", err !== null && err.code === "23505", err?.message);
  });
  const unchanged = (await db.query(
    `select count(*) n, sum(amount) s from public.financial_records where property_id = $1 and period between '2026-07-01' and '2026-09-01'`, [west.prop])).rows[0];
  check("a refused approval leaves the ledger unchanged", unchanged.n === before.n && unchanged.s === before.s);

  const result = await asUser(db, users.pmA, () => approve(west.id, true));
  check("approval with replace posts to the ledger", result.posting_target === "ledger" && result.inserted > 0 && result.replaced > 0, JSON.stringify(result));
  // Quarterly statement: every month posted from its own column, matching the fictional ground truth.
  const truth = fixture("westgate-2026-q3").expect.lines.filter((l) => l.truth && l.monthly);
  for (const month of ["2026-07-01", "2026-08-01", "2026-09-01"]) {
    const v = (await db.query(`select total_revenue, operating_expenses, noi from public.v_property_monthly_financials where property_id = $1 and period = $2`, [west.prop, month])).rows[0];
    const rev = truth.filter((l) => ["gross_potential_rent", "percentage_rent", "expense_recoveries", "vacancy_loss", "other_income", "parking_income", "loss_to_lease", "concessions", "bad_debt"].includes(l.truth))
      .reduce((s, l) => s + cents(l.monthly.find((m) => m.period === month).amount), 0);
    const opex = truth.filter((l) => !["gross_potential_rent", "percentage_rent", "expense_recoveries", "vacancy_loss", "other_income", "parking_income", "loss_to_lease", "concessions", "bad_debt", "leasing_commissions", "tenant_improvements", "capital_expenditures"].includes(l.truth))
      .reduce((s, l) => s + cents(l.monthly.find((m) => m.period === month).amount), 0);
    check(`quarterly upload: ${month.slice(0, 7)} revenue, expenses and NOI equal the source document`,
      cents(v.total_revenue) === rev && cents(v.operating_expenses) === opex && cents(v.noi) === rev - opex,
      `${v.total_revenue}/${v.operating_expenses}/${v.noi} vs ${rev / 100}/${opex / 100}/${(rev - opex) / 100}`);
  }
  const linked = await count(db, `select count(*) n from public.financial_records where operating_statement_id = $1 and source = 'statement_upload'`, [west.id]);
  check("posted records link back to their statement", linked === result.inserted);
  const stray = await count(db, `select count(*) n from public.financial_records where property_id = $1 and period between '2026-07-01' and '2026-09-01' and operating_statement_id is distinct from $2`, [west.prop, west.id]);
  check("replaced months hold only the statement's records, including accounts it does not use (no double counting)", stray === 0, `${stray} left`);
  const deletesAudited = await count(db, `select count(*) n from public.audit_log where table_name = 'financial_records' and action = 'delete' and property_id = $1`, [west.prop]);
  check("each replaced ledger record is recorded in the audit history", deletesAudited === result.replaced, `${deletesAudited} vs ${result.replaced}`);
  const approvalAudit = await count(db, `select count(*) n from public.audit_log where table_name = 'operating_statements' and record_id = $1 and action = 'update'`, [west.id]);
  check("the approval is recorded in the audit history", approvalAudit >= 1);

  console.log("\nUploaded statements: locks and integrity");
  await asUser(db, users.ownerA, async () => {
    let err = await expectError(() => db.query(`update public.operating_statement_lines set actual_amount = 1 where statement_id = $1 and row_type = 'line'`, [west.id]));
    check("lines of an approved statement cannot be changed", err !== null && /approved/.test(err.message), err?.message);
    err = await expectError(() => db.query(`update public.operating_statements set period_end = '2026-12-31' where id = $1`, [west.id]));
    check("an approved statement's period cannot be changed", err !== null, err?.message);
    err = await expectError(() => db.query(`update public.operating_statements set status = 'processed' where id = $1`, [west.id]));
    check("an approved statement cannot be reopened", err !== null, err?.message);
    err = await expectError(() => approve(west.id, true));
    check("an approved statement cannot be approved twice", err !== null, err?.message);
    err = await expectError(() => db.query(`delete from public.operating_statements where id = $1`, [west.id]));
    check("an approved statement with posted records cannot be deleted", err !== null, err?.message);
    err = await expectError(() => db.query(
      `insert into public.financial_records (organization_id, property_id, gl_account_id, period, amount, source) values ($1, $2, $3, '2026-07-01', 1, 'statement_upload')`,
      [orgA, west.prop, accounts[0].id]));
    check("ledger records from uploads must reference their statement", err !== null, err?.message);
  });

  const north = await asUser(db, users.ownerA, () => stage("northfield-2024-10"));
  await asUser(db, users.ownerA, async () => {
    const line = (await db.query(`select id from public.operating_statement_lines where statement_id = $1 and row_type = 'line' limit 1`, [north.id])).rows[0].id;
    let err = await expectError(() => db.query(`update public.operating_statement_lines set source_amount = 1 where id = $1`, [line]));
    check("the original value read from a document cannot be changed", err !== null && /cannot be changed/.test(err.message), err?.message);
    err = await expectError(() => db.query(`update public.operating_statement_lines set source_label = 'x' where id = $1`, [line]));
    check("the original label read from a document cannot be changed", err !== null, err?.message);
    err = await expectError(() => db.query(`update public.operating_statement_lines set mapping_status = 'excluded', gl_account_id = null, notes = null where id = $1`, [line]));
    check("excluding a line requires a reason", err !== null, err?.message);
  });
  // Free Rent has no office account until a custom one is created.
  const freeRent = north.lines.find((l) => l.source_label === "Free Rent");
  check("a category with no account for the asset class is flagged for review", freeRent.mapping_status === "needs_review" && freeRent.gl_account_id === null);
  check("expenses printed as negatives are stored positive; contra revenue negative",
    north.lines.find((l) => l.source_label === "Electricity").actual_amount === 31275.4 && freeRent.actual_amount === -12500);
  const custom = await asUser(db, users.pmA, () => db.query(
    `insert into public.gl_accounts (organization_id, account_number, name, category, asset_class, account_type) values ($1, '4045', 'Free Rent (Office)', 'concessions', 'office', 'income') returning id`, [orgA])).then((r) => r.rows[0].id);
  await asUser(db, users.pmA, () => db.query(
    `update public.operating_statement_lines set gl_account_id = $2, category = 'concessions', mapping_status = 'approved', mapping_source = 'user' where statement_id = $1 and source_label = 'Free Rent'`, [north.id, custom]));
  const northResult = await asUser(db, users.pmA, () => approve(north.id));
  check("a statement for a period with no ledger records posts without replacing anything", northResult.posting_target === "ledger" && northResult.replaced === 0, JSON.stringify(northResult));
  const nv = (await db.query(`select total_revenue, operating_expenses, noi from public.v_property_monthly_financials where property_id = $1 and period = '2024-10-01'`, [north.prop])).rows[0];
  const nt = fixture("northfield-2024-10").expect.totals;
  check("monthly upload (custom account included): revenue, expenses and NOI equal the source document",
    cents(nv.total_revenue) === cents(nt.revenue) && cents(nv.operating_expenses) === cents(nt.operatingExpenses) && cents(nv.noi) === cents(nt.noi),
    `${nv.total_revenue}/${nv.operating_expenses}/${nv.noi} vs ${nt.revenue}/${nt.operatingExpenses}/${nt.noi}`);

  console.log("\nUploaded statements: budgets and partial breakdowns");
  const budget = await asUser(db, users.ownerA, () => stage("harbor-point-2027-budget"));
  await asUser(db, users.viewerA, async () => {
    const err = await expectError(() => approve(budget.id));
    check("viewer cannot approve an uploaded budget", err !== null);
  });
  const bResult = await asUser(db, assetManager, () => approve(budget.id));
  check("a full-year budget upload becomes a draft budget version", bResult.posting_target === "budget_draft" && bResult.budget_id, JSON.stringify(bResult));
  const draft = (await db.query(`select status, fiscal_year from public.budgets where id = $1`, [bResult.budget_id])).rows[0];
  check("the uploaded budget is a draft for fiscal year 2027 (not the budget of record)", draft.status === "draft" && Number(draft.fiscal_year) === 2027, JSON.stringify(draft));
  const bLines = (await db.query(`select bl.amount, fc.section from public.budget_lines bl join public.gl_accounts g on g.id = bl.gl_account_id join public.financial_categories fc on fc.code = g.category where bl.budget_id = $1`, [bResult.budget_id])).rows;
  const bt = fixture("harbor-point-2027-budget").expect.totals;
  const bRev = sumCents(bLines.filter((l) => l.section === "revenue"), "amount");
  const bOpex = sumCents(bLines.filter((l) => l.section === "operating_expense"), "amount");
  check("draft budget totals equal the uploaded budget (revenue, expenses, NOI)",
    bRev === cents(bt.revenue) && bOpex === cents(bt.operatingExpenses) && bRev - bOpex === cents(bt.noi), `${bRev}/${bOpex} vs ${bt.revenue}/${bt.operatingExpenses}`);

  // A quarterly statement without month columns is kept with the statement, never spread by guesswork.
  const partialDoc = structuredClone(fixture("westgate-2026-q3"));
  partialDoc.sha256 = "f".repeat(64);
  manifest.fixtures.push({ ...partialDoc, key: "westgate-no-months", upload: { ...partialDoc.upload, periodStart: "2025-07-01", periodEnd: "2025-09-30" } });
  const partial = await asUser(db, users.ownerA, () => stage("westgate-no-months", { dropMonthly: true }));
  const pResult = await asUser(db, users.pmA, () => approve(partial.id));
  check("a quarterly statement without a monthly breakdown is approved as a statement of record only", pResult.posting_target === "statement_only" && pResult.inserted === 0, JSON.stringify(pResult));

  console.log("\nUploaded statements: access control");
  await asUser(db, users.viewerA, async () => {
    const n = await count(db, `select count(*) n from public.operating_statement_lines where statement_id = $1`, [north.id]);
    check("viewer (no statements.read) sees no statement lines", n === 0);
  });
  await asUser(db, users.ownerB, async () => {
    const n = await count(db, `select count(*) n from public.operating_statements where organization_id = $1`, [orgA]);
    check("another organization cannot see uploaded statements", n === 0);
  });
  await asUser(db, analyst, async () => {
    const n = await count(db, `select count(*) n from public.operating_statement_lines where statement_id = $1`, [north.id]);
    check("analyst can read statement lines", n > 0);
    const err = await expectError(() => db.query(
      `insert into public.statement_mapping_rules (organization_id, normalized_label, asset_class, gl_account_id, example_label) values ($1, 'free rent', 'office', $2, 'Free Rent')`, [orgA, custom]));
    check("analyst cannot save mapping preferences", err !== null && /row-level security/.test(err.message), err?.message);
  });
  await asUser(db, users.pmA, async () => {
    await db.query(`insert into public.statement_mapping_rules (organization_id, normalized_label, asset_class, gl_account_id, example_label) values ($1, 'free rent', 'office', $2, 'Free Rent')`, [orgA, custom]);
    const err = await expectError(() => db.query(
      `insert into public.statement_mapping_rules (organization_id, normalized_label, asset_class, gl_account_id, example_label) values ($1, 'free rent', 'office', $2, 'Free Rent')`, [orgA, custom]));
    check("one mapping preference per label and asset class", err !== null, err?.message);
  });
  await asUser(db, users.ownerB, async () => {
    const n = await count(db, `select count(*) n from public.statement_mapping_rules where organization_id = $1`, [orgA]);
    check("mapping preferences are private to their organization", n === 0);
  });

  console.log("\nUploaded statements: AI analysis records");
  await asUser(db, users.pmA, async () => {
    const err = await expectError(() => db.query(`select public.record_statement_analysis($1, 'completed', '{}'::jsonb, 'test', null)`, [north.id]));
    check("a role without statements.analyze cannot store analysis", err !== null && err.code === "42501", err?.message);
  });
  await asUser(db, analyst, async () => {
    await db.query(`select public.record_statement_analysis($1, 'completed', $2::jsonb, 'claude-opus-5-5', null)`, [north.id, JSON.stringify({ version: 1 })]);
    const s = (await db.query(`select analysis_status, analysis_model from public.operating_statements where id = $1`, [north.id])).rows[0];
    check("analysis can be stored on an approved statement without unlocking its figures", s.analysis_status === "completed" && s.analysis_model === "claude-opus-5-5");
    await db.query(`select public.mark_statement_analysis_reviewed($1)`, [north.id]);
    const r = (await db.query(`select analysis_reviewed_by from public.operating_statements where id = $1`, [north.id])).rows[0];
    check("commentary review is recorded with the reviewer", r.analysis_reviewed_by === analyst);
  });
}

// ---------------------------------------------------------------------------
// Phase 4: property-level access, storage, delete guards, transactional writes
// ---------------------------------------------------------------------------
async function phase4Checks(db, { orgA, orgB, users, otherProperty }) {
  const roleId = async (key) => (await db.query(`select id from public.roles where is_system and key = $1`, [key])).rows[0].id;
  const asOwner = (sql, params = []) => db.query(sql, params);
  const n = (sql, params = []) => count(db, sql, params);

  console.log("\nProperty-level access (Property Manager role)");
  const totalProps = await n(`select count(*) n from public.properties where organization_id = $1`, [orgA]);
  const scoped = {
    financial_records: await n(`select count(*) n from public.financial_records where property_id = $1`, [otherProperty]),
    leases: await n(`select count(*) n from public.leases where property_id = $1`, [otherProperty]),
    units: await n(`select count(*) n from public.units where property_id = $1`, [otherProperty]),
    budgets: await n(`select count(*) n from public.budgets where property_id = $1`, [otherProperty]),
    maintenance_requests: await n(`select count(*) n from public.maintenance_requests where property_id = $1`, [otherProperty]),
    rent_receivables: await n(`select count(*) n from public.rent_receivables where property_id = $1`, [otherProperty]),
    tenant_sales: await n(`select count(*) n from public.tenant_sales where property_id = $1`, [otherProperty]),
  };
  check("the out-of-scope property has data in every module (meaningful test)",
    Object.values(scoped).every((v) => v > 0), JSON.stringify(scoped));
  const budgetLinesOther = await n(`select count(*) n from public.budget_lines bl join public.budgets b on b.id = bl.budget_id where b.property_id = $1`, [otherProperty]);
  const otherOnlyTenants = (await db.query(
    `select t.id from public.tenants t where exists (select 1 from public.leases l where l.tenant_id = t.id and l.property_id = $1)
       and not exists (select 1 from public.leases l where l.tenant_id = t.id and l.property_id <> $1)`, [otherProperty])).rows.map((r) => r.id);
  await asOwner(`insert into public.tenants (organization_id, tenant_type, display_name) values ($1, 'commercial', 'Prospect Without Lease (fictional)')`, [orgA]);

  await asUser(db, users.pmA, async () => {
    check("property manager sees only assigned properties", (await n(`select count(*) n from public.properties`)) === totalProps - 1);
    check("property manager cannot see the other manager's property", (await n(`select count(*) n from public.properties where id = $1`, [otherProperty])) === 0);
    for (const table of Object.keys(scoped)) {
      const seen = await n(`select count(*) n from public.${table} where property_id = $1`, [otherProperty]);
      check(`property manager sees no ${table.replace(/_/g, " ")} of an unassigned property`, seen === 0, `saw ${seen}`);
    }
    check("property manager sees no budget lines of an unassigned property",
      (await n(`select count(*) n from public.budget_lines bl join public.budgets b on b.id = bl.budget_id where b.property_id = $1`, [otherProperty])) === 0 && budgetLinesOther > 0);
    check("financial summaries (views) exclude unassigned properties",
      (await n(`select count(*) n from public.v_property_monthly_financials where property_id = $1`, [otherProperty])) === 0
      && (await n(`select count(*) n from public.v_property_monthly_financials`)) > 0);
    const visibleOtherOnly = await n(`select count(*) n from public.tenants where id = any($1::uuid[])`, [otherOnlyTenants]);
    check("tenants whose only leases are at unassigned properties are hidden",
      otherOnlyTenants.length > 0 && visibleOtherOnly === 0, `${visibleOtherOnly} of ${otherOnlyTenants.length} visible`);
    check("tenants with a lease at an assigned property are visible", (await n(`select count(*) n from public.tenants`)) > 0);
    check("tenants without any lease (prospects) remain visible",
      (await n(`select count(*) n from public.tenants where display_name = 'Prospect Without Lease (fictional)'`)) === 1);

    const acct = (await db.query(`select id from public.gl_accounts where organization_id = $1 and is_noi limit 1`, [orgA])).rows[0].id;
    let err = await expectError(() => db.query(
      `insert into public.financial_records (organization_id, property_id, gl_account_id, period, amount) values ($1, $2, $3, '2026-01-01', 1)`, [orgA, otherProperty, acct]));
    check("property manager cannot post to an unassigned property", err !== null && /row-level security/.test(err.message), err?.message);
    const upd = await db.query(`update public.properties set property_manager_id = $2 where id = $1 returning id`, [otherProperty, users.pmA]);
    check("property manager cannot take over another manager's property", upd.rows.length === 0);
    const own = (await db.query(`select id from public.properties limit 1`)).rows[0].id;
    err = await expectError(() => db.query(`update public.properties set property_manager_id = $2 where id = $1`, [own, users.pmOther]));
    check("property manager cannot hand an assigned property to someone else", err !== null && /row-level security/.test(err.message), err?.message);
    err = await expectError(() => db.query(
      `insert into public.properties (organization_id, asset_class, name, code, address_line1, city, state_region, postal_code)
       values ($1, 'office', 'Unassigned Tower', 'UT-1', '1 Test St', 'Testville', 'TX', '00000')`, [orgA]));
    check("a property created by a property manager must be assigned to them", err !== null, err?.message);
    await db.query(
      `insert into public.properties (organization_id, asset_class, name, code, address_line1, city, state_region, postal_code, property_manager_id)
       values ($1, 'office', 'Managed Tower (fictional)', 'MT-1', '1 Test St', 'Testville', 'TX', '00000', $2)`, [orgA, users.pmA]);
    check("a property manager can create a property they manage", (await n(`select count(*) n from public.properties where code = 'MT-1'`)) === 1);
  });
  await asUser(db, users.pmOther, async () => {
    check("the other manager sees exactly their one property", (await n(`select count(*) n from public.properties`)) === 1);
    check("the other manager sees that property's leases", (await n(`select count(*) n from public.leases`)) === scoped.leases);
  });
  await asUser(db, users.ownerA, async () => {
    check("organization-wide roles still see every property", (await n(`select count(*) n from public.properties`)) === totalProps + 1);
  });

  console.log("\nDocument storage (property scope)");
  const pmProperty = (await db.query(`select id from public.properties where organization_id = $1 and property_manager_id = $2 and code <> 'MT-1' limit 1`, [orgA, users.pmA])).rows[0].id;
  const objects = { other: `${orgA}/statements/${randomUUID()}.pdf`, own: `${orgA}/statements/${randomUUID()}.pdf`, orphan: `${orgA}/statements/${randomUUID()}.pdf` };
  for (const [key, prop] of [["other", otherProperty], ["own", pmProperty]]) {
    await asOwner(`insert into storage.objects (bucket_id, name) values ('documents', $1)`, [objects[key]]);
    await asOwner(
      `insert into public.documents (organization_id, storage_path, file_name, mime_type, size_bytes, document_type, property_id)
       values ($1, $2, 'file.pdf', 'application/pdf', 100, 'other', $3)`, [orgA, objects[key], prop]);
  }
  // An upload whose document row was never written, by owner A.
  await asOwner(`insert into storage.objects (bucket_id, name, owner_id) values ('documents', $1, $2)`, [objects.orphan, users.ownerA]);
  await asUser(db, users.pmA, async () => {
    check("property manager can read files of an assigned property", (await n(`select count(*) n from storage.objects where name = $1`, [objects.own])) === 1);
    check("property manager cannot read files of an unassigned property", (await n(`select count(*) n from storage.objects where name = $1`, [objects.other])) === 0);
    check("a file with no document row cannot be read by anyone but its uploader", (await n(`select count(*) n from storage.objects where name = $1`, [objects.orphan])) === 0);
    const err = await expectError(() => db.query(
      `insert into public.documents (organization_id, storage_path, file_name, mime_type, size_bytes, document_type, property_id)
       values ($1, $2, 'alias.pdf', 'application/pdf', 100, 'other', $3)`, [orgA, objects.other, pmProperty]));
    check("a second document row cannot point at another property's file", err !== null, err?.message);
    const del = await db.query(`delete from storage.objects where name = $1 returning id`, [objects.other]);
    check("property manager cannot delete another property's file", del.rows.length === 0);
  });
  await asUser(db, users.pmOther, async () => {
    check("the assigned manager can read their property's file", (await n(`select count(*) n from storage.objects where name = $1`, [objects.other])) === 1);
  });
  await asUser(db, users.ownerA, async () => {
    const del = await db.query(`delete from storage.objects where name = $1 returning id`, [objects.orphan]);
    check("the uploader can remove their file whose document row was never written", del.rows.length === 1);
  });

  console.log("\nFunction privileges");
  const anonExec = (await db.query(
    `select n.nspname || '.' || p.proname as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute')`)).rows.map((r) => r.f);
  check("no application function is executable by anonymous users", anonExec.length === 0, anonExec.join(", "));

  console.log("\nDelete guards (history is kept)");
  const westgate = (await db.query(`select id from public.properties where organization_id = $1 and code = 'WMC-PHX'`, [orgA])).rows[0].id;
  const activeLease = (await db.query(`select id from public.leases where organization_id = $1 and status = 'active' limit 1`, [orgA])).rows[0].id;
  const leasedUnit = (await db.query(
    `select lu.unit_id from public.lease_units lu join public.leases l on l.id = lu.lease_id where l.status = 'active' and l.organization_id = $1 limit 1`, [orgA])).rows[0].unit_id;
  const approvedBudget = (await db.query(`select id from public.budgets where organization_id = $1 and status = 'approved' limit 1`, [orgA])).rows[0].id;
  await asUser(db, users.ownerA, async () => {
    for (const [label, sql, id] of [
      ["a property with financial history", `delete from public.properties where id = $1`, westgate],
      ["an active lease", `delete from public.leases where id = $1`, activeLease],
      ["a unit on an active lease", `delete from public.units where id = $1`, leasedUnit],
      ["an approved budget", `delete from public.budgets where id = $1`, approvedBudget],
    ]) {
      const err = await expectError(() => db.query(sql, [id]));
      check(`${label} cannot be deleted (history would be lost)`, err !== null && err.code === "23503", err?.message);
    }
  });
  const recordsBefore = await n(`select count(*) n from public.financial_records where property_id = $1`, [westgate]);
  check("the refused delete left the property's ledger intact", recordsBefore > 0);
  await db.exec(`begin`);
  await db.exec(`set local app.allow_history_purge = 'on'`);
  await db.query(`delete from public.properties where code = 'MT-1'`);
  const purged = await expectError(() => db.query(`delete from public.leases where id = $1`, [activeLease]));
  check("an administrator purge (explicit session setting) can remove history", purged === null, purged?.message);
  await db.exec(`rollback`);
  check("the purge test was rolled back", (await n(`select count(*) n from public.leases where id = $1`, [activeLease])) === 1);

  console.log("\nTransactional writes");
  const lp = (await db.query(
    `select l.property_id, l.tenant_id, lu.unit_id from public.leases l join public.lease_units lu on lu.lease_id = l.id
       join public.properties p on p.id = l.property_id
      where l.status = 'active' and p.property_manager_id = $1 and l.start_date <= '2026-06-01' and l.end_date >= '2026-06-30'
        and exists (select 1 from public.units u where u.property_id = l.property_id and not exists (
          select 1 from public.lease_units lu2 join public.leases l2 on l2.id = lu2.lease_id
           where lu2.unit_id = u.id and l2.status in ('active', 'month_to_month', 'pending')))
      order by l.id limit 1`, [users.pmA])).rows[0];
  const freeUnit = (await db.query(
    `select u.id from public.units u where u.property_id = $1 and not exists (select 1 from public.lease_units lu join public.leases l on l.id = lu.lease_id
       where lu.unit_id = u.id and l.status in ('active', 'month_to_month', 'pending')) limit 1`, [lp.property_id])).rows[0]?.id;
  await asUser(db, users.pmA, async () => {
    const before = await n(`select count(*) n from public.leases`);
    const lease = (p) => JSON.stringify({ organization_id: orgA, property_id: lp.property_id, tenant_id: lp.tenant_id, lease_number: p, lease_type: "gross",
      status: "active", start_date: "2026-01-01", end_date: "2026-12-31", base_rent_monthly: 1000 });
    const err = await expectError(() => db.query(`select public.save_lease(null, $1::jsonb, $2::uuid[])`, [lease("TX-FAIL"), [lp.unit_id]]));
    check("a lease whose space is already let is refused", err !== null, err?.message);
    check("the refused lease left nothing behind (lease and spaces roll back together)", (await n(`select count(*) n from public.leases`)) === before);
    if (freeUnit) {
      const id = (await db.query(`select public.save_lease(null, $1::jsonb, $2::uuid[]) as id`, [lease("TX-OK"), [freeUnit]])).rows[0].id;
      check("save_lease creates a lease with its space", (await n(`select count(*) n from public.lease_units where lease_id = $1`, [id])) === 1);
      await db.query(`update public.leases set status = 'draft' where id = $1`, [id]);
      await db.query(`delete from public.leases where id = $1`, [id]);
    } else {
      check("a vacant unit exists for the save_lease test", false);
    }
    const otherLease = JSON.stringify({ organization_id: orgA, property_id: otherProperty, tenant_id: lp.tenant_id, lease_number: "TX-OTHER", lease_type: "gross",
      status: "draft", start_date: "2030-01-01", end_date: "2030-12-31", base_rent_monthly: 1 });
    const err2 = await expectError(() => db.query(`select public.save_lease(null, $1::jsonb, $2::uuid[])`, [otherLease, [lp.unit_id]]));
    check("save_lease still enforces property access (RLS applies inside)", err2 !== null, err2?.message);

    const acct = (await db.query(`select id from public.gl_accounts where organization_id = $1 and is_noi limit 1`, [orgA])).rows[0].id;
    const bBefore = await n(`select count(*) n from public.budgets`);
    const bad = JSON.stringify([{ gl_account_id: acct, period: "2031-01-01", amount: 100 }, { gl_account_id: randomUUID(), period: "2031-02-01", amount: 100 }]);
    const err3 = await expectError(() => db.query(`select public.create_budget($1::jsonb, $2::jsonb)`,
      [JSON.stringify({ organization_id: orgA, property_id: pmProperty, fiscal_year: 2031, version_name: "Tx test" }), bad]));
    check("a budget with an invalid line is refused", err3 !== null, err3?.message);
    check("the refused budget left no header behind", (await n(`select count(*) n from public.budgets`)) === bBefore);
    const good = JSON.stringify([{ gl_account_id: acct, period: "2031-01-01", amount: 100.25 }, { gl_account_id: acct, period: "2031-02-01", amount: 200.5 }]);
    const bid = (await db.query(`select public.create_budget($1::jsonb, $2::jsonb) as id`,
      [JSON.stringify({ organization_id: orgA, property_id: pmProperty, fiscal_year: 2031, version_name: "Tx test" }), good])).rows[0].id;
    check("create_budget writes the header and lines together", (await n(`select count(*) n from public.budget_lines where budget_id = $1`, [bid])) === 2);
    await db.query(`select public.save_budget_lines($1, $2::jsonb, $3::jsonb)`,
      [bid, JSON.stringify([{ gl_account_id: acct, period: "2031-01-01", amount: 150 }]), JSON.stringify([{ gl_account_id: acct, period: "2031-02-01" }])]);
    const lines = (await db.query(`select period::text, amount from public.budget_lines where budget_id = $1`, [bid])).rows;
    check("save_budget_lines applies upserts and removals together", lines.length === 1 && cents(lines[0].amount) === 15000, JSON.stringify(lines));
    await db.query(`delete from public.budgets where id = $1`, [bid]);

    const vid = (await db.query(`select public.save_vendor(null, $1::jsonb, $2::uuid[]) as id`,
      [JSON.stringify({ organization_id: orgA, name: "Tx Vendor (fictional)", category: "General", status: "active" }), [pmProperty]])).rows[0].id;
    check("save_vendor creates a vendor with its properties", (await n(`select count(*) n from public.vendor_properties where vendor_id = $1`, [vid])) === 1);
  });

  // A statement upload records its document and statement together.
  await asUser(db, users.ownerA, async () => {
    const path0 = `${orgA}/statements/${randomUUID()}.csv`;
    const docBefore = await n(`select count(*) n from public.documents`);
    const doc = { organization_id: orgA, storage_bucket: "documents", storage_path: path0, file_name: "t.csv", mime_type: "text/csv", size_bytes: 10,
      checksum_sha256: "e".repeat(64), property_id: pmProperty };
    const stmt = { organization_id: orgA, property_id: otherProperty, statement_type: "monthly", period_start: "2031-01-01", period_end: "2031-01-31", basis: "actual", asset_class: "office" };
    const err = await expectError(() => db.query(`select public.register_uploaded_statement($1::jsonb, $2::jsonb)`, [JSON.stringify(doc), JSON.stringify(stmt)]));
    check("a statement and document for different properties are refused", err !== null, err?.message);
    check("nothing was recorded for the refused upload", (await n(`select count(*) n from public.documents`)) === docBefore);
    const sid = (await db.query(`select public.register_uploaded_statement($1::jsonb, $2::jsonb) as id`,
      [JSON.stringify(doc), JSON.stringify({ ...stmt, property_id: pmProperty })])).rows[0].id;
    check("register_uploaded_statement records the document and statement", (await n(`select count(*) n from public.operating_statements where id = $1 and document_id is not null`, [sid])) === 1);
    const lines = JSON.stringify([{ line_order: 1, line_label: "Rent", source_label: "Rent", source_amount: 10, section: "revenue", row_type: "line",
      actual_amount: 10, mapping_status: "needs_review" }]);
    const nLines = (await db.query(`select public.replace_statement_lines($1, $2::jsonb, $3::jsonb) as n`, [sid, lines, JSON.stringify({ model: "test", meta: {} })])).rows[0].n;
    const st = (await db.query(`select status, extraction_model from public.operating_statements where id = $1`, [sid])).rows[0];
    check("replace_statement_lines stores the lines and marks the statement processed", nLines === 1 && st.status === "processed" && st.extraction_model === "test", JSON.stringify(st));
    const badLines = JSON.stringify([{ line_order: 1, line_label: "Rent", source_label: "Rent", section: "revenue", row_type: "line", gl_account_id: randomUUID() }]);
    const err2 = await expectError(() => db.query(`select public.replace_statement_lines($1, $2::jsonb, $3::jsonb)`, [sid, badLines, "{}"]));
    check("a failed re-extraction keeps the previous lines", err2 !== null && (await n(`select count(*) n from public.operating_statement_lines where statement_id = $1`, [sid])) === 1);
    const p = (await db.query(`select public.delete_uploaded_statement($1) as p`, [sid])).rows[0].p;
    check("delete_uploaded_statement removes the statement and its lines and returns the document to remove",
      p.storage_path === path0 && (await n(`select count(*) n from public.operating_statements where id = $1`, [sid])) === 0
      && (await n(`select count(*) n from public.operating_statement_lines where statement_id = $1`, [sid])) === 0);
    await db.query(`delete from public.documents where id = $1`, [p.document_id]);
    check("the document row is removed after its file", (await n(`select count(*) n from public.documents where storage_path = $1`, [path0])) === 0);
    const approvedSt = (await db.query(`select id from public.operating_statements where status = 'approved' limit 1`)).rows[0].id;
    const err3 = await expectError(() => db.query(`select public.delete_uploaded_statement($1)`, [approvedSt]));
    check("an approved statement cannot be deleted through delete_uploaded_statement", err3 !== null, err3?.message);
  });
  await asUser(db, users.ownerB, async () => {
    const st = (await db.query(`select count(*) n from public.operating_statements`)).rows[0].n;
    check("organization B still sees none of organization A's statements", Number(st) === 0);
  });
  void orgB; void roleId;
}

function finish() {
  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
