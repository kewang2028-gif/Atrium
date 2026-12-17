#!/usr/bin/env node
/**
 * Runs the Next.js CLI with its WebAssembly compiler available.
 *
 * Windows Smart App Control blocks Next.js's native compiler
 * (@next/swc-win32-x64-msvc) on the development machine. Next.js then falls
 * back to WebAssembly, but in 16.5 it cannot find an installed
 * @next/swc-wasm-nodejs on Windows (it resolves the package name as a file
 * path) and its download fallback cannot start npm. NEXT_TEST_WASM_DIR points
 * it at the installed package instead. Where the native compiler loads, it is
 * used and this variable has no effect.
 *
 * WebAssembly bindings do not support Turbopack, so the dev and build scripts
 * pass --webpack. Usage: node scripts/next.mjs dev --webpack
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const wasmDir = path.dirname(require.resolve("@next/swc-wasm-nodejs/package.json"));
const nextBin = require.resolve("next/dist/bin/next");

const child = spawn(process.execPath, [nextBin, ...process.argv.slice(2)], {
  stdio: "inherit",
  env: { ...process.env, NEXT_TEST_WASM_DIR: process.env.NEXT_TEST_WASM_DIR ?? wasmDir },
});

for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code, signal) => process.exit(signal ? 1 : (code ?? 0)));
