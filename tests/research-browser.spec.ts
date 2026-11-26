import { expect, test } from './test-fixtures';
import { execFileSync } from 'node:child_process';
import { observeDocumentRequests } from './request-observer';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';

async function fileInput() {
  const document = await PDFDocument.create();
  document.addPage([595, 842]).drawText('Local document', { x: 40, y: 700 });
  return { name: 'local.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await document.save()) };
}

test('opens and downloads an unmodified PDF byte-for-byte at phone width using only the app origin', async ({ page, baseURL }) => {
  const requests = observeDocumentRequests(page, baseURL!);
  await page.setViewportSize({ width: 320, height: 812 });
  await page.goto('./');
  await page.locator('#disclaimerCheckbox').uncheck();
  const file = await fileInput();
  await page.locator('#fileInput').setInputFiles(file);
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
  const download = page.waitForEvent('download');
  await page.locator('#exportBtn').click();
  expect(await readFile((await (await download).path())!)).toEqual(file.buffer);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 812 });
    const widths = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    expect(widths[0]).toBeLessThanOrEqual(widths[1]);
    await expect(page.locator('#exportBtn')).toBeVisible();
  }
  await page.locator('[data-tool=text]').click();
  await page.locator('#textInput').fill('Проверка локального экспорта');
  await page.getByRole('button', { name: 'Text auf PDF anwenden' }).click();
  await expect(page.locator('#undoBtn')).toBeEnabled();
  const edited = page.waitForEvent('download');
  await page.locator('#exportBtn').click();
  const path = (await (await edited).path())!;
  const text = execFileSync('pdftotext', [path, '-'], { encoding: 'utf8' });
  expect(text).toContain('Local document');
  expect(text).toContain('Проверка локального экспорта');
  await page.locator('#fileInput').setInputFiles({ ...file, name: 'reopened-proof.pdf', buffer: await readFile(path) });
  await expect(page.locator('#fileName')).toHaveText('reopened-proof.pdf');
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');

  expect(requests.violations([file.name, 'Local document', 'Проверка локального экспорта'])).toEqual([]);
  expect(requests.paths()).toContain('/pdf-editor/assets/DejaVuSans.ttf');
  const stored = await page.evaluate(() => ({ ...localStorage }));
  expect(Object.keys(stored).every(key => key === 'pdfEditorConfig')).toBe(true);
  expect(JSON.stringify(stored)).not.toMatch(/Local document|Проверка локального экспорта|local\.pdf/);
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
  const downloaded = page.waitForEvent('download');
  await page.locator('#exportBtn').click();
  const path = (await (await downloaded).path())!;
  expect(execFileSync('pdftotext', [path, '-'], { encoding: 'utf8' })).toContain('Local document');
});
