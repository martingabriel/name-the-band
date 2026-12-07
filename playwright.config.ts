import { defineConfig, devices } from "@playwright/test";

const PORT = 3200;
/** Set E2E_BASE_URL to test an already running server (e.g. the Docker deployment). */
const external = process.env.E2E_BASE_URL;

/**
 * Game flow on an emulated iPhone (WebKit) and Pixel (Chromium) against a
 * production build with its own database (PGlite in data/e2e-pg). Uses the live Deezer
 * API. Run with `npm run test:e2e` (builds first).
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: external ?? `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    // Playwright's WebKit on Windows doesn't trust the Deezer CDN certificate chain.
    ignoreHTTPSErrors: true,
  },
  projects: [
    // Touch flows on phones; tests tagged @desktop run only on the desktop project.
    { name: "iphone-webkit", use: { ...devices["iPhone 13"] }, grepInvert: /@desktop/ },
    { name: "pixel-chromium", use: { ...devices["Pixel 7"] }, grepInvert: /@desktop/ },
    {
      name: "desktop-chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
      grep: /@desktop/,
    },
  ],
  webServer: external
    ? undefined
    : {
        command: `npx next start -p ${PORT}`,
        url: `http://localhost:${PORT}`,
        timeout: 180_000,
        reuseExistingServer: false,
        env: { PGLITE_PATH: "data/e2e-pg", DATABASE_URL: "", POSTGRES_URL: "" },
      },
});
