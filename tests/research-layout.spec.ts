import { execFileSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { PDFDocument, rgb } from 'pdf-lib';
import { expect, test, type Page } from './test-fixtures';

test.use({
  launchOptions: async ({ browserName }, use) => {
    await use(browserName === 'chromium' ? {
      executablePath: process.env.CHROMIUM_PATH,
      ignoreDefaultArgs: ['--hide-scrollbars'],
    } : {});
  },
});

const canvas = (page: Page) => page.locator('#pdfCanvas');

async function openPages(page: Page, name = 'layout.pdf', sizes = [[595, 842], [1000, 750]]) {
  const document = await PDFDocument.create();
  for (const [width, height] of sizes) {
    const sheet = document.addPage([width, height]);
    sheet.drawRectangle({ x: 10, y: 10, width: 70, height: 25, color: rgb(1, 0, 0) });
    sheet.drawRectangle({ x: width - 80, y: 10, width: 70, height: 25, color: rgb(0, 0, 1) });
    sheet.drawRectangle({ x: 10, y: height - 35, width: 70, height: 25, color: rgb(0, .5, 0) });
    sheet.drawRectangle({ x: width - 80, y: height - 35, width: 70, height: 25, color: rgb(.6, 0, .7) });
  }
  await page.goto('./');
  await page.locator('#disclaimerCheckbox').uncheck();
  await page.locator('#fileInput').setInputFiles({ name, mimeType: 'application/pdf', buffer: Buffer.from(await document.save()) });
  await expect(canvas(page)).toHaveAttribute('data-page', '1');
}

async function zoomPortrait(page: Page) {
  await page.locator('#zoomSelect').selectOption('2');
  await expect.poll(async () => (await canvas(page).boundingBox())?.width).toBe(1190);
}

test('desktop tall previews scroll while the sidebar remains in view', async ({ page }) => {
  await page.setViewportSize({ width: 901, height: 500 });
  await openPages(page);
  await zoomPortrait(page);

  for (const viewport of [{ width: 901, height: 500 }, { width: 1366, height: 640 }]) {
    await page.setViewportSize(viewport);
    const initial = await page.locator('#sidebar').boundingBox();
    const scroll = await page.locator('#main-preview').evaluate(preview => {
      preview.scrollTo(preview.scrollWidth, preview.scrollHeight);
      return {
        pageHeight: document.documentElement.scrollHeight,
        pageWidth: document.documentElement.scrollWidth,
        top: preview.scrollTop,
        left: preview.scrollLeft,
      };
    });
    expect(scroll.pageHeight).toBe(viewport.height);
    expect(scroll.pageWidth).toBe(viewport.width);
    expect(scroll.top).toBeGreaterThan(0);
    expect(scroll.left).toBeGreaterThan(0);
    expect(await page.locator('#sidebar').boundingBox()).toEqual(initial);
    expect(initial!.y + initial!.height).toBeLessThanOrEqual(viewport.height);
  }

  await page.setViewportSize({ width: 900, height: 500 });
  const sidebar = (await page.locator('#sidebar').boundingBox())!;
  const preview = (await page.locator('#main-preview').boundingBox())!;
  expect(preview.y).toBeGreaterThanOrEqual(sidebar.y + sidebar.height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(900);
});

test('fit width prevents horizontal scrolling when page height changes', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 1280, height: 650 });
  await openPages(page, 'different-page-heights.pdf', [[595, 842], [1000, 200]]);
  await page.addStyleTag({ content: '.main-preview::-webkit-scrollbar { width: 16px; height: 16px; }' });
  await page.locator('#zoomSelect').selectOption('fit-width');
  await expect.poll(async () => (await canvas(page).boundingBox())?.width).toBeGreaterThan(595);
  const geometry = () => page.locator('#main-preview').evaluate((preview: HTMLElement) => ({
    available: preview.clientWidth,
    total: preview.scrollWidth,
    reserved: preview.offsetWidth - preview.clientWidth,
  }));
  const portrait = await geometry();
  if (browserName === 'chromium') expect(portrait.reserved).toBe(16);
  expect(portrait.total).toBe(portrait.available);
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(canvas(page)).toHaveAttribute('data-page', '2');
  await page.getByRole('button', { name: 'Previous page' }).click();
  await expect(canvas(page)).toHaveAttribute('data-page', '1');
  expect(await geometry()).toEqual(portrait);
});

test('navigation, zoom and tool controls fit their panels at double text size', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openPages(page, `${'Dokument'.repeat(25)}.pdf`);
  await page.addStyleTag({ content: ':root { font-size: 200% }' });
  for (const width of [320, 901]) {
    await page.setViewportSize({ width, height: 568 });
    const overflowingControls = () => page.locator('#sidebar').evaluate(sidebar => {
      return Array.from(sidebar.querySelectorAll('button, select, .page-info'))
        .filter(element => {
          const panel = element.closest('.card')!.getBoundingClientRect();
          const rect = element.getBoundingClientRect();
          if (!rect.width) return false;
          return rect.left < panel.left || rect.right > panel.right ||
            (element.tagName === 'BUTTON' && element.scrollWidth > element.clientWidth + 1);
        })
        .map(element => element.getAttribute('aria-label') || element.textContent);
    });
    await page.getByRole('button', { name: 'Text tool' }).click();
    await expect.poll(overflowingControls).toEqual([]);
    await page.getByRole('button', { name: 'Shape', exact: true }).click();
    await expect.poll(overflowingControls).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.getByRole('button', { name: 'Next page' }).press('Enter');
  await expect(canvas(page)).toHaveAttribute('data-page', '2');
});

test('print retains the entire preview at fixed zoom', async ({ page, browserName }, testInfo) => {
  await page.setViewportSize({ width: 630, height: 450 });
  await openPages(page);
  await zoomPortrait(page);
  for (const landscape of [false, true]) {
    if (landscape) {
      await page.getByRole('button', { name: 'Next page' }).click();
      await expect(canvas(page)).toHaveAttribute('data-page', '2');
    }
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('#sidebar')).toBeHidden();
    const geometry = await canvas(page).evaluate((element: HTMLCanvasElement) => {
      const preview = document.querySelector('#main-preview')!.getBoundingClientRect();
      const bounds = element.getBoundingClientRect();
      return { width: bounds.width, height: bounds.height, available: preview.width };
    });
    expect(geometry.width).toBeGreaterThan(1);
    expect(geometry.height).toBeGreaterThan(1);
    expect(geometry.width).toBeLessThanOrEqual(geometry.available);
    if (browserName === 'chromium') {
      const path = testInfo.outputPath(landscape ? 'print-landscape.pdf' : 'print-portrait.pdf');
      await mkdir(dirname(path), { recursive: true });
      const margin = { top: '10mm', right: '10mm', bottom: '10mm', left: '10mm' };
      await page.pdf({ path, format: 'A4', landscape, margin });
      expect(execFileSync('pdfinfo', [path], { encoding: 'utf8' })).toMatch(/^Pages:\s+1$/m);
      const raster = execFileSync('pdftoppm', ['-singlefile', '-r', '36', path]);
      const header = raster.toString('ascii', 0, 64).match(/^P6\n(\d+) (\d+)\n255\n/)!;
      const width = Number(header[1]);
      const height = Number(header[2]);
      const corners = [0, 0, 0, 0];
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const start = header[0].length + (y * width + x) * 3;
          const [red, green, blue] = raster.subarray(start, start + 3);
          if (x < width / 2 && y < height / 2 && red < 20 && green > 100 && blue < 20) corners[0]++;
          if (x > width / 2 && y < height / 2 && red > 120 && green < 20 && blue > 140) corners[1]++;
          if (x < width / 2 && y > height / 2 && red > 200 && green < 20 && blue < 20) corners[2]++;
          if (x > width / 2 && y > height / 2 && red < 20 && green < 20 && blue > 200) corners[3]++;
        }
      }
      expect(Math.min(...corners), 'colored patch near every edge').toBeGreaterThan(15);
    }
    await page.emulateMedia({ media: 'screen' });
  }
});

test('sidebar resizer adjusts width by pointer and keyboard and updates fit-width preview', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  await openPages(page);
  await page.locator('#zoomSelect').selectOption('fit-width');
  const sidebar = page.locator('#sidebar');
  const resizer = page.locator('#sidebarResizer');
  await expect(sidebar).toHaveCSS('width', '460px');
  await expect(resizer).toHaveAttribute('aria-valuenow', '460');
  const initialCanvasWidth = (await canvas(page).boundingBox())!.width;

  const box = (await resizer.boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;

  // Non-primary click, stray move, and stray pointerup are ignored.
  await page.mouse.move(cx, cy);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(cx + 80, cy);
  await page.mouse.up({ button: 'right' });
  await expect(sidebar).toHaveCSS('width', '460px');

  // Pointer drag widens the sidebar and shrinks the fit-width canvas.
  await page.mouse.move(cx, cy);
  await page.mouse.down({ button: 'left' });
  await page.mouse.move(cx + 120, cy);
  await page.mouse.up({ button: 'left' });
  await expect(sidebar).toHaveCSS('width', '585px');
  await expect(resizer).toHaveAttribute('aria-valuenow', '585');
  await expect.poll(async () => (await canvas(page).boundingBox())!.width).toBeLessThan(initialCanvasWidth);

  // Pointer cancel stops an active drag.
  const box2 = (await resizer.boundingBox())!;
  await resizer.dispatchEvent('pointerdown', { button: 0, pointerId: 1, clientX: box2.x + 5, clientY: cy });
  await resizer.dispatchEvent('pointermove', { pointerId: 1, clientX: box2.x - 40, clientY: cy });
  await resizer.dispatchEvent('pointercancel', { pointerId: 1 });
  const afterCancel = (await sidebar.boundingBox())!.width;
  expect(afterCancel).toBeLessThan(585);

  // Keyboard resizing, clamping, ignored keys, and double-click reset.
  await resizer.focus();
  await resizer.press('a');
  await resizer.press('ArrowRight');
  await expect(resizer).toHaveAttribute('aria-valuenow', String(Math.round(afterCancel) + 20));
  await resizer.press('Shift+ArrowLeft');
  await expect(resizer).toHaveAttribute('aria-valuenow', String(Math.round(afterCancel) + 20 - 50));
  await resizer.press('Home');
  await expect(sidebar).toHaveCSS('width', '300px');
  await resizer.press('End');
  await expect(sidebar).toHaveCSS('width', '720px');
  await resizer.dblclick();
  await expect(sidebar).toHaveCSS('width', '460px');
  await expect.poll(async () => (await canvas(page).boundingBox())!.width).toBeCloseTo(initialCanvasWidth, 1);

  // Narrow viewport and print hide the resizer.
  await page.setViewportSize({ width: 900, height: 700 });
  await expect(resizer).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.emulateMedia({ media: 'print' });
  await expect(resizer).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
});
