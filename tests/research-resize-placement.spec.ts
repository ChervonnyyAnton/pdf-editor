import { execFileSync } from 'node:child_process';
import { expect, test } from './test-fixtures';
import { PDFDocument } from 'pdf-lib';

test('a confirmed text anchor retains its exported PDF coordinates across resize and zoom', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 812 });
  await page.goto('./');
  await page.locator('#disclaimerCheckbox').uncheck();
  const doc = await PDFDocument.create();
  doc.addPage([300, 240]);
  await page.locator('#fileInput').setInputFiles({
    name: 'text-anchor.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()),
  });
  const canvas = page.locator('#pdfCanvas');
  await expect(canvas).toHaveAttribute('data-page', '1');
  await expect(page.locator('#zoomSelect')).toHaveValue('fit-width');
  await page.locator('[data-tool=text]').click();
  await canvas.press('Enter');
  const guide = page.locator('#canvasGuide');
  await expect(guide).toBeVisible();

  await page.setViewportSize({ width: 390, height: 700 });
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect(guide).toBeVisible();
  const input = page.locator('#textInput');
  await expect(input).toBeFocused();
  await input.fill('ResizeMarker');
  const before = (await canvas.boundingBox())!.width;
  await page.setViewportSize({ width: 490, height: 700 });
  await expect.poll(async () => (await canvas.boundingBox())!.width).toBeGreaterThan(before);
  await expect(guide).toBeVisible();
  await page.locator('#zoomSelect').selectOption('0.5');
  await expect(canvas).toHaveCSS('width', '150px');
  await expect(guide).toBeVisible();
  await page.getByRole('button', { name: 'Apply text to PDF' }).click();
  await expect(input).toHaveValue('');
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#exportBtn').click()]);
  const bbox = execFileSync('pdftotext', ['-bbox', (await file.path())!, '-'], { encoding: 'utf8' });
  const word = bbox.match(/<word xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>ResizeMarker<\/word>/);
  expect(word).not.toBeNull();
  expect(Number(word![1])).toBeCloseTo(150, 2);
  // Poppler reports the top of the 10 pt Helvetica glyph box above the 120 pt baseline.
  expect(Number(word![2])).toBeCloseTo(112.82, 2);
});

test('rejects invalid configuration types atomically and applies the locked zoom on save', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Edit configuration' }).click();
  const textarea = page.locator('#configTextarea');
  const save = page.getByRole('button', { name: 'Save configuration' });
  const active = { app: {}, editor: {}, disclaimer: { text: 'Kept notice', enabled: false } };
  const raw = JSON.stringify(active);
  await textarea.fill(raw);
  await save.click();
  const zoom = page.locator('#zoomSelect');
  for (const [invalid, path] of [
    [{ ...active, app: [] }, '#/app'],
    [{ ...active, disclaimer: { text: 'Bad notice', enabled: 'false' } }, '#/disclaimer/enabled'],
    [{ ...active, editor: { page: { zoom: 'false' } } }, '#/editor/page/zoom'],
    [{ ...active, editor: { annotations: { highlight: { opacity: '1' } } } }, '#/editor/annotations/highlight/opacity'],
    [{ ...active, editor: { text: { defaultColor: 'red' } } }, '#/editor/text/defaultColor'],
    [{ ...active, editor: { text: { defaultFont: 'arial' } } }, '#/editor/text/defaultFont'],
    [{ ...active, disclaimer: { text: 'Bad notice', pdf: { padding: '2 furlongs' } } }, '#/disclaimer/pdf/padding'],
    [{ ...active, disclaimer: { text: 'Bad notice', pdf: { width: 'bad' } } }, '#/disclaimer/pdf/width'],
  ] as const) {
    await textarea.fill(JSON.stringify(invalid));
    await save.click();
    await expect(page.locator('.toast.error').last()).toContainText(path);
    expect(await page.evaluate(() => localStorage.getItem('pdfEditorConfig'))).toBe(raw);
    await expect(page.locator('#disclaimerText')).toHaveValue('Kept notice');
    await expect(page.locator('#disclaimerCheckbox')).not.toBeChecked();
    await expect(zoom).toBeEnabled();
  }
  await textarea.fill(JSON.stringify({ ...active, editor: { page: { zoom: false, defaultZoom: 0.5 } } }));
  await save.click();
  await expect(zoom).toHaveValue('0.5');
  await expect(zoom).toBeDisabled();
  const doc = await PDFDocument.create();
  doc.addPage([300, 240]);
  await page.locator('#fileInput').setInputFiles({
    name: 'locked.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()),
  });
  const canvas = page.locator('#pdfCanvas');
  await expect(canvas).toHaveCSS('width', '150px');
  await textarea.fill(JSON.stringify({ ...active, editor: { page: { zoom: false, defaultZoom: 2 } } }));
  await save.click();
  await expect(canvas).toHaveCSS('width', '600px');
  await expect(zoom).toBeDisabled();
});
