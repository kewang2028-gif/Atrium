import { expect, test as setup } from "@playwright/test";
import { authFile, type DemoRole, demoUser, signIn } from "./support";

// Signs each role in once and saves the session for the other tests.
const roles: DemoRole[] = ["owner", "property_manager", "viewer", "analyst"];

for (const role of roles) {
  setup(`sign in as ${role}`, async ({ page }) => {
    await signIn(page, demoUser(role).email);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("button", { name: `Account menu for ${demoUser(role).fullName}` })).toBeVisible();
    await page.context().storageState({ path: authFile(role) });
  });
}
