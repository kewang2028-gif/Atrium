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

/** A fictional CSV of about `mb` megabytes, unique per run so it is never a duplicate. */
function bigCsv(mb: number): Buffer {
  const lines = [`Fictional large test statement ${Date.now()},,`, "Account,Description,Amount"];
  let size = 0;
  for (let i = 0; size < mb * 1024 * 1024; i += 1) {
    const line = `${4000 + (i % 900)},Fictional test line ${i} for upload size check,${(i % 97) * 13.25}`;
    lines.push(line);
    size += line.length + 1;
  }
  return Buffer.from(lines.join("\n"), "utf8");
}

async function fillUploadForm(page: Page) {
  await page.locator('select[name="property_id"]').selectOption({ label: "Copperline Lofts (CPL-BNA)" });
  await page.locator('select[name="statement_type"]').selectOption("monthly");
  await page.locator('input[name="period"]').fill("2026-10");
  await page.locator('select[name="basis"]').selectOption("actual");
}

test("a file larger than hosting request limits goes straight to storage, downloads intact, and is deleted", async ({ page }) => {
  const errors = watchErrors(page);
  const name = `fictional-large-upload-${Date.now()}.csv`;
  const body = bigCsv(6); // above Vercel's 4.5 MB request and response limits
  const appOrigin = new URL(test.info().project.use.baseURL ?? "http://localhost:3100").origin;

  // Record the size of every request the page sends to the app server.
  let largestToApp = 0;
  let storageUpload = false;
  page.on("request", (req) => {
    const size = req.postDataBuffer()?.length ?? 0;
    if (req.url().startsWith(appOrigin)) largestToApp = Math.max(largestToApp, size);
    if (/\/storage\/v1\/object\/documents\//.test(req.url()) && req.method() === "POST") storageUpload = true;
  });

  await gotoReady(page, "/ai-analysis");
  await fillUploadForm(page);
  await page.locator('input[name="file"]').setInputFiles({ name, mimeType: "text/csv", buffer: body });
  await page.getByRole("button", { name: "Upload statement" }).click();
  await page.waitForURL(/\/ai-analysis\/[0-9a-f-]{36}/, NAV);

  expect(storageUpload, "the file was uploaded to Supabase Storage").toBe(true);
  expect(largestToApp, "no request to the app server carried the file").toBeLessThan(64 * 1024);

  // The original file downloads intact through a short-lived storage link.
  const href = await page.getByRole("link", { name: "Original file" }).getAttribute("href");
  expect(href).toMatch(/^\/api\/documents\/[0-9a-f-]{36}$/);
  const api = page.context().request; // shares the signed-in session
  const hop = await api.get(href!, { maxRedirects: 0 });
  expect(hop.status()).toBe(303);
  expect(hop.headers()["location"]).toMatch(/\/storage\/v1\/object\/sign\/documents\//);
  const file = await api.get(hop.headers()["location"]!);
  expect(file.status()).toBe(200);
  expect(file.headers()["content-disposition"] ?? "").toContain("attachment");
  expect((await file.body()).equals(body)).toBe(true);

  await deleteOpenStatement(page);
  errors.expectNone();
});

test("a file over the 8 MB limit is refused before anything is uploaded", async ({ page }) => {
  let storageUpload = false;
  page.on("request", (req) => {
    if (/\/storage\/v1\/object\/documents\//.test(req.url()) && req.method() === "POST") storageUpload = true;
  });
  await gotoReady(page, "/ai-analysis");
  await fillUploadForm(page);
  await page.locator('input[name="file"]').setInputFiles({ name: "fictional-too-large.csv", mimeType: "text/csv", buffer: bigCsv(9) });
  await page.getByRole("button", { name: "Upload statement" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "The file is too large. The limit is 8 MB." })).toBeVisible();
  expect(storageUpload).toBe(false);
  await expect(page).toHaveURL(/\/ai-analysis$/);
});
