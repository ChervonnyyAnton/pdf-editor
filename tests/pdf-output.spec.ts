import { expect, test } from './test-fixtures';
import { attachReleaseSample } from './sample-evidence';
import { readFile } from 'node:fs/promises';
import { degrees, PDFDocument, rgb } from 'pdf-lib';

test('renders original content and keeps edits across page changes, rotation and repeat exports', async ({ page }) => {
  const source = await PDFDocument.create();
  const first = source.addPage([400, 300]);
  first.setCropBox(40, 50, 200, 100);
  first.setRotation(degrees(90));
  first.drawRectangle({ x: 40, y: 50, width: 200, height: 100, color: rgb(0, 0, 1) });
  source.addPage([400, 300]);
  const input = { name: 'source.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await source.save()) };

  await page.goto('./');
  await page.locator('#disclaimerCheckbox').uncheck();
  await page.locator('#fileInput').setInputFiles(input);
  const canvas = page.locator('#pdfCanvas');
  const pixel = (x: number, y: number) => canvas.evaluate((element: HTMLCanvasElement, [x, y]) =>
    Array.from(element.getContext('2d')!.getImageData(
      Math.floor(element.width * x), Math.floor(element.height * y), 1, 1
    ).data), [x, y]);
  await expect.poll(() => pixel(0.5, 0.5)).toEqual([0, 0, 255, 255]);
  await page.locator('[data-tool=highlight]').click();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.7);
  await page.mouse.up();
  await expect.poll(() => pixel(0.5, 0.5)).not.toEqual([0, 0, 255, 255]);

  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.locator('#pageInfo')).toHaveText('Page 2 / 2');
  await page.getByRole('button', { name: 'Previous page' }).click();
  await page.getByRole('button', { name: 'Rotate page' }).click();
  await expect.poll(() => pixel(0.5, 0.5)).toEqual([102, 102, 153, 255]);

  const exports: Buffer[] = [];
  for (let i = 0; i < 2; i++) {
    const download = page.waitForEvent('download', { timeout: 5000 });
    await page.locator('#exportBtn').click();
    exports.push(await readFile((await (await download).path())!));
  }
  expect(exports[0].equals(exports[1])).toBe(true);
  const exported = await PDFDocument.load(exports[0]);
  expect(exported.getPageCount()).toBe(2);
  expect(exported.getPage(0).getRotation().angle).toBe(180);

  // Reset asks before discarding the edit; it clears the rendered page.
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#resetBtn').click();
  await expect(canvas).not.toHaveAttribute('data-page');
  await page.locator('#disclaimerCheckbox').uncheck();
  await page.locator('#fileInput').setInputFiles({ ...input, buffer: exports[0] });
  await expect(canvas).toHaveAttribute('data-page', '1');
  expect(await pixel(0.5, 0.5)).toEqual([102, 102, 153, 255]);
});

test('exports Unicode text and the enabled disclaimer, and lets users undo the text', async ({ page }, testInfo) => {
  const source = await PDFDocument.create();
  source.addPage([320, 240]);
  const input = { name: 'blank.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await source.save()) };
  await page.goto('./');
  await page.locator('#disclaimerCheckbox').uncheck();
  await page.locator('#fileInput').setInputFiles(input);
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
  await page.locator('#disclaimerPosition').selectOption('bottom');
  await page.locator('#disclaimerColor').fill('#008000');
  await page.locator('[data-tool=text]').click();
  await page.locator('#textInput').fill('Привет, Вена!');
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
  await page.locator('#pdfCanvas').click({ position: { x: 45, y: 45 } });
  let releaseFont!: () => void;
  const fontGate = new Promise<void>(resolve => { releaseFont = resolve; });
  await page.route('**/DejaVuSans.ttf', async route => {
    await fontGate;
    await route.continue();
  });
  try {
    await page.getByRole('button', { name: 'Apply text to PDF' }).click();
    await expect(page.locator('#exportBtn')).toBeDisabled({ timeout: 1500 });
  } finally {
    releaseFont();
  }
  await expect(page.locator('#undoBtn')).toBeEnabled();
  await page.locator('#disclaimerCheckbox').check();
  const download = page.waitForEvent('download', { timeout: 5000 });
  await page.locator('#exportBtn').click();
  const file = await download;
  const bytes = await readFile((await file.path())!);

  const extracted = await page.evaluate(async (base64: string) => {
    const pdfjs = await import(new URL('./assets/pdf.min.mjs', location.href).href);
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('./assets/pdf.worker.min.mjs', location.href).href;
    const task = pdfjs.getDocument({
      data: Uint8Array.from(atob(base64), char => char.charCodeAt(0)),
      standardFontDataUrl: new URL('./assets/standard_fonts/', location.href).href
    });
    try {
      const doc = await task.promise;
      const sheet = await doc.getPage(1);
      return (await sheet.getTextContent()).items.filter(item => 'str' in item).map(item => item.str).join(' ');
    } finally {
      await task.destroy();
    }
  }, bytes.toString('base64'));
  expect(extracted).toContain('Привет, Вена!');
  expect(extracted).toContain('DO NOT USE!');
  await attachReleaseSample(file, testInfo);
  await page.locator('#undoBtn').click();
  await expect(page.locator('#undoBtn')).toBeDisabled();
});
