import { defineConfig, devices } from "@playwright/test";

// End-to-end tests for the marketing site and the officer web portal. See TESTING.md.
//
// The tests build and serve their own copy of the site on port 3210, into .next-e2e, with the
// Supabase settings blanked so the portal runs on its sample data. A second copy on port 3211, in
// .next-e2e-live, points at a fake Supabase (https://e2e-fake.supabase.co) that
// e2e/portal-live.spec.ts answers with page.route() (TESTING.md §4.6). Nothing here signs in to or
// talks to the real database.
const PORT = 3210;
const LIVE_PORT = 3211;
const LIVE = /(portal|auth)-live\.spec\.ts/;

export default defineConfig({
  testDir: "e2e",
  timeout: 45_000,
  expect: { timeout: 8_000 },
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", testIgnore: LIVE, use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "laptop", testIgnore: LIVE, use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
    { name: "phone", testIgnore: LIVE, use: { ...devices["Pixel 7"] } },
    // Simulated live mode: computers only (the portal is off on phones).
    { name: "live", testMatch: LIVE, use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, baseURL: `http://localhost:${LIVE_PORT}` } },
  ],
  webServer: [
    {
      command: `npx next build && npx next start -p ${PORT}`,
      url: `http://localhost:${PORT}`,
      timeout: 240_000,
      reuseExistingServer: !process.env.CI,
      env: { NEXT_DIST_DIR: ".next-e2e", NEXT_PUBLIC_SUPABASE_URL: "", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "" },
    },
    {
      command: `npx next build && npx next start -p ${LIVE_PORT}`,
      url: `http://localhost:${LIVE_PORT}`,
      timeout: 240_000,
      reuseExistingServer: !process.env.CI,
      env: { NEXT_DIST_DIR: ".next-e2e-live", NEXT_PUBLIC_SUPABASE_URL: "https://e2e-fake.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_e2e_dummy" },
    },
  ],
});
