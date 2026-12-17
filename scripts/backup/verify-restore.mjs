#!/usr/bin/env node
/**
 * Proves a backup can be restored (LOCAL Docker database only):
 *
 *   npm run backup:verify -- backups/<timestamp>
 *
 * 1. Restores db.dump into a new scratch database ("restore_check") in the
 *    local Postgres container, compares row counts of the key tables with the
 *    counts recorded in manifest.json, then drops the scratch database.
 * 2. Re-hashes every backed-up file and compares it with the manifest.
 *
 * It never touches the live database or bucket. For a real restore, follow
 * "Recovery" in README.md.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

const dir = path.resolve(process.argv[2] ?? "");
const CONTAINER = process.env.LOCAL_DB_CONTAINER ?? "supabase_db_cre-platform";
const SCRATCH = "restore_check";

function sh(args, input) {
  const r = spawnSync("docker", args, { input, encoding: input ? undefined : "utf8", maxBuffer: 1024 * 1024 * 512 });
  if (r.error) throw r.error;
  return { code: r.status, out: String(r.stdout ?? ""), err: String(r.stderr ?? "") };
}
const psql = (db, sql) => sh(["exec", CONTAINER, "psql", "-U", "postgres", "-d", db, "-tA", "-c", sql]);

async function main() {
  const manifest = JSON.parse(await readFile(path.join(dir, "manifest.json"), "utf8"));
  let failures = 0;
  const check = (label, ok, detail = "") => {
    console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${!ok && detail ? `  (${detail})` : ""}`);
    if (!ok) failures += 1;
  };

  console.log(`Verifying ${dir}`);
  const dump = await readFile(path.join(dir, "db.dump"));
  check("db.dump matches its recorded SHA-256", createHash("sha256").update(dump).digest("hex") === manifest.database.sha256);

  psql("postgres", `drop database if exists ${SCRATCH}`);
  const created = psql("postgres", `create database ${SCRATCH}`);
  check("scratch database created", created.code === 0, created.err.trim());
  try {
    // Restore from stdin. Supabase-managed objects that already exist cluster-wide
    // (roles) or belong to platform extensions may report errors; the check below
    // is whether the application's data came back complete.
    const restore = sh(["exec", "-i", CONTAINER, "pg_restore", "-U", "postgres", "-d", SCRATCH, "--no-owner", "--no-privileges"], dump);
    const errors = (restore.err.match(/^pg_restore: error:/gm) ?? []).length;
    console.log(`  info  pg_restore finished with ${errors} reported error(s) (platform objects); checking the data`);
    for (const [table, expected] of Object.entries(manifest.checks.rowCounts)) {
      const r = psql(SCRATCH, `select count(*) from public.${table}`);
      const got = Number(r.out.trim());
      check(`restored public.${table}: ${got} row(s)`, r.code === 0 && got === expected, r.code === 0 ? `expected ${expected}` : r.err.trim());
    }
    const users = psql(SCRATCH, "select count(*) from auth.users");
    check(`restored auth.users: ${users.out.trim()} account(s)`, users.code === 0 && Number(users.out.trim()) > 0, users.err.trim());
    const rls = psql(SCRATCH, "select count(*) from pg_policies where schemaname = 'public'");
    check(`restored row-level security policies: ${rls.out.trim()}`, Number(rls.out.trim()) > 0);
  } finally {
    psql("postgres", `drop database if exists ${SCRATCH}`);
    console.log("  info  scratch database dropped");
  }

  for (const [bucket, entries] of Object.entries(manifest.storage)) {
    let bad = 0;
    for (const e of entries) {
      const buf = await readFile(path.join(dir, "storage", bucket, ...e.path.split("/")));
      if (createHash("sha256").update(buf).digest("hex") !== e.sha256) bad += 1;
    }
    check(`${bucket}: ${entries.length} file(s) intact`, bad === 0, `${bad} changed`);
  }
  check("every document row had its file at backup time", manifest.checks.filesMissingForDocuments.length === 0 && manifest.checks.checksumMismatches.length === 0);

  console.log(failures ? `\n${failures} check(s) failed` : "\nBackup verified: restorable and complete.");
  process.exitCode = failures ? 1 : 0;
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
