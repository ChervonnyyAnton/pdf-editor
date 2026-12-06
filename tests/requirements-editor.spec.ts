import { test, expect, type Page } from './test-fixtures';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import fontkit from '@pdf-lib/fontkit';
import { decodePDFRawStream, degrees, PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, rgb } from 'pdf-lib';

// These acceptance flows perform several real file parses, exports and reloads.
test.describe.configure({ timeout: 60000 });

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const canvas = (page: Page) => page.locator('#pdfCanvas');

async function source(name = 'acceptance.pdf', sizes: [number, number][] = [[400, 240], [240, 320]]) {
  const doc = await PDFDocument.create();
  for (const [index, size] of sizes.entries()) {
    const sheet = doc.addPage(size);
    sheet.drawRectangle({ x: 0, y: 0, width: size[0], height: size[1], color: rgb(1, 1, 1) });
    sheet.drawText('Source ' + (index + 1), { x: 3, y: 12, size: 7 });
  }
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

async function open(page: Page, file?: Awaited<ReturnType<typeof source>>) {
  await page.goto('./');
  await page.locator('#disclaimerCheckbox').uncheck();
  const input = file ?? await source();
  await page.locator('#fileInput').setInputFiles(input);
  await expect(canvas(page)).toHaveAttribute('data-page', '1');
  return input;
}

async function download(page: Page, byKeyboard = false) {
  const next = page.waitForEvent('download');
  const exportButton = page.locator('#exportBtn');
  if (byKeyboard) await exportButton.press('Enter');
  else await exportButton.click();
  const file = await next;
  return { name: file.suggestedFilename(), bytes: await readFile((await file.path())!) };
}

async function inspectText(page: Page, bytes: Buffer) {
  return page.evaluate(async base64 => {
    const pdfjs = await import(new URL('./assets/pdf.min.mjs', location.href).href);
    pdfjs.GlobalWorkerOptions.workerSrc ||= new URL('./assets/pdf.worker.min.mjs', location.href).href;
    const task = pdfjs.getDocument({ data: Uint8Array.from(atob(base64), c => c.charCodeAt(0)) });
    try {
      const doc = await task.promise;
      const results = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const sheet = await doc.getPage(i);
        const items = (await sheet.getTextContent()).items.filter(item => item.str);
        results.push(items.map(item => ({
          text: item.str, x: item.transform[4], y: item.transform[5], size: item.height * sheet.userUnit
        })));
      }
      return results;
    } finally {
      await task.destroy();
    }
  }, bytes.toString('base64'));
}

async function configure(page: Page, mutate: (config: any) => void) {
  const input = page.locator('#configTextarea');
  if (!await input.isVisible()) await button(page, 'Edit configuration').click();
  const next = JSON.parse(await input.inputValue());
  mutate(next);
  await input.fill(JSON.stringify(next));
  await button(page, 'Save configuration').click();
}

async function addText(page: Page, value: string) {
  await page.locator('[data-tool=text]').click();
  await page.locator('#textInput').fill(value);
  await button(page, 'Apply text to PDF').click();
  await expect(page.locator('#textInput')).toHaveValue('');
  await expect(canvas(page)).toHaveAttribute('data-page', /\d/);
}

function streams(doc: PDFDocument, index: number) {
  const contents = doc.getPage(index).node.Contents()!;
  const parts = contents instanceof PDFArray ? contents.asArray() : [contents];
  return parts.map(ref => {
    const stream = doc.context.lookup(ref, PDFRawStream);
    return Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1');
  }).join('\n');
}

test('recovers corrupt preferences and atomically validates, reloads and saves settings', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('pdfEditorConfig')) localStorage.setItem('pdfEditorConfig', '{');
  });
  await page.goto('./?debug=true');
  await expect(page.locator('#debugPanel')).toContainText('Ignoring saved configuration');
  await expect(page.locator('[data-tool=select]')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Edit configuration').click();
  const input = page.locator('#configTextarea');
  await expect(button(page, 'Edit configuration')).toHaveAttribute('aria-expanded', 'true');
  await expect(input).toBeFocused();
  const defaults = JSON.parse(await input.inputValue());
  const partial = { app: {}, editor: { text: { fonts: ['courier'], defaultFont: 'courier' } }, disclaimer: { text: 'Partial defaults' } };
  await input.fill(JSON.stringify(partial));
  await button(page, 'Save configuration').click();
  await expect(page.locator('#disclaimerText')).toHaveValue('Partial defaults');
  expect(await page.locator('#textFont').inputValue()).toBe('courier');
  expect(await page.locator('#textSize option').count()).toBe(defaults.editor.text.sizes.length);
  for (const invalid of [
    { text: { fonts: [] } }, { text: { fonts: ['missing'] } }, { text: { sizes: [] } },
    { text: { sizes: ['0pt'] } }, { annotations: { shape: { types: ['triangle'] } } },
  ]) {
    await input.fill(JSON.stringify({ ...partial, editor: invalid }));
    await button(page, 'Save configuration').click();
    await expect(page.getByRole('alert')).toContainText('Could not save configuration');
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(input).toBeFocused();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('pdfEditorConfig')!))).toEqual(partial);
    await button(page, 'Reload configuration').click();
    await expect(page.locator('#configError')).toBeHidden();
    await expect(input).toHaveAttribute('aria-invalid', 'false');
    expect(JSON.parse(await input.inputValue()).editor.text.fonts).toEqual(['courier']);
  }
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('QuotaExceededError', 'QuotaExceededError'); };
  });
  await input.fill(JSON.stringify({ ...partial, disclaimer: { text: 'Must not replace' } }));
  await button(page, 'Save configuration').click();
  await expect(page.locator('#configError')).toContainText('QuotaExceededError');
  await expect(page.locator('#disclaimerText')).toHaveValue('Partial defaults');
  await page.reload();
  await expect(page.locator('#disclaimerText')).toHaveValue('Partial defaults');
});

test('file picker, keyboard and drop states support repeated uppercase files and three size units', async ({ page }, testInfo) => {
  await page.goto('./');
  await page.locator('#disclaimerCheckbox').uncheck();
  const zone = page.locator('#uploadZone');
  const file = await source('SAME.PDF', [[200, 120]]);
  const filePath = testInfo.outputPath(file.name);
  await writeFile(filePath, file.buffer);
  await page.locator('#debugToggle').click();
  // Keep one interception alive for the whole sequence. Switching Firefox's
  // native picker interception off/on between activations can lose the event.
  page.on('filechooser', chooser => chooser.setFiles(filePath));
  let opened = 0;
  for (const action of ['click', 'Enter', 'Space']) {
    if (action === 'click') await zone.click();
    else await zone.press(action);
    opened++;
    await expect.poll(async () => ((await page.locator('#debugPanel').textContent())!.match(/PDF opened: page count 1/g) || []).length).toBe(opened);
    await expect(canvas(page)).toHaveAttribute('data-page', '1');
    await expect(page.locator('#fileName')).toHaveText('SAME.PDF');
  }
  await zone.dispatchEvent('dragover');
  await expect(zone).toHaveClass(/dragover/);
  await zone.dispatchEvent('dragleave');
  await expect(zone).not.toHaveClass(/dragover/);
  await zone.evaluate(element => element.dispatchEvent(new DragEvent('drop', { dataTransfer: new DataTransfer(), bubbles: true })));
  await expect(page.locator('#fileName')).toHaveText('SAME.PDF');
  await zone.evaluate((element, base64) => {
    const transfer = new DataTransfer();
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    transfer.items.add(new File([bytes], 'first.pdf'));
    transfer.items.add(new File([bytes], 'second.pdf'));
    element.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true }));
  }, file.buffer.toString('base64'));
  await expect(page.locator('#fileName')).toHaveText('first.pdf');

  const tiny = await PDFDocument.create();
  tiny.addPage([100, 100]);
  const small = Buffer.from(await tiny.save());
  for (const [size, expected] of [[small.length, small.length + ' B'], [2048, '2.0 KB'], [1048576, '1.0 MB']] as const) {
    const marker = small.lastIndexOf('startxref');
    const bytes = Buffer.concat([small.subarray(0, marker), Buffer.alloc(size - small.length, 32), small.subarray(marker)]);
    const input = { ...file, buffer: bytes };
    await page.locator('#fileInput').setInputFiles(input);
    await expect(page.locator('#fileSize')).toHaveText(' (' + expected + ')');
  }
});

test('the 50 MiB file limit includes its boundary and invalid replacements preserve edited data', async ({ page }) => {
  test.setTimeout(60000);
  const original = await open(page);
  await addText(page, 'Keep this edit');
  const unchanged = (await download(page)).bytes;
  const noPages = await PDFDocument.create();
  const emptyDocument = Buffer.from(await noPages.save({ addDefaultPage: false }));
  const encrypted = Buffer.from(await readFile(new URL('./fixtures/password-protected.pdf.base64', import.meta.url), 'utf8'), 'base64');
  const rejected = [
    { name: 'no-pages.pdf', bytes: emptyDocument, message: 'Could not open the PDF' },
    { name: 'locked.pdf', bytes: encrypted, message: 'Password-protected PDFs' },
    { name: 'bad.txt', bytes: original.buffer, message: 'Only PDF files are allowed' },
    { name: 'empty.pdf', bytes: Buffer.alloc(0), message: 'the file is empty' },
    { name: 'corrupt.pdf', bytes: Buffer.from('Not a PDF'), message: 'Could not open the PDF' },
  ];
  for (const candidate of rejected) {
    await page.locator('#fileInput').setInputFiles({ ...original, name: candidate.name, buffer: candidate.bytes });
    await expect(page.locator('.toast.error').last()).toContainText(candidate.message);
    await expect(page.locator('#fileName')).toHaveText(original.name);
    expect((await download(page)).bytes.equals(unchanged)).toBe(true);
  }

  // Place the padding directly before startxref. Original object offsets stay
  // valid, and the end-of-file marker stays within the reader's scan window.
  for (const extra of [1, 0]) {
    await page.evaluate(({ base64, extra }) => {
      const base = atob(base64);
      const marker = base.lastIndexOf('startxref');
      const bytes = Uint8Array.from(base, c => c.charCodeAt(0));
      const padding = new Uint8Array(50 * 1024 ** 2 + extra - bytes.length).fill(32);
      const transfer = new DataTransfer();
      transfer.items.add(new File([bytes.subarray(0, marker), padding, bytes.subarray(marker)], 'limit.pdf', { type: 'application/pdf' }));
      document.querySelector('#uploadZone')!.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true }));
    }, { base64: original.buffer.toString('base64'), extra });
    if (extra) {
      await expect(page.locator('.toast.error').last()).toContainText('File is too large');
      expect((await download(page)).bytes.equals(unchanged)).toBe(true);
    } else {
      await expect(page.locator('#fileName')).toHaveText('limit.pdf', { timeout: 25000 });
      await expect(page.locator('#fileSize')).toHaveText(' (50.0 MB)');
      await expect(canvas(page)).toHaveAttribute('data-page', '1');
      await expect(page.locator('#undoBtn')).toBeDisabled();
    }
  }
});

test('page navigation and rotation stay local to each page and honor disabled controls', async ({ page }) => {
  const input = await open(page);
  const previous = button(page, 'Previous page');
  const next = button(page, 'Next page');
  const rotate = button(page, 'Rotate page');
  await expect(previous).toBeDisabled();
  await next.click();
  await expect(canvas(page)).toHaveAttribute('data-page', '2');
  await expect(next).toBeDisabled();
  await rotate.click();
  const turned = await PDFDocument.load((await download(page)).bytes);
  expect(turned.getPages().map(sheet => sheet.getRotation().angle)).toEqual([0, 90]);
  for (let i = 0; i < 3; i++) await rotate.click();
  expect((await download(page)).bytes.equals(input.buffer)).toBe(true);
  await previous.click();
  await expect(canvas(page)).toHaveAttribute('data-page', '1');
  for (const tool of ['select', 'text', 'shape', 'underline', 'highlight']) {
    await page.locator('[data-tool=' + tool + ']').click();
    await expect(page.locator('[data-tool][aria-pressed=true]')).toHaveCount(1);
    await expect(page.locator('[data-tool=' + tool + ']')).toHaveAttribute('aria-pressed', 'true');
  }
  await canvas(page).click({ position: { x: 20, y: 20 } });
  await expect(page.locator('#canvasGuide')).toBeVisible();
  await configure(page, config => {
    config.editor.page = { navigation: false, zoom: false, rotation: false, defaultZoom: '1' };
    config.editor.annotations.highlight.enabled = false;
    config.disclaimer.enabled = false;
  });
  await expect(previous).toBeDisabled();
  await expect(next).toBeDisabled();
  await expect(rotate).toBeDisabled();
  await expect(page.locator('#zoomSelect')).toBeDisabled();
  await expect(page.locator('[data-tool=highlight]')).toBeHidden();
  await expect(page.locator('[data-tool=select]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#canvasGuide')).toBeHidden();
  await page.locator('#resetBtn').click();
  await expect(page.locator('#zoomSelect')).toHaveValue('1');
  await expect(page.locator('#noFileMessage')).toBeVisible();
  await expect(page.locator('#disclaimerCheckbox')).not.toBeChecked();
  await expect(page.locator('#exportBtn')).toBeDisabled();
});

test('fit width responds to resize up to 300 percent and fixed zoom preserves the viewport size', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  await open(page, await source('mixed.pdf', [[600, 240], [100, 80]]));
  const w = () => canvas(page).evaluate(el => el.getBoundingClientRect().width);
  const initial = await w();
  await page.setViewportSize({ width: 1300, height: 760 });
  await expect.poll(w).toBeGreaterThan(initial + 150);
  await page.locator('#zoomSelect').selectOption('1.25');
  await expect.poll(w).toBe(750);
  await page.setViewportSize({ width: 1100, height: 760 });
  await expect.poll(w).toBe(750);
  await button(page, 'Next page').click();
  await expect(canvas(page)).toHaveAttribute('data-page', '2');
  await page.locator('#zoomSelect').selectOption('fit-width');
  await expect.poll(w).toBe(300);
});

test('keyboard placement announces coordinates and clears interrupted or secondary gestures', async ({ page }) => {
  await page.goto('./');
  await page.locator('.skip-link').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main-preview')).toBeFocused();
  await open(page, await source('keyboard.pdf', [[200, 160]]));
  await page.locator('#zoomSelect').selectOption('1');
  await expect(canvas(page)).toHaveCSS('width', '200px');
  const target = canvas(page);
  await page.locator('[data-tool=shape]').press('Enter');
  await target.click({ button: 'right', position: { x: 8, y: 10 } });
  await page.keyboard.press('Escape');
  await expect(page.locator('#canvasGuide')).toBeHidden();
  await target.click({ position: { x: 10, y: 15 } });
  await expect(page.locator('#canvasGuide')).toBeVisible();
  await target.dispatchEvent('pointercancel', { pointerId: 99, isPrimary: false });
  await expect(page.locator('#canvasGuide')).toBeVisible();
  await target.dispatchEvent('pointercancel', { pointerId: 1, isPrimary: true });
  await expect(page.locator('#canvasGuide')).toBeHidden();
  await expect(page.locator('#undoBtn')).toBeDisabled();
  await target.press('Space');
  await target.press('Shift+ArrowLeft');
  await expect(page.locator('#placementStatus')).toContainText('45% from the left');
  await target.press('Escape');
  await expect(page.locator('#placementStatus')).toBeEmpty();
  await target.press('ArrowLeft');
  await expect(page.locator('#placementStatus')).toContainText('50% from the left');
  await target.press('Escape');
  await page.locator('[data-tool=text]').press('Enter');
  await target.press('Shift+ArrowRight');
  await target.press('Shift+ArrowUp');
  await target.press('Space');
  await expect(page.locator('#textInput')).toBeFocused();
  await page.keyboard.type('Keyed');
  await button(page, 'Apply text to PDF').press('Enter');
  await expect(page.locator('#textInput')).toHaveValue('');
  const [items] = await inspectText(page, (await download(page, true)).bytes);
  expect(items.find(item => item.text === 'Keyed')).toMatchObject({ x: 110, y: 90, size: 10 });

  // The export can finish before PDF.js publishes the new pointer coordinate space.
  await expect(target).toHaveAttribute('data-page', '1');
  await page.locator('[data-tool=shape]').click();
  const box = (await target.boundingBox())!;
  await page.mouse.move(box.x + 150, box.y + 100);
  await page.mouse.down();
  await expect(page.locator('#canvasGuide')).toBeVisible();
  const guideBefore = await page.locator('#canvasGuide').boundingBox();
  await target.dispatchEvent('pointermove', { pointerId: 99, isPrimary: false, clientX: box.x, clientY: box.y });
  expect(await page.locator('#canvasGuide').boundingBox()).toEqual(guideBefore);
  await page.mouse.move(box.x - 15, box.y - 20);
  await expect(page.locator('#canvasGuide')).toHaveCSS('left', '0px');
  await expect(page.locator('#canvasGuide')).toHaveCSS('top', '0px');
  await page.mouse.up();
  await expect(target).toHaveAttribute('data-page', '1');
  expect(streams(await PDFDocument.load((await download(page)).bytes), 0)).toContain('150 0 l');
});

test('validates glyphs and retries a failed font without losing a newer draft or sending document data', async ({ page }) => {
  const sent: { url: string, method: string, body: string | null }[] = [];
  page.on('request', req => {
    if (/^https?:/.test(req.url())) sent.push({ url: req.url(), method: req.method(), body: req.postData() });
  });
  const doc = await PDFDocument.create();
  const sheet = doc.addPage([400, 240]);
  const field = doc.getForm().createTextField('Private field');
  field.setText('Private field value');
  field.addToPage(sheet, { x: 20, y: 180, width: 80, height: 18 });
  await doc.attach(new Uint8Array([1, 2, 3]), 'Private-attachment.txt');
  const upload = { name: 'Private-note.PDF', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
  await open(page, upload);
  await configure(page, settings => { settings.disclaimer.enabled = false; });
  await page.locator('[data-tool=text]').click();
  const draft = page.locator('#textInput');
  const apply = button(page, 'Apply text to PDF');
  await page.route('**/DejaVuSans.ttf', route => route.fulfill({ status: 503, body: '' }), { times: 1 });
  await draft.fill('Привет');
  await apply.click();
  await expect(page.locator('.toast.error').last()).toContainText('Could not load the PDF font');
  await expect(draft).toHaveValue('Привет');
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/DejaVuSans.ttf', async route => { await gate; await route.continue(); }, { times: 1 });
  try {
    await apply.click();
    await expect(page.locator('#exportBtn')).toBeDisabled();
    await draft.fill('Newer draft');
  } finally {
    release();
  }
  await expect(page.locator('#undoBtn')).toBeEnabled();
  await expect(draft).toHaveValue('Newer draft');
  const saved = (await download(page)).bytes;
  const [items] = await inspectText(page, saved);
  expect(items.find(item => item.text === 'Привет')).toMatchObject({ x: 100, y: 120, size: 10 });
  expect(items.map(item => item.text)).not.toContain('Newer draft');
  await draft.fill('漢字');
  await apply.click();
  await expect(page.locator('.toast.error').last()).toContainText('The PDF font does not contain some of the characters.');
  await expect(draft).toHaveValue('漢字');
  expect((await download(page)).bytes.equals(saved)).toBe(true);
  const origin = new URL(page.url()).origin;
  expect(sent.filter(req => new URL(req.url).origin !== origin || req.method !== 'GET' || req.body || /Private|%D0%9F/i.test(req.url))).toEqual([]);
  const storage = await page.evaluate(() => ({ keys: Object.keys(localStorage), contents: JSON.stringify(localStorage) }));
  expect(storage.keys).toEqual(['pdfEditorConfig']);
  expect(storage.contents).not.toMatch(/Private|Привет|Newer draft/);
});

test('applies all standard typefaces and rejects a single glyph outside horizontal or vertical bounds', async ({ page }) => {
  await open(page, await source('font.pdf', [[400, 240]]));
  const target = canvas(page);
  await page.locator('#zoomSelect').selectOption('1');
  await expect(target).toHaveCSS('width', '400px');
  for (const face of ['helvetica', 'times', 'courier']) {
    await page.locator('[data-tool=text]').click();
    await page.locator('#textFont').selectOption(face);
    await page.locator('#textInput').fill(face);
    await button(page, 'Apply text to PDF').click();
    await expect(page.locator('#textInput')).toHaveValue('');
    await expect(target).toHaveAttribute('data-page', '1');
  }
  const result = (await download(page)).bytes;
  const document = await PDFDocument.load(result);
  const fonts = document.getPage(0).node.Resources()!.lookup(PDFName.of('Font'));
  const names = fonts.entries().map(([, ref]) => document.context.lookup(ref).get(PDFName.of('BaseFont')).toString());
  expect(names).toEqual(expect.arrayContaining(['/Helvetica', '/Times-Roman', '/Courier']));
  for (const position of [{ x: 399, y: 100 }, { x: 100, y: 1 }]) {
    await target.click({ position });
    await page.locator('#textInput').fill('W');
    await button(page, 'Apply text to PDF').click();
    await expect(page.locator('.toast.error').last()).toContainText('room');
    await expect(page.locator('#textInput')).toHaveValue('W');
    expect((await download(page)).bytes.equals(result)).toBe(true);
  }
});

test('undo follows cross-page creation order while preserving the rotation and original content', async ({ page }) => {
  await open(page);
  await addText(page, 'First edit');
  await button(page, 'Next page').click();
  await expect(canvas(page)).toHaveAttribute('data-page', '2');
  await button(page, 'Rotate page').click();
  await expect(canvas(page)).toHaveAttribute('data-page', '2');
  await addText(page, 'Second edit');
  await button(page, 'Previous page').click();
  await page.locator('#undoBtn').click();
  const result = (await download(page)).bytes;
  const raw = await PDFDocument.load(result);
  expect(raw.getPages().map(sheet => sheet.getRotation().angle)).toEqual([0, 90]);
  expect((await inspectText(page, result)).map(items => items.map(item => item.text))).toEqual([
    ['Source 1', 'First edit'], ['Source 2']
  ]);
  await page.locator('#undoBtn').click();
  await expect(page.locator('#undoBtn')).toBeDisabled();
  expect((await inspectText(page, (await download(page)).bytes)).map(items => items.map(item => item.text))).toEqual([
    ['Source 1'], ['Source 2']
  ]);
});

test('clock-controlled notifications, diagnostics and export URLs have bounded lifetimes', async ({ page }) => {
  const file = await source('Unsafe:part?'.repeat(12) + '.PDF');
  await page.addInitScript(() => {
    const urls = new Map<string, string>();
    const create = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = blob => {
      const url = create(blob);
      urls.set(url, (blob as Blob).type);
      if ((blob as Blob).type === 'application/pdf') document.body.dataset.createdPdf = url;
      return url;
    };
    URL.revokeObjectURL = url => {
      if (urls.get(url) === 'application/pdf') document.body.dataset.revokedPdf = url;
      revoke(url);
    };
  });
  await page.clock.install();
  await open(page, file);
  await page.locator('#debugToggle').click();
  await expect(page.locator('#debugPanel')).toContainText('Debug mode enabled');
  await page.locator('[data-tool=text]').click();
  await expect(page.locator('#debugPanel')).toContainText(/\d{1,2}:\d{2}.*Tool: Text/);
  await page.locator('#debugPanel').evaluate(el => { el.textContent = 'Z'.repeat(16010); });
  await page.locator('[data-tool=shape]').click();
  expect((await page.locator('#debugPanel').textContent())!.length).toBe(16000);
  await expect(page.locator('#debugPanel')).toContainText('Tool: Shape');
  const result = await download(page);
  expect(result.name).toBe('edited_' + file.name.slice(0, -4).replace(/[:?]/g, '_').slice(0, 100) + '.pdf');
  expect(result.bytes.equals(file.buffer)).toBe(true);
  const url = await page.locator('body').getAttribute('data-created-pdf');
  expect(url).toMatch(/^blob:/);
  await page.clock.fastForward(4000);
  await expect(page.locator('.toast')).toHaveCount(0);
  expect(await page.locator('body').getAttribute('data-revoked-pdf')).toBeNull();
  await page.clock.fastForward(30000);
  await expect(page.locator('body')).toHaveAttribute('data-revoked-pdf', url!);
  await page.locator('#fileInput').setInputFiles({ ...file, name: 'Review.pdf.PDF' });
  await expect(page.locator('#fileName')).toHaveText('Review.pdf.PDF');
  expect((await download(page)).name).toBe('edited_Review.pdf');
});

test('banner dimensions use physical units and stay inside differently rotated and cropped pages', async ({ page }) => {
  test.setTimeout(90000);
  const doc = await PDFDocument.create();
  doc.addPage([400, 240]);
  const rotated = doc.addPage([500, 400]);
  rotated.setCropBox(40, 50, 200, 100);
  rotated.setRotation(degrees(90));
  rotated.node.set(PDFName.of('UserUnit'), doc.context.obj(2));
  const input = { name: 'units.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
  await open(page, input);
  for (const width of ['72pt', '96px', '25.4mm', '2.54cm', '1in', '999%']) {
    await configure(page, config => {
      config.disclaimer.enabled = true;
      config.disclaimer.text = 'X🚫\uFE0F\u0000';
      config.disclaimer.pdf.width = width;
      config.disclaimer.pdf.padding = '2pt';
      config.disclaimer.pdf.fontSize = '100pt';
      config.disclaimer.pdf.position = 'top';
      config.disclaimer.pdf.bgColor = 'invalid-color-name';
    });
    const bytes = (await download(page)).bytes;
    const pdf = await PDFDocument.load(bytes);
    const fallback = width === '999%';
    for (let index = 0; index < 2; index++) {
      const content = streams(pdf, index);
      const expectedWidth = index === 0 ? (fallback ? 392 : 72) : (fallback ? 96 : 36);
      expect(content).toMatch(new RegExp('^' + expectedWidth + ' 0 l$', 'm'));
      expect(content).toContain('1 1 1 rg');
    }
    const text = await inspectText(page, bytes);
    expect(text[0].at(-1).text).toBe('X⊘');
    expect(text[1].at(-1).text).toBe('X⊘');
    expect(text[0].at(-1).size).toBeLessThanOrEqual(48);
    expect(text[1].at(-1).size).toBeLessThanOrEqual(48);
  }
  await page.locator('#disclaimerText').fill('   ');
  await page.locator('#disclaimerText').press('Tab');
  expect((await download(page)).bytes.equals(input.buffer)).toBe(true);
});

test('a diagram gesture below the threshold stays pending and a reversed arrow keeps both head strokes', async ({ page }) => {
  await open(page, await source('arrow.pdf', [[240, 160]]));
  await page.locator('#zoomSelect').selectOption('1');
  await expect(canvas(page)).toHaveCSS('width', '240px');
  await page.locator('[data-tool=shape]').click();
  await page.locator('#shapeType').selectOption('arrow');
  const el = canvas(page);
  const box = (await el.boundingBox())!;
  await page.mouse.move(box.x + 100, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 99, box.y + 60);
  await page.mouse.up();
  await expect(page.locator('#undoBtn')).toBeDisabled();
  await expect(page.locator('#canvasGuide')).toBeVisible();
  await el.click({ position: { x: 50, y: 60 } });
  const doc = await PDFDocument.load((await download(page)).bytes);
  const ops = streams(doc, 0);
  const segments = Array.from(ops.matchAll(/^([\d.]+) ([\d.]+) m\n([\d.]+) ([\d.]+) l\nS$/gm), match => match.slice(1).map(Number));
  expect(segments, ops).toHaveLength(3);
  // A pointing device can round a CSS click to the nearest physical pixel.
  for (const [index, [x1, y1, x2, y2]] of segments.entries()) {
    const [startX, startY] = [[100, 100], [58.66, 95], [58.66, 105]][index];
    expect(Math.abs(x1 - startX)).toBeLessThanOrEqual(1);
    expect(Math.abs(y1 - startY)).toBeLessThanOrEqual(1);
    expect(Math.abs(x2 - 50)).toBeLessThanOrEqual(1);
    expect(Math.abs(y2 - 100)).toBeLessThanOrEqual(1);
  }
  await configure(page, config => {
    config.disclaimer.enabled = false;
    config.editor.annotations.highlight.defaultColor = '#0000ff';
    config.editor.annotations.highlight.opacity = 0.25;
  });
  await page.locator('[data-tool=highlight]').click();
  await expect(el).toHaveAttribute('data-page', '1');
  await el.scrollIntoViewIfNeeded();
  const target = (await el.boundingBox())!;
  await page.mouse.move(target.x + 70, target.y + 80);
  await page.mouse.down();
  await page.mouse.move(target.x + 72, target.y + 82);
  await page.mouse.up();
  const highlighted = await PDFDocument.load((await download(page)).bytes);
  const states = highlighted.getPage(0).node.Resources()!.lookup(PDFName.of('ExtGState'), PDFDict);
  const alphas = states.entries().map(([, ref]) => highlighted.context.lookup(ref, PDFDict).get(PDFName.of('ca'))?.toString());
  expect(alphas).toContain('0.25');
  expect(streams(highlighted, 0)).toContain('0 0 1 rg');
});

test('failed exports retry cleanly and late completion never downloads the previous session', async ({ page }) => {
  const previous = await open(page);
  await page.evaluate(() => {
    const app = window as any;
    const proto = app.PDFLib.PDFDocument.prototype;
    const save = proto.save;
    const click = HTMLAnchorElement.prototype.click;
    app.downloadedNames = [];
    HTMLAnchorElement.prototype.click = function() {
      if (this.download) app.downloadedNames.push(this.download);
      click.call(this);
    };
    proto.save = async function(...args) {
      if (app.holdSave) {
        app.holdSave = false;
        document.body.dataset.holdingSave = 'true';
        const succeed = await new Promise(resolve => { app.finishSave = resolve; });
        delete document.body.dataset.holdingSave;
        if (!succeed) throw new Error('Controlled output failure');
      }
      return save.apply(this, args);
    };
    app.holdSave = true;
  });
  await page.locator('#disclaimerText').fill('Version A');
  await page.locator('#disclaimerCheckbox').check();
  await expect(page.locator('body')).toHaveAttribute('data-holding-save', 'true');
  await page.locator('#exportBtn').click();
  await expect(page.locator('#exportBtn')).toBeDisabled();
  await page.evaluate(() => (window as any).finishSave(false));
  await expect(page.locator('.toast.error').filter({ hasText: 'PDF export failed' })).toBeVisible();
  expect(await page.evaluate(() => (window as any).downloadedNames)).toEqual([]);
  const retry = await download(page);
  expect((await inspectText(page, retry.bytes))[0].map(item => item.text)).toContain('Version A');
  await page.evaluate(() => { (window as any).holdSave = true; });
  await page.locator('#disclaimerText').fill('Delayed version');
  await page.locator('#disclaimerText').press('Tab');
  await expect(page.locator('body')).toHaveAttribute('data-holding-save', 'true');
  await page.locator('#exportBtn').click();
  await expect(page.locator('#exportBtn')).toBeDisabled();
  await page.locator('#disclaimerCheckbox').uncheck();
  const replacement = await source('second.pdf', [[180, 100]]);
  await page.locator('#fileInput').setInputFiles(replacement);
  await expect(page.locator('#fileName')).toHaveText('second.pdf');
  await page.evaluate(() => (window as any).finishSave(true));
  await expect(page.locator('body')).not.toHaveAttribute('data-holding-save', 'true');
  const latest = await download(page);
  expect(latest.bytes.equals(replacement.buffer)).toBe(true);
  expect(await page.evaluate(() => (window as any).downloadedNames)).toEqual(['edited_' + previous.name, 'edited_second.pdf']);
});

test('reset confirms before discarding edits and undo announces what it removed', async ({ page }) => {
  await open(page);
  await addText(page, 'First');
  await addText(page, 'Second');
  const messages: string[] = [];
  page.on('dialog', dialog => {
    messages.push(dialog.message());
    void (messages.length === 1 ? dialog.dismiss() : dialog.accept());
  });
  await page.locator('#resetBtn').click();
  expect(messages).toEqual(['Discard 2 edits and close the PDF?']);
  await expect(page.locator('#undoBtn')).toBeEnabled();
  await page.locator('#undoBtn').click();
  await expect(page.locator('.toast').last()).toHaveText('Text removed from page 1');
  await page.locator('#resetBtn').click();
  expect(messages).toEqual(['Discard 2 edits and close the PDF?', 'Discard 1 edit and close the PDF?']);
  await expect(page.locator('#noFileMessage')).toBeVisible();
});

test('focus stays on Apply and the page buttons, exact page fractions reach the edge, and at most three notices show', async ({ page }) => {
  await page.goto('./');
  for (let i = 0; i < 4; i++) await page.locator('[data-tool=text]').click();
  await expect(page.locator('.toast')).toHaveCount(3);
  await open(page);
  await page.locator('[data-tool=text]').click();
  await page.locator('#textInput').fill('Keyboard');
  await button(page, 'Apply text to PDF').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#textInput')).toHaveValue('');
  await expect(page.locator('#textInput')).toBeFocused();
  await button(page, 'Next page').focus();
  await page.keyboard.press('Enter');
  await expect(button(page, 'Previous page')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(button(page, 'Next page')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(canvas(page)).toHaveAttribute('data-page', '2');
  // The CLI and MCP choose points by page fraction through the keyboard placement path.
  await page.locator('[data-tool=shape]').click();
  for (const point of [[0, 0], [1, 1]]) {
    await canvas(page).evaluate((surface, detail) => surface.dispatchEvent(new CustomEvent('choosepoint', { detail })), point);
  }
  await expect(page.locator('.toast').last()).toHaveText('Rectangle added');
  const doc = await PDFDocument.load((await download(page)).bytes);
  expect(streams(doc, 1)).toContain('0 0 m\n0 320 l\n240 320 l\n240 0 l\n');
});

test('reset and disposal failures leave an empty editor and permit a new session', async ({ page }) => {
  const initial = await open(page);
  await page.locator('#debugToggle').click();
  await page.evaluate(async base64 => {
    const pdfjs = await import(new URL('./assets/pdf.min.mjs', location.href).href);
    pdfjs.GlobalWorkerOptions.workerSrc ||= new URL('./assets/pdf.worker.min.mjs', location.href).href;
    const task = pdfjs.getDocument({ data: Uint8Array.from(atob(base64), c => c.charCodeAt(0)) });
    await task.promise;
    const proto = Object.getPrototypeOf(task);
    await task.destroy();
    const destroy = proto.destroy;
    proto.destroy = async function() {
      await destroy.call(this);
      throw new Error('Controlled worker cleanup failure');
    };
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function() {
      if (this.name === 'held.pdf') {
        document.body.dataset.heldRead = 'true';
        await new Promise<void>(resolve => window.addEventListener('resume-read', () => resolve(), { once: true }));
        delete document.body.dataset.heldRead;
      }
      return read.call(this);
    };
  }, initial.buffer.toString('base64'));
  await addText(page, 'Before reset');
  await page.locator('#textInput').fill('Draft');
  await page.locator('#fileInput').setInputFiles({ ...initial, name: 'held.pdf' });
  await expect(page.locator('body')).toHaveAttribute('data-held-read', 'true');
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#resetBtn').click();
  await expect(page.locator('#debugPanel')).toContainText('Controlled worker cleanup failure');
  await page.evaluate(() => window.dispatchEvent(new Event('resume-read')));
  await expect(page.locator('body')).not.toHaveAttribute('data-held-read', 'true');
  await expect(page.locator('#noFileMessage')).toBeVisible();
  await expect(page.locator('#textInput')).toHaveValue('');
  await expect(page.locator('#undoBtn')).toBeDisabled();
  await expect(page.locator('#fileInfo')).toBeHidden();
  await page.locator('#disclaimerCheckbox').uncheck();
  await page.locator('#fileInput').setInputFiles(initial);
  await expect(canvas(page)).toHaveAttribute('data-page', '1');
  expect((await download(page)).bytes.equals(initial.buffer)).toBe(true);
});

test('a late completed render cannot replace the selected page and refresh retains identical pixels', async ({ page }) => {
  const input = await open(page);
  await page.evaluate(async base64 => {
    const pdfjs = await import(new URL('./assets/pdf.min.mjs', location.href).href);
    pdfjs.GlobalWorkerOptions.workerSrc ||= new URL('./assets/pdf.worker.min.mjs', location.href).href;
    const task = pdfjs.getDocument({ data: Uint8Array.from(atob(base64), c => c.charCodeAt(0)) });
    const doc = await task.promise;
    const proto = Object.getPrototypeOf(await doc.getPage(1));
    await task.destroy();
    const render = proto.render;
    let once = true;
    proto.render = function(options) {
      const active = render.call(this, options);
      if (!once || this.pageNumber !== 1) return active;
      once = false;
      return {
        cancel: () => active.cancel(),
        promise: active.promise.then(async () => {
          document.body.dataset.renderHeld = 'yes';
          await new Promise<void>(resolve => window.addEventListener('release-render', () => resolve(), { once: true }));
          delete document.body.dataset.renderHeld;
        })
      };
    };
  }, input.buffer.toString('base64'));
  await page.locator('#refreshBtn').click();
  await expect(page.locator('body')).toHaveAttribute('data-render-held', 'yes');
  await button(page, 'Next page').click();
  await expect(canvas(page)).toHaveAttribute('data-page', '2');
  const pixels = () => canvas(page).evaluate((el: HTMLCanvasElement) => el.toDataURL());
  const second = await pixels();
  await page.evaluate(() => window.dispatchEvent(new Event('release-render')));
  await expect(page.locator('body')).not.toHaveAttribute('data-render-held', 'yes');
  await page.locator('#refreshBtn').click();
  await expect(canvas(page)).toHaveAttribute('data-page', '2');
  expect(await pixels()).toBe(second);
  // A page request that finishes after the user moved on is dropped as well.
  await page.evaluate(async base64 => {
    const pdfjs = await import(new URL('./assets/pdf.min.mjs', location.href).href);
    const task = pdfjs.getDocument({ data: Uint8Array.from(atob(base64), c => c.charCodeAt(0)) });
    const proto = Object.getPrototypeOf(await task.promise);
    await task.destroy();
    const getPage = proto.getPage;
    proto.getPage = function(number) {
      proto.getPage = getPage;
      document.body.dataset.pageHeld = 'yes';
      return getPage.call(this, number).then(async result => {
        await new Promise(resolve => window.addEventListener('release-page', resolve, { once: true }));
        delete document.body.dataset.pageHeld;
        return result;
      });
    };
  }, input.buffer.toString('base64'));
  await page.locator('#refreshBtn').click();
  await expect(page.locator('body')).toHaveAttribute('data-page-held', 'yes');
  await button(page, 'Previous page').click();
  await expect(canvas(page)).toHaveAttribute('data-page', '1');
  await page.evaluate(() => window.dispatchEvent(new Event('release-page')));
  await expect(page.locator('body')).not.toHaveAttribute('data-page-held', 'yes');
  await expect(canvas(page)).toHaveAttribute('data-page', '1');
  expect((await download(page)).bytes.equals(input.buffer)).toBe(true);
});

test.describe('high density preview', () => {
  test.use({ deviceScaleFactor: 2 });
  test('limits raster dimensions and area without moving PDF coordinates at DPR two', async ({ page }) => {
    await open(page, await source('large-pages.pdf', [[160, 100], [10000, 80], [3600, 2500], [10000, 0.1]]));
    await page.locator('#zoomSelect').selectOption('1');
    const sizes = () => canvas(page).evaluate((el: HTMLCanvasElement) =>
      [el.width, el.height, el.getBoundingClientRect().width, el.getBoundingClientRect().height]);
    await expect.poll(sizes).toEqual([320, 200, 160, 100]);
    await button(page, 'Next page').click();
    await expect.poll(sizes).toEqual([8192, 66, 10000, 80]);
    await button(page, 'Next page').click();
    await expect.poll(sizes).toEqual([4157, 2887, 3600, 2500]);
    await addText(page, 'DPR note');
    const pages = await inspectText(page, (await download(page)).bytes);
    expect(pages[2].find(item => item.text === 'DPR note')).toMatchObject({ x: 900, y: 1250, size: 10 });
    await button(page, 'Next page').click();
    await expect(canvas(page)).toHaveAttribute('data-page', '4');
    expect((await sizes()).slice(0, 2)).toEqual([8192, 1]);
  });
});

test('download preserves the embedded source font and reproduces the edited preview pixel for pixel', async ({ page }) => {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await readFile('node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf'), { subset: true });
  const sheet = doc.addPage([400, 240]);
  sheet.drawText('Исходный шрифт', { x: 12, y: 170, size: 14, font });
  sheet.drawRectangle({ x: 12, y: 30, width: 35, height: 20, color: rgb(.8, .2, .1) });
  doc.addPage([280, 160]).drawText('Original second page', { x: 10, y: 100, size: 10, font });
  const original = Buffer.from(await doc.save());
  await open(page, { name: 'embedded.pdf', mimeType: 'application/pdf', buffer: original });
  await addText(page, 'Reviewed');
  const { bytes } = await download(page);
  function fontProgram(document: PDFDocument) {
    const dict = document.context.lookup(font.ref, PDFDict);
    const descendants = dict.lookup(PDFName.of('DescendantFonts'), PDFArray);
    const child = descendants.lookup(0, PDFDict);
    const descriptor = child.lookup(PDFName.of('FontDescriptor'), PDFDict);
    return Buffer.from(decodePDFRawStream(descriptor.lookup(PDFName.of('FontFile2'), PDFRawStream)).decode());
  }
  const originalProgram = fontProgram(await PDFDocument.load(original));
  expect(originalProgram.length).toBeGreaterThan(1000);
  expect(fontProgram(await PDFDocument.load(bytes)).equals(originalProgram)).toBe(true);
  expect((await inspectText(page, bytes)).map(items => items.map(item => item.text))).toEqual([
    ['Исходный шрифт', 'Reviewed'], ['Original second page']
  ]);
  const result = await page.evaluate(async base64 => {
    const visible = document.querySelector<HTMLCanvasElement>('#pdfCanvas')!;
    const pdfjs = await import(new URL('./assets/pdf.min.mjs', location.href).href);
    pdfjs.GlobalWorkerOptions.workerSrc ||= new URL('./assets/pdf.worker.min.mjs', location.href).href;
    const task = pdfjs.getDocument({
      data: Uint8Array.from(atob(base64), c => c.charCodeAt(0)),
      standardFontDataUrl: new URL('./assets/standard_fonts/', location.href).href
    });
    try {
      const sheet = await (await task.promise).getPage(1);
      const scale = parseFloat(visible.style.width) / sheet.getViewport({ scale: 1 }).width;
      const viewport = sheet.getViewport({ scale });
      const reference = document.createElement('canvas');
      reference.width = visible.width;
      reference.height = visible.height;
      await sheet.render({ canvas: reference, viewport, transform: [
        reference.width / viewport.width, 0, 0, reference.height / viewport.height, 0, 0
      ] }).promise;
      const pixels = (c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      const left = pixels(visible);
      const right = pixels(reference);
      let differences = 0;
      let ink = 0;
      for (let i = 0; i < left.length; i++) {
        if (left[i] !== right[i]) differences++;
        if (right[i] < 128) ink++;
      }
      return { differences, ink };
    } finally {
      await task.destroy();
    }
  }, bytes.toString('base64'));
  expect(result.ink).toBeGreaterThan(1000);
  expect(result.differences).toBe(0);
});

test('exports visual bidi order and attached marks on a rotated crop', async ({ page }, testInfo) => {
  const doc = await PDFDocument.create();
  const sheet = doc.addPage([320, 300]);
  sheet.setCropBox(30, 35, 220, 200);
  sheet.setRotation(degrees(90));
  await open(page, { name: 'bidi.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) });
  await configure(page, config => {
    config.disclaimer.enabled = false;
    config.disclaimer.pdf.fontSize = '14pt';
    config.disclaimer.pdf.padding = '4pt';
  });
  await page.locator('#zoomSelect').selectOption('1');
  const entries = [
    { text: 'A שָׁלוֹם 123', x: 20, y: 25 },
    { text: 'אב(((גד))) 42 A', x: 20, y: 53 },
    { text: 'A אב سلام 42 B', x: 20, y: 81 },
    { text: 'A \u2067שלום 42\u2069 B', x: 20, y: 109 },
    { text: 'A (OK) \u202eXYZ\u202c B', x: 20, y: 137 },
  ];
  const wrapped = { text: 'ABCDEFGH שָׁלוֹם 123 X\nplain', x: 112, y: 158 };
  const banner = 'A שָׁלוֹם 123';
  await page.locator('[data-tool=text]').click();
  await page.locator('#textSize').selectOption('14pt');
  for (const { text, x, y } of [...entries, wrapped]) {
    await expect(canvas(page)).toHaveCSS('width', '200px');
    await expect(canvas(page)).toHaveAttribute('data-page', '1');
    await canvas(page).click({ position: { x, y } });
    await page.locator('#textInput').fill(text);
    await button(page, 'Apply text to PDF').click();
    await expect(page.locator('#textInput')).toHaveValue('');
  }
  await page.locator('#disclaimerText').fill(banner);
  await page.locator('#disclaimerPosition').selectOption('bottom');
  await page.locator('#disclaimerColor').fill('#000000');
  await page.locator('#disclaimerCheckbox').check();

  const { bytes } = await download(page);
  const rendered = await PDFDocument.load(bytes);
  const actualText = [...streams(rendered, 0).matchAll(/\/ActualText <([\dA-F]+)>/g)]
    .map(([, hex]) => PDFHexString.of(hex).decodeText());
  expect(actualText).toEqual([...entries.map(entry => entry.text), 'ABCDEFGH ', 'שָׁלוֹם 123 X', banner]);

  const path = testInfo.outputPath('bidi.pdf');
  await writeFile(path, bytes);
  const raster = execFileSync('pdftoppm', ['-singlefile', '-cropbox', '-gray', '-r', '288', path]);
  const header = /^P5\s+(\d+)\s+(\d+)\s+255\n/.exec(raster.toString('latin1', 0, 40))!;
  expect(header.slice(1).map(Number)).toEqual([800, 880]);
  const actual = raster.subarray(header[0].length);
  const rows = [...entries,
    { text: 'ABCDEFGH', y: wrapped.y },
    { text: 'שָׁלוֹם 123 X', y: wrapped.y + 16.8 },
    { text: 'plain', y: wrapped.y + 33.6 },
    { text: banner, y: 212 },
  ];
  // Each reference strip is laid out independently by FriBidi/HarfBuzz.
  // The browser under test supplies the PDF, so changes to its Canvas rasterizer
  // cannot change the expected glyph shapes or positions.
  const reference = gunzipSync(await readFile(new URL('./fixtures/bidi-reference.pgm.gz', import.meta.url)));
  const stripHeight = 96;
  const referenceBaseline = 72;
  const referenceHeader = `P5\n800 ${rows.length * stripHeight}\n255\n`;
  expect(reference.toString('ascii', 0, referenceHeader.length)).toBe(referenceHeader);
  const referencePixels = reference.subarray(referenceHeader.length);
  expect(referencePixels.length).toBe(rows.length * stripHeight * 800);
  for (const [index, { text, y: baseline }] of rows.entries()) {
    const expected = [];
    for (let row = 0; row < stripHeight; row++) {
      const y = Math.round(baseline * 4) + row - referenceBaseline;
      const offset = (index * stripHeight + row) * 800;
      for (let x = 0; x < 800; x++) if (referencePixels[offset + x] < 128) expected.push([x, y]);
    }
    expect(expected.length).toBeGreaterThan(100);
    const similar = expected.filter(([x, y]) => {
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) if (actual[(y + dy) * 800 + x + dx] < 128) return true;
      }
      return false;
    }).length;
    expect(similar / expected.length, text).toBeGreaterThan(.93);
  }
});
