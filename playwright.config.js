import { defineConfig } from '@playwright/test';

// Desktop smoke test config.
//
// The app is served by Vite behind @vitejs/plugin-basic-ssl (self-signed HTTPS),
// so we launch Chromium with ignoreHTTPSErrors and point at the pre-installed
// browser binary (PLAYWRIGHT_BROWSERS_PATH is set, but Playwright's own revision
// may differ — supplying executablePath uses the on-disk binary directly and
// skips the managed-browser download entirely).
const CHROMIUM =
  process.env.PW_CHROMIUM_PATH || '/opt/pw-browsers/chromium';

export default defineConfig({
  testDir: './e2e',
  // Hard caps so a broken dev server or a hung page can never wedge the run.
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [['list']],

  use: {
    baseURL: 'https://localhost:5173',
    ignoreHTTPSErrors: true,
    headless: true,
    launchOptions: {
      executablePath: CHROMIUM,
      // Force a software GL path so WebGL works in headless CI containers
      // without a real GPU. three.js aborts hard if it can't get a context.
      args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
        '--enable-webgl',
      ],
    },
  },

  // Boot the real dev server for the test and tear it down afterwards.
  webServer: {
    command: 'npm run dev',
    url: 'https://localhost:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    ignoreHTTPSErrors: true,
  },
});
