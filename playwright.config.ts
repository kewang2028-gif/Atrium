import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests (npm run test:e2e) against the LOCAL stack only: the local
 * Supabase (npx supabase start) with the fictional seed, and the Next.js dev
 * server on port 3100 (started here if it is not already running).
 *
 * They sign in with the fictional demo accounts from the local seed, so the
 * base URL must be a local address; the guard below refuses anything else.
 *
 * Browser: the installed Microsoft Edge (channel "msedge"), so no browser
 * download is needed. Set E2E_CHANNEL=chromium after `npx playwright install
 * chromium` to use Playwright's bundled Chromium instead (for example in CI).
 */
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3100";
const host = new URL(baseURL).hostname;
if (!["localhost", "127.0.0.1", "[::1]"].includes(host) && !host.endsWith(".localhost")) {
  throw new Error(`E2E tests sign in with local demo accounts and run only against a local server, not ${host}.`);
}
const channel = process.env.E2E_CHANNEL === "chromium" ? undefined : "msedge";

export default defineConfig({
  testDir: "e2e",
  // The dev server compiles each route on first visit (WebAssembly compiler on this machine).
  timeout: 120_000,
  expect: { timeout: 20_000 },
  // One worker: the tests share one local database and one dev server.
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  outputDir: "test-results",
  use: {
    baseURL,
    channel,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    navigationTimeout: 90_000,
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "desktop",
      use: { ...devices["Desktop Edge"], channel, viewport: { width: 1440, height: 900 } },
      dependencies: ["setup"],
      testIgnore: [/auth\.setup\.ts/, /responsive\.spec\.ts/],
    },
    {
      name: "mobile",
      use: { ...devices["Pixel 7"], channel },
      dependencies: ["setup"],
      testMatch: /responsive\.spec\.ts/,
    },
  ],
  webServer: {
    command: "npm run dev -- --port 3100",
    url: `${baseURL}/api/health`,
    reuseExistingServer: true,
    timeout: 300_000,
  },
});
