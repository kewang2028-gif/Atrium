import assert from "node:assert/strict";
import { test } from "node:test";
import { paginate, parseListParams } from "../../src/lib/data/list-query.ts";

const rows = Array.from({ length: 120 }, (_, i) => ({
  id: `id-${String(i).padStart(3, "0")}`,
  name: `Tenant ${i % 7}`,
  rent: i % 5 === 0 ? null : i * 10,
}));
const options = {
  search: (r: (typeof rows)[number]) => [r.name],
  sorts: { name: (r: (typeof rows)[number]) => r.name, rent: (r: (typeof rows)[number]) => r.rent },
  defaultSort: { key: "name", direction: "asc" as const },
};

test("parseListParams bounds and validates URL input", () => {
  assert.deepEqual(parseListParams({}), { q: "", page: 1, sort: null, dir: "desc" });
  const p = parseListParams({ q: "x".repeat(500), page: "-4", sort: "rent;drop", dir: "asc" });
  assert.equal(p.q.length, 100);
  assert.equal(p.page, 1);
  assert.equal(p.sort, null);
  assert.equal(p.dir, "asc");
  assert.equal(parseListParams({ page: ["3", "9"] }).page, 3);
  assert.equal(parseListParams({ page: "99999999" }).page, 10_000);
});

test("paginate: pages cover every row exactly once with a stable id tie-break", () => {
  const seen = new Set<string>();
  for (let page = 1; page <= 3; page += 1) {
    const res = paginate(rows, { q: "", page, sort: "name", dir: "asc" }, options);
    assert.equal(res.total, 120);
    assert.equal(res.pageCount, 3);
    for (const r of res.rows) {
      assert.ok(!seen.has(r.id), `duplicate ${r.id}`);
      seen.add(r.id);
    }
  }
  assert.equal(seen.size, 120);
});

test("paginate: nulls sort last in both directions; page past the end clamps", () => {
  const asc = paginate(rows, { q: "", page: 1, sort: "rent", dir: "asc" }, { ...options, pageSize: 200 });
  const desc = paginate(rows, { q: "", page: 1, sort: "rent", dir: "desc" }, { ...options, pageSize: 200 });
  assert.equal(asc.rows.at(-1)!.rent, null);
  assert.equal(desc.rows.at(-1)!.rent, null);
  assert.equal(asc.rows[0]!.rent, 10);
  assert.equal(desc.rows[0]!.rent, 1190);
  const last = paginate(rows, { q: "", page: 50, sort: null, dir: "desc" }, options);
  assert.equal(last.page, 3);
  assert.equal(last.rows.length, 20);
});

test("paginate: search filters before counting; unknown sort falls back to default", () => {
  const res = paginate(rows, { q: "tenant 3", page: 1, sort: "nope", dir: "desc" }, options);
  assert.equal(res.total, rows.filter((r) => r.name === "Tenant 3").length);
  assert.deepEqual(res.sort, { key: "name", direction: "asc" });
  assert.equal(paginate([], { q: "", page: 4, sort: null, dir: "desc" }, options).pageCount, 1);
});
