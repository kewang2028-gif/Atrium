import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { DEMO_PASSWORD, DEMO_USERS, signIn, watchErrors } from "./support";

// Accounts these tests change are not the ones whose saved sessions other tests use.
const jordan = DEMO_USERS.find((u) => u.fullName === "Jordan Okafor")!; // asset_manager: change password
const priya = DEMO_USERS.find((u) => u.fullName === "Priya Raman")!; // portfolio_manager: reset by email
const MAILPIT = process.env.E2E_MAILPIT_URL ?? "http://127.0.0.1:54324";

/** A throwaway password that meets the policy (12+ characters, upper, lower, digit). */
const tempPassword = () => `E2e-${randomBytes(6).toString("hex")}-Xy9`;

test.describe("authentication", () => {
  test("protected pages redirect to sign-in and keep the destination", async ({ page }) => {
    await page.goto("/property-management?tab=leases");
    await expect(page).toHaveURL(/\/login\?next=/);
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  });

  test("the health endpoint is public and reports the database", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    expect(await res.json()).toMatchObject({ status: "ok", supabase: "ok" });
    expect(res.headers()["cache-control"]).toContain("no-store");
  });

  test("security headers are sent on pages", async ({ request }) => {
    const res = await request.get("/login");
    const h = res.headers();
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["x-powered-by"]).toBeUndefined();
  });

  test("a wrong password is refused without saying which part was wrong", async ({ page }) => {
    await signIn(page, jordan.email, "Not-the-password-1");
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
    const text = (await page.getByRole("alert").textContent()) ?? "";
    expect(text.toLowerCase()).not.toContain("no user");
  });

  test("sign in, then sign out", async ({ page }) => {
    const errors = watchErrors(page);
    await signIn(page, jordan.email);
    await expect(page).toHaveURL(/\/$/);
    await page.getByRole("button", { name: `Account menu for ${jordan.fullName}` }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);
    errors.expectNone();
  });

  test("change password: policy, wrong current password, success, and restore", async ({ page }) => {
    await signIn(page, jordan.email);
    await expect(page).toHaveURL(/\/$/);
    await page.goto("/settings");
    const form = page.getByRole("form", { name: "Change password" });

    await form.getByLabel("Current password").fill(DEMO_PASSWORD);
    await form.getByLabel("New password", { exact: true }).fill("short");
    await form.getByLabel("Confirm new password").fill("short");
    await form.getByRole("button", { name: "Change password" }).click();
    await expect(form.getByText("Check the highlighted fields.")).toBeVisible();

    const temp = tempPassword();
    await form.getByLabel("Current password").fill("Wrong-password-123");
    await form.getByLabel("New password", { exact: true }).fill(temp);
    await form.getByLabel("Confirm new password").fill(temp);
    await form.getByRole("button", { name: "Change password" }).click();
    await expect(form.getByText("The current password is incorrect.")).toBeVisible();

    await form.getByLabel("Current password").fill(DEMO_PASSWORD);
    await form.getByLabel("New password", { exact: true }).fill(temp);
    await form.getByLabel("Confirm new password").fill(temp);
    await form.getByRole("button", { name: "Change password" }).click();
    await expect(form.getByText("Password changed. Your other sessions were signed out.")).toBeVisible();

    // The old password no longer works; the new one does.
    const other = await page.context().browser()!.newContext();
    const p2 = await other.newPage();
    await signIn(p2, jordan.email);
    await expect(p2.getByRole("alert")).toBeVisible();
    await signIn(p2, jordan.email, temp);
    await expect(p2).toHaveURL(/\/$/);
    await other.close();

    // Restore the demo password. Reload first: the success message from the
    // first change would otherwise satisfy the assertion before this request
    // finishes, and the test could end with the temporary password in place.
    await page.goto("/settings");
    await form.getByLabel("Current password").fill(temp);
    await form.getByLabel("New password", { exact: true }).fill(DEMO_PASSWORD);
    await form.getByLabel("Confirm new password").fill(DEMO_PASSWORD);
    await form.getByRole("button", { name: "Change password" }).click();
    await expect(form.getByText("Password changed. Your other sessions were signed out.")).toBeVisible();

    // Prove the restore took effect.
    const check = await page.context().browser()!.newContext();
    const p3 = await check.newPage();
    await signIn(p3, jordan.email);
    await expect(p3).toHaveURL(/\/$/);
    await check.close();
  });

  test("password reset by email (local Mailpit), then restore", async ({ page, request }) => {
    const since = Date.now();
    await page.goto("/login/forgot");
    await page.getByLabel("Email").fill(priya.email);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByText(/a reset link is on its way/)).toBeVisible();

    // Find the newest reset email for this address in the local mail catcher.
    let link: string | null = null;
    await expect.poll(async () => {
      const list = await (await request.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${priya.email}`)}`)).json();
      const msg = (list.messages ?? []).find((m: { Created: string }) => Date.parse(m.Created) >= since - 5_000);
      if (!msg) return null;
      const full = await (await request.get(`${MAILPIT}/api/v1/message/${msg.ID}`)).json();
      link = ((full.Text as string).match(/https?:\/\/\S+verify\?\S+/) ?? [null])[0];
      return link;
    }, { timeout: 30_000 }).not.toBeNull();

    await page.goto(link!);
    await expect(page).toHaveURL(/\/auth\/update-password/);
    const temp = tempPassword();
    await page.getByLabel("New password", { exact: true }).fill(temp);
    await page.getByLabel("Confirm new password").fill(temp);
    await page.getByRole("button", { name: "Save new password" }).click();
    await expect(page).toHaveURL(/\/\?password=updated/);

    // A used link cannot be used again.
    const ctx = await page.context().browser()!.newContext();
    const p2 = await ctx.newPage();
    await p2.goto(link!);
    await expect(p2).toHaveURL(/\/login\/forgot\?link=expired/);
    await ctx.close();

    // Restore the demo password from the signed-in session.
    await page.goto("/settings");
    const form = page.getByRole("form", { name: "Change password" });
    await form.getByLabel("Current password").fill(temp);
    await form.getByLabel("New password", { exact: true }).fill(DEMO_PASSWORD);
    await form.getByLabel("Confirm new password").fill(DEMO_PASSWORD);
    await form.getByRole("button", { name: "Change password" }).click();
    await expect(form.getByText("Password changed. Your other sessions were signed out.")).toBeVisible();

    const check = await page.context().browser()!.newContext();
    const p3 = await check.newPage();
    await signIn(p3, priya.email);
    await expect(p3).toHaveURL(/\/$/);
    await check.close();
  });
});
