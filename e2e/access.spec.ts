import { expect, test } from "@playwright/test";
import { authFile, watchErrors } from "./support";

// Fictional seed: Mateo Alvarez manages these four of the nine properties.
const MATEO_PROPERTIES = ["Alder Row Apartments", "Cypress Landing", "The Linden at Riverside", "Westgate Market Center"];
const COPPERLINE_ID = "5a030000-0000-4000-8000-000000000008"; // managed by Hannah Brooks
const LINDEN_ID = "5a030000-0000-4000-8000-000000000001"; // managed by Mateo Alvarez

test.describe("property manager (assigned properties only)", () => {
  test.use({ storageState: authFile("property_manager") });

  test("sees only assigned properties, with the scope stated", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/asset-management");
    await expect(page.getByText("Your view covers the properties you manage.")).toBeVisible();
    for (const name of MATEO_PROPERTIES) await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Copperline Lofts")).toHaveCount(0);
    await expect(page.getByText("One Harbor Point")).toHaveCount(0);
    errors.expectNone();
  });

  test("another manager's property is not found, an assigned one opens", async ({ page }) => {
    // The not-found page streams inside a Suspense boundary, so the HTTP status is 200
    // (with a noindex tag); what matters is that none of the property is shown.
    await page.goto(`/asset-management/${COPPERLINE_ID}`);
    await expect(page.getByText("Page not found")).toBeVisible();
    await expect(page.getByText("Copperline Lofts")).toHaveCount(0);
    await page.goto(`/asset-management/${LINDEN_ID}`);
    await expect(page.getByRole("heading", { name: "The Linden at Riverside" }).first()).toBeVisible();
  });

  test("property filter lists only assigned properties", async ({ page }) => {
    await page.goto("/property-management?tab=units");
    const options = page.getByLabel("Property", { exact: true }).locator("option");
    await expect(options).toHaveCount(MATEO_PROPERTIES.length + 1); // + "All properties"
  });
});

test.describe("viewer (read-only)", () => {
  test.use({ storageState: authFile("viewer") });

  test("has no tenant access and no create, edit or delete controls in operations", async ({ page }) => {
    // Investor-relations viewers do not see tenant contact details: the tab is not offered.
    await page.goto("/property-management?tab=tenants");
    const sections = page.getByRole("navigation", { name: "Property management sections" });
    await expect(sections.getByRole("link", { name: "Tenants" })).toHaveCount(0);
    await expect(page.getByRole("table", { name: "Properties" })).toBeVisible();

    await page.goto("/property-management?tab=maintenance&view=all");
    await expect(page.getByRole("table", { name: "Work orders" })).toBeVisible();
    await expect(page.getByRole("button", { name: "New work order" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^(Edit|Delete|Start|Complete) / })).toHaveCount(0);
  });

  test("cannot upload statements for AI analysis", async ({ page }) => {
    await page.goto("/ai-analysis");
    await expect(page.getByRole("button", { name: "Upload statement" })).toHaveCount(0);
  });
});

test.describe("organization owner", () => {
  test.use({ storageState: authFile("owner") });

  test("sees every property and can create", async ({ page }) => {
    await page.goto("/property-management?tab=tenants");
    await expect(page.getByRole("button", { name: "New tenant" })).toBeVisible();
    await page.goto("/asset-management");
    await expect(page.getByText("Copperline Lofts").first()).toBeVisible();
    await expect(page.getByText("Your view covers the properties you manage.")).toHaveCount(0);
  });
});
