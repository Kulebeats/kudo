import { defineConfig, devices } from '@playwright/test';

// Invented local values. The end-to-end tests start the built server against a throwaway database.
const PORT = 3100;
export const E2E_PASSWORD = 'end to end password';
const DATABASE_URL = process.env.E2E_DATABASE_URL ?? 'postgres://kudo:kudo-local-only@localhost:5432/kudo_e2e';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: `http://localhost:${PORT}`, trace: 'off' },
  projects: [
    { name: 'pc', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'node server/dist/index.js',
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    env: { PORT: String(PORT), DATABASE_URL, KUDO_PASSWORD: E2E_PASSWORD },
  },
});
