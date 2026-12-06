import { expect, test, type Page } from './test-fixtures';
import { readFile } from 'node:fs/promises';
import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFName, PDFOperator, PDFRawStream, PDFString } from 'pdf-lib';

test.describe.configure({ timeout: 60000 });
async function pdf(name: string, label = name, unit?: number) {
  const doc = await PDFDocument.create();
  const sheet = doc.addPage([240, 160]);
  if (unit !== undefined) sheet.node.set(PDFName.of('UserUnit'), doc.context.obj(unit));
  sheet.drawText(label, { x: 10, y: 20, size: 10 });
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

async function start(page: Page) {
  await page.goto('./?debug=true');
  await page.locator('#disclaimerCheckbox').uncheck();
}

async function ready(page: Page, file: Awaited<ReturnType<typeof pdf>>) {
  await page.locator('#fileInput').setInputFiles(file);
  await expect(page.locator('#fileName')).toHaveText(file.name);
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
}

async function download(page: Page) {
  const next = page.waitForEvent('download');
  await page.locator('#exportBtn').click();
  return readFile((await (await next).path())!);
}

function controls(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true });
}

// Exercise a delayed DOM command independently of native disabled-button filtering.
async function deliver(page: Page, label: string) {
  await page.locator('[aria-label="' + label + '"]').dispatchEvent('click');
}

test('rejects an incomplete config and exports readable fallbacks for malformed style settings', async ({ page }) => {
  await start(page);
  await controls(page, 'Edit configuration').click();
  const input = page.locator('#configTextarea');
  const config = JSON.parse(await input.inputValue());
  await input.fill('{"app":{}}');
  await controls(page, 'Save configuration').click();
  await expect(page.locator('#configError')).toContainText('Required keys are missing');
  await controls(page, 'Edit configuration').click();
  await expect(input).toBeHidden();
  await controls(page, 'Edit configuration').click();
  expect(JSON.parse(await input.inputValue())).toEqual(config);
  config.editor.page.defaultZoom = 'legacy value';
  config.editor.text.defaultColor = 'broken';
  config.editor.annotations.highlight.opacity = 'broken';
  config.disclaimer.text = 'Style defaults';
  Object.assign(config.disclaimer.pdf, {
    fontSize: 'bad', opacity: null, bgColor: null, padding: 'bad',
    width: '9'.repeat(320) + 'in', color: 'bad'
  });
  // Earlier versions stored malformed presentation values. Reload that legacy state.
  await page.evaluate(value => localStorage.setItem('pdfEditorConfig', value), JSON.stringify(config));
  await page.reload();
  await expect(page.locator('#zoomSelect')).toHaveValue('1');
  await expect(page.locator('#textColor')).toHaveValue('#000000');
  await expect(page.locator('#disclaimerColor')).toHaveValue('#d32f2f');
  await ready(page, await pdf('units.pdf', 'Source', 0));
  await page.locator('#zoomSelect').selectOption('1');
  const canvas = page.locator('#pdfCanvas');
  await expect(canvas).toHaveCSS('width', '240px');
  await page.locator('[data-tool=highlight]').click();
  await canvas.click({ position: { x: 20, y: 70 } });
  await canvas.click({ position: { x: 90, y: 90 } });
  const out = await PDFDocument.load(await download(page));
  const sheet = out.getPage(0);
  const states = sheet.node.Resources()!.lookup(PDFName.of('ExtGState'), PDFDict);
  const opacity = states.entries().map(([, ref]) => out.context.lookup(ref, PDFDict).get(PDFName.of('ca'))?.toString());
  expect(opacity).toEqual(expect.arrayContaining(['0.4', '0.9']));
  const parts = (sheet.node.Contents() as PDFArray).asArray();
  const operators = parts.map(ref => Buffer.from(decodePDFRawStream(out.context.lookup(ref, PDFRawStream)).decode()).toString('latin1')).join('\n');
  expect(operators).toContain('232 0 l');
  expect(operators).toContain('1 1 1 rg');
  expect(operators).toMatch(/\/Helvetica-\d+ 7 Tf/);
});

test('failed worker HTTP status allows the next file to open and missing file selection is inert', async ({ page }) => {
  await start(page);
  const file = await pdf('recovery.pdf');
  await page.locator('#fileInput').dispatchEvent('change');
  await expect(page.locator('.toast')).toHaveCount(0);
  await page.route('**/pdf.worker.min.mjs', route => route.fulfill({ status: 503, body: 'Unavailable' }), { times: 1 });
  await page.locator('#fileInput').setInputFiles(file);
  await expect(page.locator('#debugPanel')).toContainText('Could not load the PDF preview');
  await expect(page.locator('#noFileMessage')).toBeVisible();
  await ready(page, file);
  expect((await download(page)).equals(file.buffer)).toBe(true);
});

test('a page tree that pdf-lib and PDF.js count differently is rejected and keeps the open file', async ({ page }) => {
  await start(page);
  const good = await pdf('good.pdf');
  await ready(page, good);
  const doc = await PDFDocument.create();
  for (let i = 0; i < 3; i++) doc.addPage([240, 160]);
  doc.catalog.Pages().set(PDFName.of('Count'), doc.context.obj(1));
  await page.locator('#fileInput').setInputFiles({ name: 'damaged.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) });
  await expect(page.locator('#debugPanel')).toContainText('The PDF page tree is damaged');
  await expect(page.locator('.toast.error').last()).toContainText('Could not open the PDF');
  await expect(page.locator('#fileName')).toHaveText('good.pdf');
});

test('stale controls cannot navigate, write text or download outside their valid state', async ({ page }) => {
  await start(page);
  const downloads: string[] = [];
  page.on('download', d => downloads.push(d.suggestedFilename()));
  await page.locator('#textInput').evaluate((el: HTMLTextAreaElement) => { el.value = 'Unplaced'; });
  for (const label of ['Previous page', 'Next page', 'Rotate page', 'Apply text to PDF', 'Download PDF']) {
    await deliver(page, label);
  }
  await page.locator('#pdfCanvas').dispatchEvent('keydown', { key: 'Enter' });
  await expect(page.locator('#noFileMessage')).toBeVisible();
  await expect(page.locator('#undoBtn')).toBeDisabled();
  expect(downloads).toEqual([]);
  const file = await pdf('only.pdf');
  await ready(page, file);
  await deliver(page, 'Previous page');
  await deliver(page, 'Next page');
  await expect(page.locator('#pageInfo')).toHaveText('Page 1 / 1');
  const canvas = page.locator('#pdfCanvas');
  await canvas.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#canvasGuide')).toBeHidden();
  await page.locator('[data-tool=shape]').click();
  await canvas.press('Enter');
  await canvas.press('Enter');
  await expect(page.locator('#undoBtn')).toBeDisabled();
  await expect(page.locator('#placementStatus')).toContainText('choose the end point');
  await canvas.press('Escape');
  const box = (await canvas.boundingBox())!;
  await canvas.scrollIntoViewIfNeeded();
  await page.mouse.move(box.x + 50, box.y + 60);
  await page.mouse.down();
  await expect(page.locator('#canvasGuide')).toBeVisible();
  // An unrelated contact may be primary for its own pointer type.
  await canvas.dispatchEvent('pointercancel', { pointerId: 77, pointerType: 'pen', isPrimary: true });
  await expect(page.locator('#canvasGuide')).toBeVisible();
  await page.mouse.move(box.x + 110, box.y + 90);
  await page.mouse.up();
  await expect(page.locator('#undoBtn')).toBeEnabled();
  await page.locator('#undoBtn').click();
  expect((await download(page)).equals(file.buffer)).toBe(true);
});

for (const fail of [false, true]) {
  const title = fail
    ? 'a late parse failure cannot affect the replacement PDF'
    : 'replacement wins while the previous file is still parsing';
  test(title, async ({ page }) => {
    await start(page);
    const first = await pdf('first.pdf');
    const latest = await pdf('latest.pdf');
    await page.evaluate(fail => {
      const lib = (window as any).PDFLib.PDFDocument;
      const load = lib.load;
      let hold = true;
      lib.load = async function(...args) {
        const doc = await load.apply(this, args);
        if (hold) {
          hold = false;
          document.body.dataset.parseHeld = 'yes';
          await new Promise<void>(resolve => window.addEventListener('release-parse', () => resolve(), { once: true }));
          delete document.body.dataset.parseHeld;
          if (fail) throw new Error('Late parse failure');
        }
        return doc;
      };
    }, fail);
    await page.locator('#fileInput').setInputFiles(first);
    await expect(page.locator('body')).toHaveAttribute('data-parse-held', 'yes');
    await ready(page, latest);
    await page.evaluate(() => window.dispatchEvent(new Event('release-parse')));
    await expect(page.locator('body')).not.toHaveAttribute('data-parse-held', 'yes');
    expect((await download(page)).equals(latest.buffer)).toBe(true);
    await expect(page.locator('#fileName')).toHaveText(latest.name);
    await expect(page.locator('.toast.error')).toHaveCount(0);
    await expect(page.locator('#debugPanel')).not.toContainText('Late parse failure');
  });
}

test('a replacement selected during worker download opens exactly once', async ({ page }) => {
  await start(page);
  let resume!: () => void;
  const gate = new Promise<void>(r => { resume = r; });
  let fetching!: () => void;
  const started = new Promise<void>(r => { fetching = r; });
  await page.route('**/pdf.worker.min.mjs', async route => {
    fetching();
    await gate;
    await route.continue();
  }, { times: 1 });
  await page.locator('#fileInput').setInputFiles(await pdf('superseded.pdf'));
  const latest = await pdf('winner.pdf');
  try {
    await started;
    await page.locator('#fileInput').setInputFiles(latest);
  } finally {
    resume();
  }
  await expect(page.locator('#fileName')).toHaveText(latest.name);
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
  await expect(page.locator('#debugPanel')).toHaveText(/PDF opened: page count 1/);
  expect((await page.locator('#debugPanel').textContent())!.match(/PDF opened:/g)).toHaveLength(1);
  expect((await download(page)).equals(latest.buffer)).toBe(true);
});

test('a superseded first-page read cannot install its old session', async ({ page }) => {
  await start(page);
  const first = await pdf('old.pdf');
  const latest = await pdf('current.pdf');
  await page.evaluate(async base64 => {
    const pdfjs = await import(new URL('./assets/pdf.min.mjs', location.href).href);
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('./assets/pdf.worker.min.mjs', location.href).href;
    const probe = pdfjs.getDocument({ data: Uint8Array.from(atob(base64), c => c.charCodeAt(0)) });
    const proto = Object.getPrototypeOf(await probe.promise);
    await probe.destroy();
    const getPage = proto.getPage;
    let hold = true;
    proto.getPage = async function(n) {
      const sheet = await getPage.call(this, n);
      if (hold) {
        hold = false;
        document.body.dataset.firstPageHeld = 'yes';
        await new Promise<void>(resolve => window.addEventListener('release-first', () => resolve(), { once: true }));
        delete document.body.dataset.firstPageHeld;
      }
      return sheet;
    };
  }, first.buffer.toString('base64'));
  await page.locator('#fileInput').setInputFiles(first);
  await expect(page.locator('body')).toHaveAttribute('data-first-page-held', 'yes');
  await ready(page, latest);
  await page.evaluate(() => window.dispatchEvent(new Event('release-first')));
  await expect(page.locator('body')).not.toHaveAttribute('data-first-page-held', 'yes');
  await expect(page.locator('#fileName')).toHaveText(latest.name);
  expect((await download(page)).equals(latest.buffer)).toBe(true);
});

for (const response of ['supported', 'unavailable'] as const) {
  test('a delayed font (' + response + ') cannot add to a replacement document', async ({ page }) => {
    // Keep the real handler's promise so absence checks run after its finally block.
    await page.addInitScript(() => {
      const add = EventTarget.prototype.addEventListener;
      EventTarget.prototype.addEventListener = function(type, listener, options) {
        if (type === 'click' && typeof listener === 'function' && this instanceof HTMLButtonElement
          && this.getAttribute('aria-label') === 'Apply text to PDF') {
          add.call(this, type, function(this: HTMLButtonElement, event: Event) {
            const result = listener.call(this, event);
            const observed = window as Window & { firstTextApplication?: unknown };
            observed.firstTextApplication ??= result;
          }, options);
          return;
        }
        add.call(this, type, listener, options);
      };
    });
    await start(page);
    await ready(page, await pdf('old-text.pdf'));
    const next = await pdf('different-text.pdf');
    let resume!: () => void;
    const gate = new Promise<void>(r => { resume = r; });
    let fetching!: () => void;
    const started = new Promise<void>(r => { fetching = r; });
    await page.route('**/DejaVuSans.ttf', async route => {
      fetching();
      await gate;
      if (response === 'supported') await route.continue();
      else await route.fulfill({ status: 503, body: 'Unavailable' });
    }, { times: 1 });
    const apply = 'Apply text to PDF';
    await page.locator('[data-tool=text]').click();
    await page.locator('#textInput').fill('Привет');
    await controls(page, apply).click();
    try {
      await started;
      await expect(controls(page, apply)).toBeDisabled();
      await deliver(page, apply);
      await deliver(page, 'Download PDF');
      await ready(page, next);
    } finally {
      resume();
    }
    await page.evaluate(async () => {
      const { firstTextApplication } = window as Window & { firstTextApplication?: unknown };
      if (!(firstTextApplication instanceof Promise)) throw new Error('Text operation was not observed');
      await firstTextApplication;
    });
    await expect(page.locator('#undoBtn')).toBeDisabled();
    expect((await download(page)).equals(next.buffer)).toBe(true);
    await expect(page.locator('.toast.error')).toHaveCount(0);
    await expect(page.locator('.toast').filter({ hasText: 'Text added' })).toHaveCount(0);
  });
}

test('a failing old export leaves the replacement preview and download intact', async ({ page }) => {
  await start(page);
  await ready(page, await pdf('save-old.pdf'));
  const latest = await pdf('save-new.pdf');
  await page.evaluate(() => {
    const proto = (window as any).PDFLib.PDFDocument.prototype;
    const save = proto.save;
    let once = true;
    proto.save = async function(...args) {
      if (once) {
        once = false;
        document.body.dataset.saveHeld = 'yes';
        await new Promise<void>(resolve => window.addEventListener('release-save-error', () => resolve(), { once: true }));
        delete document.body.dataset.saveHeld;
        throw new Error('Superseded save');
      }
      return save.apply(this, args);
    };
  });
  await page.locator('#disclaimerText').fill('Pending version');
  await page.locator('#disclaimerCheckbox').check();
  await expect(page.locator('body')).toHaveAttribute('data-save-held', 'yes');
  const names: string[] = [];
  page.on('download', event => names.push(event.suggestedFilename()));
  await page.locator('#exportBtn').click();
  await expect(page.locator('#exportBtn')).toBeDisabled();
  await page.locator('#disclaimerCheckbox').uncheck();
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
  await ready(page, latest);
  await page.evaluate(() => window.dispatchEvent(new Event('release-save-error')));
  await expect(page.locator('#debugPanel')).toContainText('Superseded save');
  await expect(page.locator('.toast.error')).toHaveCount(0);
  await expect(page.locator('#pdfCanvas')).toBeVisible();
  expect((await download(page)).equals(latest.buffer)).toBe(true);
  expect(names).toEqual(['edited_' + latest.name]);
});

test('a stale preview failure keeps the newer version cached within the same document', async ({ page }) => {
  await start(page);
  const original = await pdf('active.pdf');
  await ready(page, original);
  await page.evaluate(() => {
    const proto = (window as any).PDFLib.PDFDocument.prototype;
    const save = proto.save;
    let count = 0;
    proto.save = async function(...args) {
      document.body.dataset.saveCalls = String(++count);
      if (count === 1) {
        await new Promise<void>(resolve => window.addEventListener('release-old-preview', () => resolve(), { once: true }));
        throw new Error('Old preview failed');
      }
      return save.apply(this, args);
    };
  });
  const banner = page.locator('#disclaimerText');
  await banner.fill('Old version');
  await page.locator('#disclaimerCheckbox').check();
  await expect(page.locator('body')).toHaveAttribute('data-save-calls', '1');
  await banner.fill('New version');
  await banner.press('Tab');
  await expect(page.locator('body')).toHaveAttribute('data-save-calls', '2');
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
  const latest = await download(page);
  expect(latest.equals(original.buffer)).toBe(false);

  await page.evaluate(async () => {
    window.dispatchEvent(new Event('release-old-preview'));
    // The next task runs after the released save and its rejection handlers.
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  expect((await download(page)).equals(latest)).toBe(true);
  await expect(page.locator('body')).toHaveAttribute('data-save-calls', '2');
  await expect(page.locator('#previewError')).toBeHidden();
});

test('a render error in an edited preview releases its document and refresh recovers', async ({ page }) => {
  await start(page);
  const original = await pdf('raster.pdf');
  await ready(page, original);
  await page.locator('#disclaimerText').fill('Keep this edited version');
  await page.locator('#disclaimerCheckbox').check();
  const edited = await download(page);
  expect(edited.equals(original.buffer)).toBe(false);
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
  await page.evaluate(async base64 => {
    const pdfjs = await import(new URL('./assets/pdf.min.mjs', location.href).href);
    pdfjs.GlobalWorkerOptions.workerSrc ||= new URL('./assets/pdf.worker.min.mjs', location.href).href;
    const probe = pdfjs.getDocument({ data: Uint8Array.from(atob(base64), c => c.charCodeAt(0)) });
    const proto = Object.getPrototypeOf(await (await probe.promise).getPage(1));
    const task = Object.getPrototypeOf(probe);
    await probe.destroy();
    const destroy = task.destroy;
    task.destroy = function(...args) {
      task.destroy = destroy;
      document.body.dataset.editedPreviewDisposed = 'yes';
      return destroy.apply(this, args);
    };
    const render = proto.render;
    proto.render = function(...args) {
      proto.render = render;
      throw new Error('Temporary canvas failure');
    };
  }, original.buffer.toString('base64'));
  await page.locator('#refreshBtn').click();
  await expect(page.locator('#previewError')).toContainText('Temporary canvas failure');
  await expect(page.locator('#pdfCanvas')).toBeHidden();
  await expect(page.locator('body')).toHaveAttribute('data-edited-preview-disposed', 'yes');
  await page.locator('#refreshBtn').click();
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
  await expect(page.locator('#previewError')).toBeHidden();
  expect((await download(page)).equals(edited)).toBe(true);
});

test('PDF.js loads predefined CMaps through the page and a missing CMap does not stop the preview', async ({ page }) => {
  const document = await PDFDocument.create();
  const pdfPage = document.addPage([480, 360]);
  const { context } = document;
  const font = context.register(context.obj({
    Type: 'Font', Subtype: 'Type0', BaseFont: 'HeiseiMin-W3', Encoding: 'UniJIS-UCS2-H',
    DescendantFonts: [context.obj({
      Type: 'Font', Subtype: 'CIDFontType0', BaseFont: 'HeiseiMin-W3',
      CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Japan1'), Supplement: 2 },
    })],
  }));
  pdfPage.node.setFontDictionary(PDFName.of('F1'), font);
  pdfPage.pushOperators(...[
    'BT', '/F1 24 Tf', '50 300 Td', '<65E5672C> Tj', 'ET',
  ].map(line => PDFOperator.of(line as never)));
  const buffer = Buffer.from(await document.save());
  const cmaps: number[] = [];
  let missing = false;
  await page.route('**/assets/cmaps/UniJIS-UCS2-H.bcmap', route => {
    cmaps.push(missing ? 404 : 200);
    return missing ? route.fulfill({ status: 404 }) : route.continue();
  });
  await page.goto('./');
  for (const name of ['cmap.pdf', 'cmap-missing.pdf']) {
    missing = name === 'cmap-missing.pdf';
    await page.locator('#fileInput').setInputFiles({ name, mimeType: 'application/pdf', buffer });
    await expect(page.locator('#fileInfo')).toContainText(name);
    await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
  }
  expect(cmaps).toEqual([200, 404]);
});
