import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { authFile, gotoReady } from "./support";

/**
 * Automated WCAG 2.1 A/AA checks (axe-core) on every main page. Serious and
 * critical violations fail the test; the rest are attached to the report.
 * Automated checks find roughly a third of accessibility problems; keyboard
 * use is covered in navigation.spec.ts.
 */
test.use({ storageState: authFile("owner") });

const PAGES = [
  "/",
  "/asset-management",
  "/asset-management/5a030000-0000-4000-8000-000000000001?tab=financials",
  "/portfolio-management",
  "/property-management?tab=leases",
  "/property-management?tab=maintenance",
  "/ai-analysis",
  "/settings",
];

// The Next.js development overlay (nextjs-portal) is not part of the application.
const axe = (page: Page) =>
  new AxeBuilder({ page }).exclude("nextjs-portal").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]);

for (const url of PAGES) {
  test(`no serious accessibility violations: ${url}`, async ({ page }, info) => {
    await gotoReady(page, url);
    const results = await axe(page).analyze();
    const blocking = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    await info.attach("axe-violations.json", { body: JSON.stringify(results.violations, null, 2), contentType: "application/json" });
    const summary = blocking.map((v) => `${v.id} (${v.impact}): ${v.help}\n${v.nodes.slice(0, 4).map((n) => `    ${n.html.slice(0, 220)}\n      ${(n.failureSummary ?? "").replace(/\s+/g, " ").slice(0, 220)}`).join("\n")}`);
    expect(summary, summary.join("\n")).toEqual([]);
  });
}

test("login page has no serious accessibility violations", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await gotoReady(page, "/login");
  const results = await axe(page).analyze();
  const blocking = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  const summary = blocking.map((v) => `${v.id}: ${v.help}\n${v.nodes.slice(0, 4).map((n) => `    ${n.html.slice(0, 220)}`).join("\n")}`);
  expect(summary, summary.join("\n")).toEqual([]);
  await ctx.close();
});
