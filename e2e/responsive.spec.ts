import { expect, test } from "@playwright/test";
import { authFile, watchErrors } from "./support";

// Runs in the "mobile" project (Pixel 7 viewport, touch).
test.use({ storageState: authFile("owner") });

const PAGES = ["/", "/asset-management", "/portfolio-management", "/property-management?tab=leases", "/ai-analysis", "/settings"];

for (const url of PAGES) {
  test(`no page-level horizontal scrolling: ${url}`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(url);
    await expect(page.locator("main")).toBeVisible();
    // Wide tables scroll inside their own container; the page itself must not.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    errors.expectNone();
  });
}

test("navigation opens from the menu button on small screens", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("complementary", { name: "Sidebar" })).toBeHidden();
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("link", { name: "Property Management" }).click();
  await expect(page).toHaveURL(/\/property-management/);
});
