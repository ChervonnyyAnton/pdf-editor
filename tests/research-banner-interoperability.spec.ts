import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { degrees, fill, PDFDocument, PDFName, rectangle, rgb, setStrokingColor, stroke } from 'pdf-lib';
import { expect, test } from './test-fixtures';

function wordBounds(bbox: string, word: string) {
  const match = bbox.match(new RegExp(`<word xMin="([\\d.]+)" yMin="([\\d.]+)" xMax="([\\d.]+)" yMax="([\\d.]+)">${word}</word>`));
  expect(match, `Expected ${word} in the independent PDF text layout`).not.toBeNull();
  return match!.slice(1).map(Number);
}

for (const { name, rotation, bottom, marked } of [
  { name: 'legacy at top', rotation: 0, bottom: false, marked: false },
  { name: 'legacy at bottom', rotation: 0, bottom: true, marked: false },
  { name: 'registered at bottom', rotation: 0, bottom: true, marked: true },
  { name: 'registered and rotated', rotation: 90, bottom: false, marked: true },
]) {
  test(`keeps both PDF banners readable with a Creator banner ${name}`, async ({ page }, testInfo) => {
    const doc = await PDFDocument.create();
    doc.setProducer('jsPDF 4.2.1');
    const sheet = doc.addPage([396, 612]);
    const left = 360 / 25.4;
    const width = 396 - 2 * left;
    const edge = 144 / 25.4;
    const y = bottom ? edge : 612 - 24 - edge;
    sheet.pushOperators(rectangle(20, 100, 8, 9), fill(), rectangle(1, 45, 60, 10), stroke());
    sheet.pushOperators(setStrokingColor(rgb(.8, 0, 0)), rectangle(left, y, width, 24), stroke());
    sheet.drawText('ORIGINALBANNER', { x: 160, y: y + 10, size: 8 });
    sheet.setRotation(degrees(rotation));
    if (marked) sheet.node.set(PDFName.of('PDFCreatorBanner'), doc.context.obj([left, y, left + width, y + 24]));
    const buffer = Buffer.from(await doc.save());
    await page.goto('./');
    await page.locator('#disclaimerText').fill('EDITORBANNER');
    await page.locator('#disclaimerPosition').selectOption(bottom ? 'bottom' : 'top');
    await page.locator('#fileInput').setInputFiles({ name: 'creator.pdf', mimeType: 'application/pdf', buffer });
    await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
    const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#exportBtn').click()]);
    const bbox = execFileSync('pdftotext', ['-bbox', (await file.path())!, '-'], { encoding: 'utf8' });
    const original = wordBounds(bbox, 'ORIGINALBANNER');
    const editor = wordBounds(bbox, 'EDITORBANNER');
    if (rotation) {
      expect(original[0] - editor[2]).toBeGreaterThan(4);
      const originalPath = testInfo.outputPath('original.pdf');
      await writeFile(originalPath, buffer);
      const edgePixels = (path: string) => execFileSync('pdftoppm', [
        '-r', '144', '-x', '1164', '-y', '27', '-W', '54', '-H', '11', '-singlefile', path,
      ]);
      expect(edgePixels((await file.path())!)).toEqual(edgePixels(originalPath));
    } else if (bottom) {
      expect(original[1] - editor[3]).toBeGreaterThan(100);
    } else {
      expect(editor[1] - original[3]).toBeGreaterThan(100);
    }
    if (!rotation) {
      await page.locator('#disclaimerPosition').selectOption(bottom ? 'top' : 'bottom');
      const [opposite] = await Promise.all([page.waitForEvent('download'), page.locator('#exportBtn').click()]);
      const requested = execFileSync('pdftotext', ['-bbox', (await opposite.path())!, '-'], { encoding: 'utf8' });
      expect(wordBounds(requested, 'EDITORBANNER')).toEqual(editor);
    }
  });
}

test('leaves the source downloadable when its cropped banner fills the page', async ({ page }) => {
  const doc = await PDFDocument.create();
  const sheet = doc.addPage([396, 612]);
  sheet.setCropBox(20, 570, 350, 30);
  sheet.node.set(PDFName.of('PDFCreatorBanner'), doc.context.obj([20, 570, 370, 600]));
  const buffer = Buffer.from(await doc.save());
  await page.goto('./');
  await page.locator('#fileInput').setInputFiles({ name: 'cropped.pdf', mimeType: 'application/pdf', buffer });
  await expect(page.locator('#previewError')).toContainText('Kein Platz für einen weiteren Testhinweis');
  await page.locator('#disclaimerCheckbox').uncheck();
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#exportBtn').click()]);
  expect((await PDFDocument.load(await readFile((await file.path())!))).getPage(0).getCropBox()).toEqual(sheet.getCropBox());
});

test('keeps bottom-banner descenders above the page edge with zero padding', async ({ page }) => {
  const doc = await PDFDocument.create();
  doc.addPage([220, 220]);
  delete doc.context.trailerInfo.Info;
  await page.goto('./');
  await page.getByRole('button', { name: 'Konfiguration bearbeiten' }).click();
  const json = page.locator('#configTextarea');
  const config = JSON.parse(await json.inputValue());
  Object.assign(config.disclaimer.pdf, { padding: '0pt', fontSize: '48pt', position: 'bottom' });
  config.disclaimer.text = 'gyq';
  await json.fill(JSON.stringify(config));
  await page.getByRole('button', { name: 'Konfiguration speichern' }).click();
  const buffer = Buffer.from(await doc.save());
  await page.locator('#fileInput').setInputFiles({ name: 'descenders.pdf', mimeType: 'application/pdf', buffer });
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#exportBtn').click()]);
  const path = (await file.path())!;
  expect(execFileSync('pdftotext', ['-raw', path, '-'], { encoding: 'utf8' })).toContain('gyq');
  const ppm = execFileSync('pdftoppm', ['-r', '72', '-x', '60', '-y', '218', '-W', '100', '-H', '2', '-singlefile', path]);
  expect(ppm.subarray(-600).every(channel => channel === 255)).toBe(true);
});
