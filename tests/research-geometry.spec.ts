import { expect, test, type Page } from './test-fixtures';
import { readFile } from 'node:fs/promises';
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';

async function sourcePdf(pages = 1) {
  const source = await PDFDocument.create();
  for (let i = 0; i < pages; i++) source.addPage([480, 360]);
  return Buffer.from(await source.save());
}

async function downloadPdf(page: Page) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#exportBtn').click()]);
  return readFile((await file.path())!);
}

type Color = 'red' | 'blue' | 'green' | 'purple' | 'light-green';
type Sample = [number, number, Color];
async function inspectExport(page: Page, bytes: Buffer, pageNumber: number, points: Sample[]) {
  return page.evaluate(async ({ base64, pageNumber, points }) => {
    const pdfjs = await import(new URL('./assets/pdf.min.mjs', location.href).href);
    pdfjs.GlobalWorkerOptions.workerSrc ||= new URL('./assets/pdf.worker.min.mjs', location.href).href;
    const task = pdfjs.getDocument({ data: Uint8Array.from(atob(base64), ch => ch.charCodeAt(0)) });
    try {
      const document = await task.promise;
      const sheet = await document.getPage(pageNumber);
      const viewport = sheet.getViewport({ scale: 1 });
      const surface = window.document.createElement('canvas');
      surface.width = viewport.width;
      surface.height = viewport.height;
      await sheet.render({ canvas: surface, viewport }).promise;
      const ctx = surface.getContext('2d')!;
      return points.map(([x, y, color]) => {
        const pixels = ctx.getImageData(Math.round(x * surface.width) - 3, Math.round(y * surface.height) - 3, 7, 7).data;
        for (let i = 0; i < pixels.length; i += 4) {
          const [r, g, b] = pixels.subarray(i, i + 3);
          if (color === 'red' && r > 180 && g < 105 && b < 105 ||
              color === 'blue' && b > 175 && r < 95 && g < 95 ||
              color === 'green' && g > 115 && r < 95 && b < 95 ||
              color === 'purple' && r > 120 && b > 120 && g < 85 ||
              color === 'light-green' && g > 245 && r > 105 && r < 150 && b > 105 && b < 150) return true;
        }
        return false;
      });
    } finally {
      await task.destroy();
    }
  }, { base64: bytes.toString('base64'), pageNumber, points });
}

test('drag and drop, zoom, refresh and undo preserve all exported shape geometries', async ({ page }) => {
  await page.goto('./');
  await page.locator('#disclaimerCheckbox').uncheck();
  const original = await sourcePdf(2);
  await page.locator('#uploadZone').evaluate((zone, base64) => {
    const transfer = new DataTransfer();
    const bytes = Uint8Array.from(atob(base64), ch => ch.charCodeAt(0));
    transfer.items.add(new File([bytes], 'dropped.pdf', { type: 'application/pdf' }));
    zone.dispatchEvent(new DragEvent('dragover', { dataTransfer: transfer, bubbles: true, cancelable: true }));
    zone.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
  }, original.toString('base64'));
  await expect(page.locator('#fileName')).toHaveText('dropped.pdf');
  await expect(page.locator('#uploadZone')).not.toHaveClass(/dragover/);
  const canvas = page.locator('#pdfCanvas');
  await expect(canvas).toHaveAttribute('data-page', '1');
  await page.locator('#zoomSelect').selectOption('1.25');
  await expect(canvas).toHaveCSS('width', '600px');

  const drag = async ([x1, y1, x2, y2]: number[]) => {
    await canvas.scrollIntoViewIfNeeded();
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + box.width * x1, box.y + box.height * y1);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * x2, box.y + box.height * y2, { steps: 3 });
    await page.mouse.up();
    await expect(canvas).toHaveAttribute('data-page', '1');
  };
  await page.locator('[data-tool=shape]').click();
  for (const [shape, color, points] of [
    ['rect', '#dd0000', [.10, .15, .32, .36]],
    ['circle', '#0000ee', [.46, .15, .70, .36]],
    ['arrow', '#00a000', [.80, .40, .63, .56]],
  ] as const) {
    await page.locator('#shapeType').selectOption(shape);
    await page.locator('#annotationColor').fill(color);
    await drag([...points]);
  }
  await page.locator('[data-tool=underline]').click();
  await page.locator('#annotationColor').fill('#cc00cc');
  await drag([.12, .60, .38, .64]);
  await page.getByRole('button', { name: 'Refresh preview' }).click();
  await expect(canvas).toHaveAttribute('data-page', '1');

  const points: Sample[] = [[.10, .25, 'red'], [.58, .15, 'blue'], [.715, .48, 'green'], [.25, .64, 'purple']];
  const bytes = await downloadPdf(page);
  expect(await inspectExport(page, bytes, 1, points)).toEqual([true, true, true, true]);
  expect(await inspectExport(page, bytes, 2, points)).toEqual([false, false, false, false]);
  await page.locator('#undoBtn').click();
  expect(await inspectExport(page, await downloadPdf(page), 1, points)).toEqual([true, true, true, false]);
});

test('rectangles and ellipses export no fill, the outline color, or another fill color', async ({ page }) => {
  await page.goto('./');
  await page.locator('#disclaimerCheckbox').uncheck();
  await page.locator('#fileInput').setInputFiles({ name: 'fill.pdf', mimeType: 'application/pdf', buffer: await sourcePdf() });
  const canvas = page.locator('#pdfCanvas');
  await expect(canvas).toHaveAttribute('data-page', '1');
  const fill = page.getByLabel('Shape fill');
  const fillColor = page.getByLabel('Choose fill color');
  await page.locator('[data-tool=highlight]').click();
  await expect(fill).toBeHidden();
  await page.locator('[data-tool=shape]').click();
  await expect(fill).toBeVisible();
  await expect(fill).toHaveValue('none');
  await expect(fillColor).toBeHidden();
  await page.locator('#shapeType').selectOption('arrow');
  await expect(fill).toBeHidden();

  const drag = async ([x1, y1, x2, y2]: number[]) => {
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + box.width * x1, box.y + box.height * y1);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * x2, box.y + box.height * y2, { steps: 3 });
    await page.mouse.up();
    await expect(canvas).toHaveAttribute('data-page', '1');
  };
  for (const [shape, color, mode, points] of [
    ['rect', '#dd0000', 'same', [.10, .15, .32, .36]],
    ['circle', '#00a000', 'custom', [.46, .15, .70, .36]],
    ['rect', '#cc00cc', 'none', [.10, .60, .32, .85]],
  ] as const) {
    await page.locator('#shapeType').selectOption(shape);
    await page.locator('#annotationColor').fill(color);
    await fill.selectOption(mode);
    await expect(fillColor).toBeVisible({ visible: mode === 'custom' });
    if (mode === 'custom') await fillColor.fill('#0000ee');
    await drag([...points]);
  }
  const centers: Sample[] = [[.21, .255, 'red'], [.58, .255, 'blue'], [.21, .725, 'purple'], [.10, .725, 'purple']];
  expect(await inspectExport(page, await downloadPdf(page), 1, centers)).toEqual([true, true, false, true]);
});

test('configured banner width, padding, background and opacity survive PDF export', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Edit configuration' }).click();
  const textarea = page.locator('#configTextarea');
  const config = JSON.parse(await textarea.inputValue());
  Object.assign(config.disclaimer.pdf, {
    position: 'bottom', color: '#cc00cc', bgColor: 'lime', opacity: .5, padding: '8mm', width: '50%',
  });
  await textarea.fill(JSON.stringify(config));
  await page.getByRole('button', { name: 'Save configuration' }).click();
  await page.locator('#fileInput').setInputFiles({
    name: 'banner.pdf', mimeType: 'application/pdf', buffer: await sourcePdf(),
  });
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
  const pixels: Sample[] = [[.37, .91, 'light-green'], [.37, .96, 'light-green'], [.16, .96, 'light-green'], [.37, .04, 'light-green']];
  expect(await inspectExport(page, await downloadPdf(page), 1, pixels)).toEqual([true, true, false, false]);
});


test('composes a CSS banner background alpha with its PDF opacity', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Edit configuration' }).click();
  const textarea = page.locator('#configTextarea');
  const config = JSON.parse(await textarea.inputValue());
  Object.assign(config.disclaimer.pdf, {
    bgColor: 'rgba(0, 255, 0, 0.75)', opacity: 2 / 3, padding: '20pt',
  });
  await textarea.fill(JSON.stringify(config));
  await page.getByRole('button', { name: 'Save configuration' }).click();
  await page.locator('#fileInput').setInputFiles({
    name: 'translucent.pdf', mimeType: 'application/pdf', buffer: await sourcePdf(),
  });
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
  expect(await inspectExport(page, await downloadPdf(page), 1, [[.25, .04, 'light-green']])).toEqual([true]);
});

test('two-click shapes and styled text export at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto('./');
  await page.locator('#disclaimerCheckbox').uncheck();
  await page.locator('#fileInput').setInputFiles({
    name: 'styled.pdf', mimeType: 'application/pdf', buffer: await sourcePdf(),
  });
  const canvas = page.locator('#pdfCanvas');
  await expect(canvas).toHaveAttribute('data-page', '1');
  const clickCanvas = async (x: number, y: number) => {
    const box = (await canvas.boundingBox())!;
    await canvas.click({ position: { x: box.width * x, y: box.height * y } });
  };

  await page.locator('[data-tool=shape]').click();
  await page.locator('#annotationColor').fill('#dd0000');
  await clickCanvas(.10, .15);
  await expect(page.locator('#canvasGuide')).toBeVisible();
  await clickCanvas(.32, .36);
  await expect(page.locator('#undoBtn')).toBeEnabled();
  await expect(canvas).toHaveAttribute('data-page', '1');

  await page.locator('[data-tool=text]').click();
  await page.locator('#textFont').selectOption('courier');
  await page.locator('#textSize').selectOption('18pt');
  await page.locator('#textColor').fill('#0000ee');
  await page.locator('#textInput').fill('MMMM');
  await clickCanvas(.20, .60);
  await page.getByRole('button', { name: 'Apply text to PDF' }).click();
  await expect(page.locator('#textInput')).toHaveValue('');
  const bytes = await downloadPdf(page);
  const document = await PDFDocument.load(bytes);
  const fonts = document.getPage(0).node.Resources()!.lookup(PDFName.of('Font'), PDFDict);
  expect(fonts.entries().map(([, ref]) => document.context.lookup(ref, PDFDict).get(PDFName.of('BaseFont'))?.toString()))
    .toContain('/Courier');
  expect(await inspectExport(page, bytes, 1, [[.10, .25, 'red'], [.205, .58, 'blue']])).toEqual([true, true]);
});
