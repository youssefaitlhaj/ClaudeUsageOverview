import { defineConfig } from '@playwright/test';

const PORT = 3100;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  use: { baseURL: `http://localhost:${PORT}`, channel: 'chrome' },
  projects: [
    { name: 'setup', testMatch: /setup\.spec\.ts/ },
    { name: 'desktop', testMatch: /smoke\.spec\.ts/, dependencies: ['setup'], use: { viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', testMatch: /smoke\.spec\.ts/, dependencies: ['setup'], use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: `rm -rf .data/e2e && pnpm build && pnpm start -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    timeout: 240_000,
    reuseExistingServer: false,
    env: {
      DATABASE_URL: 'pglite:.data/e2e',
      SESSION_SECRET: 'e2e-secret-e2e-secret-e2e-secret-e2e',
      WEBAUTHN_RP_ID: 'localhost',
      WEBAUTHN_ORIGIN: `http://localhost:${PORT}`,
    },
  },
});
