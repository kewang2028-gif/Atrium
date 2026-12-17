#!/usr/bin/env node
/**
 * Independent backup: database dump + every stored document, with a manifest.
 *
 *   npm run backup -- --local                 local Supabase (Docker)
 *   npm run backup                            hosted project (see below)
 *   npm run backup -- --out D:\secure\backups choose the destination
 *
 * Output: <out>/<UTC timestamp>/
 *   db.dump            pg_dump custom format (schemas, data, functions, policies)
 *   storage/<bucket>/… every object, byte for byte
 *   manifest.json      sizes and SHA-256 of every file, row counts, and a check of
 *                      each `documents` row's recorded checksum against its file
 *
 * Hosted project: set SUPABASE_DB_URL (the direct or session-pooler connection
 * string from the Supabase dashboard), NEXT_PUBLIC_SUPABASE_URL and a server
 * key (SUPABASE_SECRET_KEY, or the legacy SUPABASE_SERVICE_ROLE_KEY) in the
 * environment of the machine that runs this, and have pg_dump 17 on PATH.
 * These are for the backup machine only: the application never reads them.
 * Never commit them.
 *
 * Backups contain financial data and tenant contact details: keep them on
 * encrypted, access-controlled storage. The default output folder (./backups)
 * is ignored by Git.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const args = process.argv.slice(2);
const local = args.includes("--local");
const outArg = args.indexOf("--out");
const outRoot = path.resolve(outArg >= 0 ? args[outArg + 1] : "backups");
const BUCKETS = ["documents"];
const LOCAL_DB_CONTAINER = process.env.LOCAL_DB_CONTAINER ?? "supabase_db_cre-platform";

function need(name) {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set. See the header of scripts/backup/backup.mjs.`);
  return v;
}

/** Runs a command, streaming stdout to a file. */
function runToFile(cmd, cmdArgs, file, env) {
  return new Promise((resolve, reject) => {
    const out = createWriteStream(file);
    const child = spawn(cmd, cmdArgs, { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ...env } });
    let err = "";
    child.stdout.pipe(out);
    child.stderr.on("data", (d) => (err += d));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? out.close(() => resolve()) : reject(new Error(`${cmd} exited ${code}: ${err.trim()}`))));
  });
}

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

async function listAll(storage, bucket, prefix = "") {
  const files = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await storage.from(bucket).list(prefix, { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error(`Listing ${bucket}/${prefix}: ${error.message}`);
    for (const entry of data) {
      const full = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.id === null) files.push(...(await listAll(storage, bucket, full))); // folder
      else files.push(full);
    }
    if (data.length < 1000) break;
  }
  return files;
}

async function main() {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = path.join(outRoot, stamp);
  await mkdir(dir, { recursive: true });
  const manifest = { createdAt: new Date().toISOString(), source: local ? "local" : "hosted", database: {}, storage: {}, checks: {} };

  // 1. Database
  const dumpFile = path.join(dir, "db.dump");
  if (local) {
    await runToFile("docker", ["exec", LOCAL_DB_CONTAINER, "pg_dump", "-U", "postgres", "-Fc", "--no-comments", "postgres"], dumpFile);
  } else {
    await runToFile("pg_dump", ["-Fc", "--no-comments", "--dbname", need("SUPABASE_DB_URL")], dumpFile);
  }
  const dump = await readFile(dumpFile);
  manifest.database = { file: "db.dump", format: "pg_dump custom", bytes: dump.length, sha256: sha256(dump) };

  // 2. Storage (service role: reads every organization's files; server-side only)
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? (local ? "http://127.0.0.1:54321" : need("NEXT_PUBLIC_SUPABASE_URL"));
  const serverKey = process.env.SUPABASE_SECRET_KEY ?? need("SUPABASE_SERVICE_ROLE_KEY");
  const admin = createClient(url, serverKey, { auth: { persistSession: false, autoRefreshToken: false } });
  for (const bucket of BUCKETS) {
    const paths = await listAll(admin.storage, bucket);
    const entries = [];
    for (const p of paths) {
      const { data, error } = await admin.storage.from(bucket).download(p);
      if (error) throw new Error(`Downloading ${bucket}/${p}: ${error.message}`);
      const buf = Buffer.from(await data.arrayBuffer());
      const target = path.join(dir, "storage", bucket, ...p.split("/"));
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, buf);
      entries.push({ path: p, bytes: buf.length, sha256: sha256(buf) });
    }
    manifest.storage[bucket] = entries;
  }

  // 3. Cross-checks against the database's own records
  const { data: docs, error: docErr } = await admin.from("documents").select("storage_bucket, storage_path, checksum_sha256");
  if (docErr) throw new Error(`Reading documents: ${docErr.message}`);
  const byPath = new Map(Object.entries(manifest.storage).flatMap(([b, list]) => list.map((e) => [`${b}/${e.path}`, e])));
  const missing = docs.filter((d) => !byPath.has(`${d.storage_bucket}/${d.storage_path}`)).map((d) => d.storage_path);
  const mismatched = docs.filter((d) => d.checksum_sha256 && byPath.get(`${d.storage_bucket}/${d.storage_path}`)?.sha256 !== d.checksum_sha256 && byPath.has(`${d.storage_bucket}/${d.storage_path}`)).map((d) => d.storage_path);
  const counts = {};
  for (const t of ["organizations", "properties", "units", "tenants", "leases", "financial_records", "budgets", "budget_lines", "documents", "operating_statements", "audit_log"]) {
    const { count, error } = await admin.from(t).select("*", { count: "exact", head: true });
    if (error) throw new Error(`Counting ${t}: ${error.message}`);
    counts[t] = count;
  }
  manifest.checks = { documentRows: docs.length, filesMissingForDocuments: missing, checksumMismatches: mismatched, rowCounts: counts };
  await writeFile(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));

  const files = Object.values(manifest.storage).reduce((n, l) => n + l.length, 0);
  console.log(`Backup written to ${dir}`);
  console.log(`  database: ${(dump.length / 1024 / 1024).toFixed(1)} MB; storage: ${files} file(s); documents rows: ${docs.length}`);
  if (missing.length || mismatched.length) {
    console.error(`  PROBLEM: ${missing.length} document(s) without a file, ${mismatched.length} checksum mismatch(es). See manifest.json.`);
    process.exitCode = 1;
  } else {
    console.log("  every document row has its file, and every checksum matches");
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
