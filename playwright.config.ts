import { defineConfig, devices } from '@playwright/test';

const appUrl = process.env.APP_URL || 'http://127.0.0.1:4174/pdf-editor/';

export default defineConfig({
  testDir: './tests',
  timeout: 30000,
  expect: { timeout: 5000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 3,
  use: {
    baseURL: appUrl,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: process.env.APP_URL ? undefined : {
    command: 'npm run serve',
    url: appUrl,
    reuseExistingServer: !process.env.CI,
  },
  projects: [{
    name: 'chromium',
    use: {
      ...devices['Desktop Chrome'],
      launchOptions: { executablePath: process.env.CHROMIUM_PATH },
    },
  }],
});
