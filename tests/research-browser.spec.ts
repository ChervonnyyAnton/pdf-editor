import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';

async function fileInput() {
  const document = await PDFDocument.create();
  document.addPage([595, 842]).drawText('Local document', { x: 40, y: 700 });
  return { name: 'local.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await document.save()) };
}

test('opens and downloads an unmodified PDF byte-for-byte at phone width using only the app origin', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const externalRequests: string[] = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (['http:', 'https:'].includes(url.protocol) && url.origin !== origin) {
      externalRequests.push(url.origin);
    }
  });
  await page.setViewportSize({ width: 320, height: 812 });
  await page.goto('./');
  await page.locator('#disclaimerCheckbox').uncheck();
  const file = await fileInput();
  await page.locator('#fileInput').setInputFiles(file);
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
  const download = page.waitForEvent('download');
  await page.locator('#exportBtn').click();
  expect(await readFile((await (await download).path())!)).toEqual(file.buffer);
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]);
  expect(externalRequests).toEqual([]);
});

test('can reopen the same PDF after a worker request fails', async ({ page }) => {
  const worker = '**/pdf.worker.min.mjs';
  await page.route(worker, route => route.abort());
  await page.goto('./');
  const file = await fileInput();
  await page.locator('#fileInput').setInputFiles(file);
  await expect(page.locator('.toast.error').first()).toContainText('PDF konnte nicht geladen werden');
  await page.unroute(worker);
  await page.locator('#fileInput').setInputFiles(file);
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
});
