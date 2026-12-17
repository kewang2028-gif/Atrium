import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { f, isCalendarDate, parseForm } from "../../src/lib/actions/fields.ts";
import { describeDbError, type ActionResult } from "../../src/lib/actions/result.ts";

function form(values: Record<string, string | string[]>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) for (const item of Array.isArray(v) ? v : [v]) fd.append(k, item);
  return fd;
}

const isFailure = (v: unknown): v is ActionResult => typeof v === "object" && v !== null && "ok" in v && (v as ActionResult).ok === false;

test("money accepts $ and commas, keeps exactly two decimals, rejects more", () => {
  const s = z.object({ amount: f.money("Rent") });
  assert.deepEqual(parseForm(s, form({ amount: "$12,345.67" })), { amount: 12345.67 });
  const bad = parseForm(s, form({ amount: "10.005" }));
  assert.ok(isFailure(bad));
  assert.match(bad.fieldErrors!.amount!, /at most 2 decimals/);
});

test("money rejects negatives unless explicitly allowed (contra / credit lines)", () => {
  assert.ok(isFailure(parseForm(z.object({ a: f.money("Rent") }), form({ a: "-5" }))));
  assert.deepEqual(parseForm(z.object({ a: f.money("Adjustment", { allowNegative: true }) }), form({ a: "-1,250.50" })), { a: -1250.5 });
});

test("required money and text report a field error instead of defaulting to zero", () => {
  const s = z.object({ name: f.text(80, "Name"), rent: f.money("Rent") });
  const r = parseForm(s, form({ name: "  ", rent: "" }));
  assert.ok(isFailure(r));
  assert.equal(r.fieldErrors!.name, "Name is required.");
  assert.equal(r.fieldErrors!.rent, "Rent is required.");
});

test("optional values become null, never 0 or empty strings", () => {
  const s = z.object({ m: f.optionalMoney(), n: f.optionalNumber("Beds", 0, 20, true), t: f.optionalText(), d: f.optionalDate(), u: f.optionalUuid() });
  assert.deepEqual(parseForm(s, form({ m: "", n: "", t: " ", d: "", u: "none" })), { m: null, n: null, t: null, d: null, u: null });
});

test("whole-number and range rules", () => {
  const s = z.object({ beds: f.optionalNumber("Bedrooms", 0, 20, true) });
  assert.ok(isFailure(parseForm(s, form({ beds: "1.5" }))));
  assert.ok(isFailure(parseForm(s, form({ beds: "21" }))));
  assert.deepEqual(parseForm(s, form({ beds: "3" })), { beds: 3 });
});

test("dates must be real calendar dates", () => {
  assert.equal(isCalendarDate("2026-02-28"), true);
  assert.equal(isCalendarDate("2028-02-29"), true);
  assert.equal(isCalendarDate("2026-02-30"), false);
  assert.equal(isCalendarDate("2026-13-01"), false);
  assert.equal(isCalendarDate("26-01-01"), false);
  assert.ok(isFailure(parseForm(z.object({ d: f.date("Start date") }), form({ d: "2026-04-31" }))));
});

test("month inputs map to the first day of the month", () => {
  assert.deepEqual(parseForm(z.object({ p: f.month() }), form({ p: "2026-07" })), { p: "2026-07-01" });
  assert.ok(isFailure(parseForm(z.object({ p: f.month() }), form({ p: "2026-00" }))));
});

test("repeated fields (multi-select) arrive as arrays; checkboxes as booleans", () => {
  const s = z.object({ ids: z.array(z.string()), on: f.checkbox(), off: f.checkbox() });
  assert.deepEqual(parseForm(s, form({ ids: ["a", "b"], on: "on" })), { ids: ["a", "b"], on: true, off: false });
});

test("database errors are translated into actionable messages", () => {
  assert.match(describeDbError({ code: "23P01", message: "overlapping lease for unit" }, "lease"), /already has an active or pending lease/);
  assert.match(describeDbError({ code: "42501", message: "denied" }), /role does not allow/);
  assert.match(describeDbError({ code: "23505", message: "dup", details: "Key (organization_id, code)=(x, y) already exists." }, "portfolio"), /\(code must be unique\.\)/);
  assert.match(describeDbError({ code: "23503", message: "fk" }, "tenant"), /referenced by other records/);
});
