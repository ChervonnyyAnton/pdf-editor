import { expect, test } from './test-fixtures';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { PDFDocument, fill, rectangle, rgb, setFillingRgbColor } from 'pdf-lib';

for (const kind of ['Widget', 'Stamp', 'Square']) {
  test('preserves ' + kind + ' and blocks a completely obscured edit while allowing visible additions', async ({ page }) => {
    const doc = await PDFDocument.create();
    const sheet = doc.addPage([300, 200]);
    sheet.drawText('Source', { x: 10, y: 180, size: 12 });
    if (kind === 'Widget') {
      const field = doc.getForm().createTextField('Original field');
      field.setText('Retain me');
      field.addToPage(sheet, { x: 20, y: 60, width: 260, height: 75, backgroundColor: rgb(1, 1, 1) });
    } else {
      // The stamp has a transparent left side inside its larger annotation rectangle.
      const appearance = doc.context.formXObject([setFillingRgbColor(0.7, 0.9, 1), rectangle(65, 0, 195, 75), fill()],
        { BBox: [0, 0, 260, 75] });
      sheet.node.addAnnot(doc.context.register(doc.context.obj({
        Type: 'Annot', Subtype: kind, Rect: [20, 60, 280, 135], F: 4, AP: { N: doc.context.register(appearance) }
      })));
    }
    const original = Buffer.from(await doc.save());
    await page.goto('./');
    await page.locator('#disclaimerCheckbox').uncheck();
    await page.locator('#fileInput').setInputFiles({ name: kind + '.pdf', mimeType: 'application/pdf', buffer: original });
    const canvas = page.locator('#pdfCanvas');
    await expect(canvas).toHaveAttribute('data-page', '1');
    async function place(x: number, y: number) {
      const box = (await canvas.boundingBox())!;
      await canvas.click({ position: { x: x * box.width / 300, y: y * box.height / 200 } });
    }
    async function download() {
      const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#exportBtn').click()]);
      return (await file.path())!;
    }

    await page.locator('[data-tool=text]').click();
    await place(130, 100);
    const input = page.locator('#textInput');
    const coveredText = kind === 'Widget' ? 'Covered' : 'שלום';
    await input.fill(coveredText);
    await page.getByRole('button', { name: 'Apply text to PDF' }).click();
    await expect(page.locator('.toast.error').last()).toContainText('covered by an existing PDF annotation');
    await expect(input).toHaveValue(coveredText);
    await expect(page.locator('#undoBtn')).toBeDisabled();

    if (kind === 'Widget') {
      // Only glyphs occupy space. Trailing blanks can extend outside the widget.
      for (const suffix of [' '.repeat(55), '\n'.repeat(5)]) {
        await input.fill('Ink' + suffix);
        await page.getByRole('button', { name: 'Apply text to PDF' }).click();
        await expect(input).toHaveValue('Ink' + suffix);
        await expect(page.locator('#undoBtn')).toBeDisabled();
      }
      // The tail is close to the left edge, but the complete arrow is still inside.
      await page.locator('[data-tool=shape]').click();
      await page.locator('#shapeType').selectOption('arrow');
      await place(23, 98);
      await place(68, 98);
      await expect(page.locator('#canvasGuide')).toBeHidden();
      await expect(page.locator('#undoBtn')).toBeDisabled();
    }
    await page.locator('[data-tool=highlight]').click();
    await place(140, 95);
    await place(155, 110);
    await expect(page.locator('#canvasGuide')).toBeHidden();
    await expect(page.locator('#undoBtn')).toBeDisabled();
    const untouched = await download();
    expect(await readFile(untouched)).toEqual(original);

    // Begin inside the opaque appearance and finish outside it.
    await place(140, 100);
    await place(160, 155);
    await expect(page.locator('#undoBtn')).toBeEnabled();
    await expect(canvas).toHaveAttribute('data-page', '1');
    await page.locator('[data-tool=text]').click();
    await place(35, kind === 'Widget' ? 165 : 100);
    await input.fill('Visible');
    await page.getByRole('button', { name: 'Apply text to PDF' }).click();
    await expect(input).toHaveValue('');
    const output = await download();
    const text = execFileSync('pdftotext', ['-layout', output, '-'], { encoding: 'utf8' });
    expect(text).toContain('Visible');
    expect(text).not.toContain('Covered');
    const raster = (file: string) => execFileSync('pdftoppm', ['-r', '72', '-singlefile', file]);
    const before = raster(untouched);
    const after = raster(output);
    // Compare the visible strip of the highlight below the annotation and the retried text.
    const pixels = (bytes: Buffer, x: number, y: number, width: number, height: number) => {
      const base = bytes.indexOf(Buffer.from('255\n')) + 4;
      return Buffer.concat(Array.from({ length: height }, (_, row) => {
        const start = base + ((y + row) * 300 + x) * 3;
        return bytes.subarray(start, start + width * 3);
      }));
    };
    expect(pixels(after, 142, 144, 15, 8)).not.toEqual(pixels(before, 142, 144, 15, 8));
    const textY = kind === 'Widget' ? 154 : 89;
    expect(pixels(after, 34, textY, 42, 14)).not.toEqual(pixels(before, 34, textY, 42, 14));
    if (kind === 'Widget') expect((await PDFDocument.load(await readFile(output))).getForm()
      .getTextField('Original field').getText()).toBe('Retain me');
  });
}

test('existing multiply-blend highlight leaves added black text visible', async ({ page }) => {
  const doc = await PDFDocument.create();
  const sheet = doc.addPage([300, 200]);
  const highlight = doc.context.obj({
    Type: 'Annot', Subtype: 'Highlight', Rect: [65, 75, 235, 125],
    QuadPoints: [65, 125, 235, 125, 65, 75, 235, 75], C: [1, 1, 0], CA: 1, F: 4
  });
  sheet.node.addAnnot(doc.context.register(highlight));
  await page.goto('./');
  await page.locator('#disclaimerCheckbox').uncheck();
  await page.locator('#fileInput').setInputFiles({
    name: 'highlight.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save())
  });
  const canvas = page.locator('#pdfCanvas');
  await expect(canvas).toHaveAttribute('data-page', '1');
  await page.locator('[data-tool=text]').click();
  await canvas.press('Enter');
  const input = page.locator('#textInput');
  await input.fill('Visible');
  await page.getByRole('button', { name: 'Apply text to PDF' }).click();
  await expect(input).toHaveValue('');
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#exportBtn').click()]);
  const path = (await file.path())!;
  const image = execFileSync('pdftoppm', ['-r', '72', '-singlefile', path]);
  const base = image.indexOf(Buffer.from('255\n')) + 4;
  const colors = new Set<number>();
  for (let y = 88; y < 102; y++) for (let x = 149; x < 185; x++) {
    colors.add(image.readUIntBE(base + (y * 300 + x) * 3, 3));
  }
  expect(colors).toContain(0xffff00);
  expect([...colors].some(color => (color >> 16) < 100 && ((color >> 8) & 255) < 100)).toBe(true);
});
