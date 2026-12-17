import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { authFile, gotoReady, watchErrors } from "./support";

/**
 * Upload -> extract -> validate -> delete, with the fictional fixture that
 * contains deliberate errors. Requires STATEMENT_FIXTURE_REPLAY=1 in the
 * server's environment (.env.local): the fixture's recorded ground truth is
 * replayed and the Claude API is NOT called. The test deletes its upload, so
 * it leaves nothing behind; it does not approve (approval posts actuals).
 */
test.use({ storageState: authFile("owner") });

const FILE_NAME = "copperline-lofts-2026-11-with-errors.csv";
const FIXTURE = path.join(__dirname, "..", "tests", "fixtures", "statements", FILE_NAME);
// First visits compile on the dev server; allow for that on navigations.
const NAV = { timeout: 90_000 };

async function deleteOpenStatement(page: Page) {
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  await expect(dialog.getByText("Delete this upload?")).toBeVisible();
  await dialog.getByRole("button", { name: "Delete" }).click();
  await page.waitForURL(/\/ai-analysis(\?.*)?$/, NAV);
}

/** A failed earlier run may have left this upload; the same file cannot be uploaded twice. */
async function removeLeftovers(page: Page) {
  for (let i = 0; i < 3; i += 1) {
    const row = page.getByRole("table", { name: "Uploaded operating statements" }).getByRole("row").filter({ hasText: FILE_NAME });
    if ((await row.count()) === 0) return;
    await row.first().getByRole("link").last().click();
    await page.waitForURL(/\/ai-analysis\/[0-9a-f-]{36}/, NAV);
    await deleteOpenStatement(page);
  }
}

test("upload a statement, extract it, see validation issues, delete it", async ({ page }) => {
  const errors = watchErrors(page);
  await gotoReady(page, "/ai-analysis");
  await expect(page.getByText(/Test mode is on \(STATEMENT_FIXTURE_REPLAY\)/)).toBeVisible();
  await removeLeftovers(page);

  await page.locator('select[name="property_id"]').selectOption({ label: "Copperline Lofts (CPL-BNA)" });
  await page.locator('select[name="statement_type"]').selectOption("monthly");
  await page.locator('input[name="period"]').fill("2026-11");
  await page.locator('select[name="basis"]').selectOption("actual");
  await page.locator('input[name="file"]').setInputFiles(FIXTURE);
  await page.getByRole("button", { name: "Upload statement" }).click();
  await page.waitForURL(/\/ai-analysis\/[0-9a-f-]{36}/, NAV);
  const statementUrl = page.url();

  await page.getByRole("button", { name: "Extract with Claude" }).click();
  await expect(page.getByText("fixture-replay (test data, not AI)").first()).toBeVisible(NAV);
  // Deliberate errors in the fixture are reported, not silently fixed.
  await expect(page.getByText(/line\(s\) have no amount/).first()).toBeVisible();
  // Blocking issues prevent approval: nothing can be posted until a person resolves them.
  await expect(page.getByRole("region", { name: "Approve and save" }).getByText(/Resolve the \d+ blocking validation issue\(s\) above before approving\./)).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve and save" })).toHaveCount(0);

  await deleteOpenStatement(page);
  await page.goto(statementUrl);
  await expect(page.getByText("Page not found")).toBeVisible();
  errors.expectNone();
});
