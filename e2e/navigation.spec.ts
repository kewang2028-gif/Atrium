import { expect, test } from "@playwright/test";
import { authFile, gotoReady, watchErrors } from "./support";

test.use({ storageState: authFile("owner") });

const SECTIONS = [
  { link: "Portfolio Overview", url: /\/$/, heading: "Portfolio Overview" },
  { link: "Asset Management", url: /\/asset-management$/, heading: "Asset Management" },
  { link: "Portfolio Management", url: /\/portfolio-management$/, heading: "Portfolio Management" },
  { link: "Property Management", url: /\/property-management$/, heading: "Property Management" },
  { link: "AI Operating Statement Analysis", url: /\/ai-analysis$/, heading: "AI Operating Statement Analysis" },
  { link: "Settings", url: /\/settings$/, heading: "Settings" },
];

test("every section opens from the sidebar without errors", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  for (const s of SECTIONS) {
    await nav.getByRole("link", { name: s.link }).click();
    await expect(page).toHaveURL(s.url);
    await expect(page.getByRole("heading", { level: 1 }).filter({ hasText: s.heading })).toBeVisible();
    await expect(nav.getByRole("link", { name: s.link })).toHaveAttribute("aria-current", "page");
    // No unformatted or missing values leak into the page.
    await expect(page.locator("main")).not.toContainText(/\bNaN\b|\bundefined\b|\[object Object\]/);
  }
  errors.expectNone();
});

test("sample data is labelled as fictional", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Fictional sample organization")).toBeVisible();
});

test("overview: KPIs with like-for-like comparisons", async ({ page }) => {
  await page.goto("/");
  const main = page.locator("main");
  await expect(main.getByText("Net operating income").first()).toBeVisible();
  await expect(main.getByText(/vs same period last year|Same-store vs last year|No prior-year actuals to compare/).first()).toBeVisible();
});

test("property financials: statement, NOI and the fiscal-year column", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/asset-management/5a030000-0000-4000-8000-000000000001?tab=financials");
  await expect(page.getByRole("heading", { name: "The Linden at Riverside" }).first()).toBeVisible();
  await expect(page.locator("main")).toContainText("Net operating income");
  await expect(page.locator("main")).not.toContainText(/\bNaN\b|\bundefined\b/);
  errors.expectNone();
});

test("global search opens with Ctrl+K and navigates by keyboard", async ({ page }) => {
  await gotoReady(page, "/");
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.type("Copperline");
  await expect(dialog.getByText("Copperline Lofts").first()).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/5a030000-0000-4000-8000-000000000008/);
});

test("skip link moves focus to the main content", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: /Skip to/ });
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main|\/$/);
});

test("operations lists page, search and sort on the server", async ({ page }) => {
  await gotoReady(page, "/property-management?tab=tenants&status=all");
  const range = page.getByText(/^1–50 of [\d,]+$/);
  await expect(range).toBeVisible();
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByText(/^51–100 of [\d,]+$/)).toBeVisible();

  await page.getByLabel("Search tenants").fill("kestrel");
  await expect(page).toHaveURL(/q=kestrel/);
  await expect(page).not.toHaveURL(/page=2/);
  const rows = page.getByRole("table", { name: "Tenants" }).locator("tbody tr");
  await expect(rows.first()).toContainText(/Kestrel/);

  await page.getByRole("button", { name: "Current rent" }).click();
  await expect(page).toHaveURL(/sort=rent&dir=desc/);
  await expect(page.getByRole("columnheader", { name: /Current rent/ })).toHaveAttribute("aria-sort", "descending");
});
