import { test, expect } from '@playwright/test';

// Smoke tests for the live GitHub Pages deployment
// Run: npx playwright test smoke.spec.ts --reporter=line

const BASE_URL = process.env.SMOKE_URL || 'http://localhost:3000';

test.describe('Smoke Tests — Live Deployment', () => {
  test('homepage loads successfully', async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await expect(page).toHaveTitle(/PDF|Creator/i);
  });

  test('header/title is visible', async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const title = page.locator('h1').first();
    await expect(title).toBeVisible();
  });

  test('main application container exists', async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const app = page.locator('#app, main, .app').first();
    await expect(app).toBeVisible();
  });

  test('page is interactive — no console errors on load', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(1000);
    expect(errors).toEqual([]);
  });

  test('clicking primary button does not crash page', async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const buttons = page.locator('button:not([disabled])').first();
    if (await buttons.isVisible().catch(() => false)) {
      await buttons.click();
      await page.waitForTimeout(1000);
      await expect(page).toHaveURL(BASE_URL);
    }
  });
});