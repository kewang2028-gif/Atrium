import { expect, type Page } from "@playwright/test";
// Fictional demo accounts and their LOCAL-ONLY password, from the sample seed.
import { DEMO_PASSWORD, DEMO_USERS } from "../scripts/sample-data/generate.ts";

export type DemoRole = "owner" | "asset_manager" | "portfolio_manager" | "property_manager" | "analyst" | "viewer";

/** One demo account per role (Mateo Alvarez for property_manager). */
export function demoUser(role: DemoRole) {
  const user = role === "property_manager" ? DEMO_USERS.find((u) => u.fullName === "Mateo Alvarez") : DEMO_USERS.find((u) => u.roleKey === role);
  if (!user) throw new Error(`No demo user for ${role}`);
  return user;
}

export const authFile = (role: DemoRole) => `e2e/.auth/${role}.json`;

export async function signIn(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/**
 * Opens a page and waits until its scripts have loaded, so client-side
 * handlers (keyboard shortcuts, server-paginated tables) are attached. The dev
 * server compiles routes on first visit, which makes this wait noticeable.
 */
export async function gotoReady(page: Page, url: string) {
  const res = await page.goto(url);
  await page.waitForLoadState("networkidle");
  return res;
}

/** Collects uncaught page errors and console errors (ignoring dev-only HMR noise). */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const text = m.text();
    if (/_next\/webpack-hmr|_next\/hmr|Download the React DevTools/.test(text)) return;
    errors.push(`console: ${text}`);
  });
  return {
    errors,
    expectNone: () => expect(errors, errors.join("\n")).toEqual([]),
  };
}

export { DEMO_PASSWORD, DEMO_USERS };
