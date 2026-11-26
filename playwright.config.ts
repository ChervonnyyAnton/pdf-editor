import { defineConfig, devices } from '@playwright/test';

const pdfSpecs = /(?:pdf-output|research[^/]*|creator-requirements|requirements-editor)\.spec\.ts$/;
const appUrl = process.env.APP_URL || 'http://127.0.0.1:4174/pdf-editor/';

export default defineConfig({
  metadata: { appUrl },
  reporter: process.env.PDF_TEST_REPORT
    ? [['line'], ['json', { outputFile: process.env.PDF_TEST_REPORT }]]
    : 'line',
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
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: { executablePath: process.env.CHROMIUM_PATH },
      },
    },
    ...(process.env.PDF_BROWSER_MATRIX === '1' ? [
      { name: 'firefox', testMatch: pdfSpecs, use: { ...devices['Desktop Firefox'] } },
      { name: 'webkit', testMatch: pdfSpecs, use: { ...devices['Desktop Safari'] } },
    ] : []),
  ],
});
