import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { PDFDocument, fill, rectangle, setFillingRgbColor } from 'pdf-lib';
import { expect, test, type Page } from './test-fixtures';

async function open(page: Page, pages = 1, annotation = false) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([480, 360]);
  // A stamp over the lower right quarter, which blocks additions it would hide.
  if (annotation) {
    const appearance = doc.context.formXObject([setFillingRgbColor(0.8, 0.9, 1), rectangle(0, 0, 240, 180), fill()], { BBox: [0, 0, 240, 180] });
    doc.getPage(0).node.addAnnot(doc.context.register(doc.context.obj({
      Type: 'Annot', Subtype: 'Stamp', Rect: [240, 0, 480, 180], F: 4, AP: { N: doc.context.register(appearance) },
    })));
  }
  await page.goto('./');
  await page.locator('#disclaimerCheckbox').uncheck();
  await page.locator('#fileInput').setInputFiles({ name: 'select.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) });
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
}

const canvas = (page: Page) => page.locator('#pdfCanvas');
const ready = (page: Page) => expect(canvas(page)).not.toHaveAttribute('aria-busy', 'true');
const toast = (page: Page) => page.locator('.toast').last();

async function choose(page: Page, point: number[]) {
  await canvas(page).evaluate((surface, detail) => surface.dispatchEvent(new CustomEvent('choosepoint', { detail })), point);
}

async function add(page: Page, type: string, from: number[], to: number[], color: string) {
  const shape = { rect: 'rect', arrow: 'arrow' }[type];
  await page.locator(`[data-tool=${shape ? 'shape' : type}]`).click();
  if (shape) await page.getByLabel('Shape type').selectOption(shape);
  await page.getByLabel('Choose annotation color').fill(color);
  await choose(page, from);
  await choose(page, to);
  await expect(toast(page)).toContainText('added');
  await ready(page);
}

async function drag(page: Page, from: number[], to: number[]) {
  await canvas(page).evaluate((surface, detail) => surface.dispatchEvent(new CustomEvent('dragpoints', { detail })), { from, to });
}

async function download(page: Page) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#exportBtn').click()]);
  return (await file.path())!;
}

// Whether the exported first page shows the color near each page fraction.
async function colorsAt(page: Page, path: string, points: [number, number, 'red' | 'blue'][]) {
  const bytes = await readFile(path);
  return page.evaluate(async ({ base64, points }) => {
    const pdfjs = await import(new URL('./assets/pdf.min.mjs', location.href).href);
    pdfjs.GlobalWorkerOptions.workerSrc ||= new URL('./assets/pdf.worker.min.mjs', location.href).href;
    const task = pdfjs.getDocument({ data: Uint8Array.from(atob(base64), ch => ch.charCodeAt(0)) });
    try {
      const sheet = await (await task.promise).getPage(1);
      const viewport = sheet.getViewport({ scale: 1 });
      const surface = document.createElement('canvas');
      surface.width = viewport.width;
      surface.height = viewport.height;
      await sheet.render({ canvas: surface, viewport }).promise;
      const context = surface.getContext('2d')!;
      return points.map(([x, y, color]) => {
        const left = Math.min(surface.width - 7, Math.max(0, Math.round(x * surface.width) - 3));
        const top = Math.min(surface.height - 7, Math.max(0, Math.round(y * surface.height) - 3));
        const pixels = context.getImageData(left, top, 7, 7).data;
        for (let i = 0; i < pixels.length; i += 4) {
          const [r, g, b] = pixels.subarray(i, i + 3);
          if (color === 'red' ? r > 180 && g < 105 && b < 105 : b > 175 && r < 95 && g < 95) return true;
        }
        return false;
      });
    } finally {
      await task.destroy();
    }
  }, { base64: bytes.toString('base64'), points });
}

test('Select moves and resizes a rectangle, keeps it on the page and rejects a too-small result or an empty point', async ({ page }) => {
  await open(page);
  await add(page, 'rect', [0.1, 0.1], [0.3, 0.3], '#ff0000');
  await page.locator('[data-tool=select]').click();
  await expect(page.locator('#selectionLayer')).toBeHidden();
  await drag(page, [0.2, 0.2], [0.6, 0.6]);
  await expect(toast(page)).toHaveText('Rectangle moved');
  await ready(page);
  await expect(page.locator('#selectionLayer .selection-handle')).toHaveCount(4);
  // Handles keep a grabbable size whatever the zoom.
  expect((await page.locator('#selectionLayer .selection-handle').first().boundingBox())!.width).toBeGreaterThanOrEqual(10);
  await drag(page, [0.7, 0.7], [0.9, 0.8]);
  await expect(toast(page)).toHaveText('Rectangle resized');
  await ready(page);
  // Moving past the edge stops at the page: the rectangle now spans 0.6–1 across and 0.7–1 down.
  await drag(page, [0.7, 0.65], [1, 1]);
  await expect(toast(page)).toHaveText('Rectangle moved');
  await ready(page);
  await drag(page, [1, 1], [0.6, 0.7]);
  await expect(toast(page)).toHaveText('The rectangle would be too small.');
  await drag(page, [0.05, 0.05], [0.5, 0.5]);
  await expect(toast(page)).toHaveText('There is no addition at this point. Choose a point on an addition you added.');
  const path = await download(page);
  expect(await colorsAt(page, path, [[0.6, 0.85, 'red'], [0.8, 0.7, 'red'], [0.2, 0.1, 'red'], [0.6, 0.6, 'red']]))
    .toEqual([true, true, false, false]);
});

test('Select reshapes arrow and underline ends, keeps an underline horizontal and moves text', async ({ page }) => {
  await open(page);
  await add(page, 'arrow', [0.1, 0.2], [0.4, 0.2], '#0000ff');
  await add(page, 'underline', [0.5, 0.3], [0.8, 0.3], '#ff0000');
  await page.locator('[data-tool=text]').click();
  await choose(page, [0.1, 0.8]);
  await page.getByLabel('Enter text to place').fill('MoveMe');
  await page.getByRole('button', { name: 'Apply text to PDF' }).click();
  await expect(toast(page)).toHaveText('Text added');
  await ready(page);

  await page.locator('[data-tool=select]').click();
  await drag(page, [0.4, 0.2], [0.4, 0.6]);
  await expect(toast(page)).toHaveText('Arrow resized');
  await ready(page);
  await expect(page.locator('#selectionLayer .selection-handle')).toHaveCount(2);
  await drag(page, [0.8, 0.3], [0.9, 0.5]);
  await expect(toast(page)).toHaveText('Underline resized');
  await ready(page);
  await drag(page, [0.7, 0.3], [0.7, 0.4]);
  await expect(toast(page)).toHaveText('Underline moved');
  await ready(page);
  await drag(page, [0.12, 0.79], [0.52, 0.49]);
  await expect(toast(page)).toHaveText('Text moved');
  await ready(page);
  await expect(page.locator('#selectionLayer .selection-handle')).toHaveCount(0);
  await expect(page.locator('#selectionLayer .selection-box')).toBeVisible();

  const path = await download(page);
  expect(await colorsAt(page, path, [[0.25, 0.4, 'blue'], [0.4, 0.2, 'blue'], [0.85, 0.4, 'red'], [0.85, 0.3, 'red'], [0.85, 0.5, 'red']]))
    .toEqual([true, false, true, false, false]);
  const bbox = execFileSync('pdftotext', ['-bbox', path, '-'], { encoding: 'utf8' });
  const word = bbox.match(/<word xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>MoveMe<\/word>/);
  expect(Number(word![1])).toBeCloseTo(240, 0);
  // Poppler reports the top of the 10 pt Helvetica glyph box above the 180 pt baseline.
  expect(Number(word![2])).toBeCloseTo(172.82, 1);
});

test('Select works from the keyboard and clears its selection on undo and on other pages', async ({ page }) => {
  await open(page, 2);
  await add(page, 'rect', [0.1, 0.1], [0.3, 0.3], '#ff0000');
  await add(page, 'rect', [0.5, 0.5], [0.7, 0.7], '#0000ff');
  await page.locator('[data-tool=select]').click();
  const status = page.locator('#placementStatus');
  const layer = page.locator('#selectionLayer .selection-box');
  await canvas(page).focus();
  await canvas(page).press('ArrowRight');
  await canvas(page).press('a');
  await expect(layer).toBeHidden();
  await canvas(page).press('Enter');
  await expect(status).toHaveText('Rectangle selected on page 1');
  // Enter and Space cycle through the additions on the page and wrap around to the first.
  await canvas(page).press(' ');
  await canvas(page).press(' ');
  await canvas(page).press('Shift+ArrowLeft');
  await expect(toast(page)).toHaveText('Rectangle moved');
  await ready(page);
  await canvas(page).press('Alt+ArrowDown');
  await expect(toast(page)).toHaveText('Rectangle resized');
  await ready(page);
  await expect(layer).toBeVisible();
  await canvas(page).press('Escape');
  await expect(status).toHaveText('Selection cleared');
  await expect(layer).toBeHidden();

  await canvas(page).press('Enter');
  await expect(layer).toBeVisible();
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  await expect(canvas(page)).toHaveAttribute('data-page', '2');
  await expect(layer).toBeHidden();
  await canvas(page).press('Enter');
  await expect(toast(page)).toHaveText('There are no additions on this page');
  // Additions on other pages cannot be dragged here.
  await drag(page, [0.2, 0.2], [0.4, 0.4]);
  await expect(toast(page)).toHaveText('There is no addition at this point. Choose a point on an addition you added.');
  await page.getByRole('button', { name: 'Previous page', exact: true }).click();
  await expect(canvas(page)).toHaveAttribute('data-page', '1');
  await expect(layer).toBeVisible();
  await page.locator('#undoBtn').click();
  await ready(page);
  await expect(layer).toBeHidden();

  // The first rectangle moved 10 points left and its lower right corner 1 point down; undo removed the second.
  const path = await download(page);
  expect(await colorsAt(page, path, [[0.1, 0.2, 'red'], [38 / 480, 0.2, 'red'], [86 / 480, 109 / 360, 'red'], [0.6, 0.5, 'blue']]))
    .toEqual([false, true, true, false]);
});

test('Select drags with the pointer, previews the drag, restores it when cancelled and selects with a click', async ({ page }) => {
  await open(page);
  await add(page, 'rect', [0.1, 0.1], [0.3, 0.3], '#ff0000');
  await page.locator('[data-tool=select]').click();
  const box = (await canvas(page).boundingBox())!;
  const at = (x: number, y: number) => [box.x + x * box.width, box.y + y * box.height] as const;
  const selection = page.locator('#selectionLayer .selection-box');

  await page.mouse.click(...at(0.2, 0.2));
  await expect(page.locator('#placementStatus')).toHaveText('Rectangle selected on page 1');
  await expect(selection).toBeVisible();
  const left = (await selection.boundingBox())!.x;

  await page.mouse.move(...at(0.2, 0.2));
  await page.mouse.down();
  await page.mouse.move(...at(0.4, 0.2));
  await expect.poll(async () => (await selection.boundingBox())!.x).toBeGreaterThan(left + box.width * 0.15);
  await canvas(page).evaluate(surface => surface.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1, isPrimary: true })));
  await expect.poll(async () => (await selection.boundingBox())!.x).toBeCloseTo(left, 0);
  await page.mouse.up();

  await page.mouse.move(...at(0.2, 0.2));
  await page.mouse.down();
  await page.mouse.move(...at(0.5, 0.6), { steps: 4 });
  await page.mouse.up();
  await expect(toast(page)).toHaveText('Rectangle moved');
  await ready(page);

  await page.mouse.click(...at(0.95, 0.05));
  await expect(page.locator('#selectionLayer')).toBeHidden();
  const path = await download(page);
  expect(await colorsAt(page, path, [[0.4, 0.6, 'red'], [0.2, 0.1, 'red']])).toEqual([true, false]);
});

test('Select refuses to move additions under an existing PDF annotation', async ({ page }) => {
  await open(page, 1, true);
  await add(page, 'rect', [0.1, 0.1], [0.3, 0.3], '#ff0000');
  await page.locator('[data-tool=text]').click();
  await choose(page, [0.1, 0.4]);
  await page.getByLabel('Enter text to place').fill('Visible');
  await page.getByRole('button', { name: 'Apply text to PDF' }).click();
  await expect(toast(page)).toHaveText('Text added');
  await ready(page);
  await page.locator('[data-tool=select]').click();
  const covered = 'This placement is covered by an existing PDF annotation. Choose another position.';
  await drag(page, [0.2, 0.2], [0.8, 0.8]);
  await expect(toast(page)).toHaveText(covered);
  await drag(page, [0.12, 0.39], [0.72, 0.79]);
  await expect(toast(page)).toHaveText(covered);
  const path = await download(page);
  expect(await colorsAt(page, path, [[0.2, 0.1, 'red']])).toEqual([true]);
  expect(execFileSync('pdftotext', [path, '-'], { encoding: 'utf8' })).toContain('Visible');
});

test('the same page fractions give the same PDF bytes in any window size, as in the CLI and MCP', async ({ browser }) => {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  const source = Buffer.from(await doc.save());
  const outputs: Buffer[] = [];
  for (const width of [1440, 1000, 700]) {
    const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: { width, height: 900 } });
    const page = await context.newPage();
    await page.goto('./');
    await page.locator('#disclaimerCheckbox').uncheck();
    await page.locator('#fileInput').setInputFiles({ name: 'window.pdf', mimeType: 'application/pdf', buffer: source });
    await expect(canvas(page)).toHaveAttribute('data-page', '1');
    await add(page, 'rect', [0.1, 0.13], [0.37, 0.29], '#ff0000');
    await page.locator('[data-tool=text]').click();
    await choose(page, [0.15, 0.7]);
    await page.getByLabel('Enter text to place').fill('Same bytes');
    await page.getByRole('button', { name: 'Apply text to PDF' }).click();
    await expect(toast(page)).toHaveText('Text added');
    await ready(page);
    await page.locator('[data-tool=select]').click();
    await drag(page, [0.2, 0.13], [0.6, 0.5]);
    await expect(toast(page)).toHaveText('Rectangle moved');
    await ready(page);
    await drag(page, [0.16, 0.695], [0.43, 0.81]);
    await expect(toast(page)).toHaveText('Text moved');
    await ready(page);
    outputs.push(await readFile(await download(page)));
    await context.close();
  }
  expect(outputs[1].equals(outputs[0])).toBe(true);
  expect(outputs[2].equals(outputs[0])).toBe(true);
});
