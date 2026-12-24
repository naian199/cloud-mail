import { defineConfig, devices } from '@playwright/test';
import { BASE, READY_PORT } from './env.mjs';

// Run with `pnpm test:e2e` from mail-vue. The first run builds the frontend;
// set E2E_SKIP_BUILD=1 to reuse the last build.
export default defineConfig({
  testDir: './specs',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    trace: 'off',
    // The service worker calls the Badge API, which headless Chromium lacks; it is not under test here.
    serviceWorkers: 'block',
    // The notification guide covers the app on a new device. Tests start with it already put off;
    // notify-guide.spec.mjs clears this to test it.
    storageState: { cookies: [], origins: [{ origin: BASE, localStorage: [{ name: 'cloud-mail:notify-guide-skip', value: '9999999999999' }] }] }
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { ...devices['iPhone 13'], browserName: 'chromium' } }
  ],
  webServer: {
    command: 'node e2e/server.mjs',
    cwd: '..',
    url: `http://127.0.0.1:${READY_PORT}`,
    timeout: 600_000,
    reuseExistingServer: false,
    stdout: 'pipe'
  }
});
