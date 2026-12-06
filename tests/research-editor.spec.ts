import { expect, test, type Page } from './test-fixtures';
import { AxeBuilder } from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import { decodePDFRawStream, degrees, PDFArray, PDFDocument, PDFName, PDFRawStream, rgb } from 'pdf-lib';

async function openPDF(page: Page, doc: PDFDocument, name = 'review.pdf') {
  await page.goto('./');
  await page.locator('#disclaimerCheckbox').uncheck();
  const input = { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
  await page.locator('#fileInput').setInputFiles(input);
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
  return input;
}

async function downloadPDF(page: Page) {
  const download = page.waitForEvent('download');
  await page.locator('#exportBtn').click();
  return readFile((await (await download).path())!);
}

async function exportedText(page: Page) {
  const buffer = await downloadPDF(page);
  return page.evaluate(async base64 => {
    const pdfjs = await import(new URL('./assets/pdf.min.mjs', location.href).href);
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('./assets/pdf.worker.min.mjs', location.href).href;
    const task = pdfjs.getDocument({ data: Uint8Array.from(atob(base64), c => c.charCodeAt(0)) });
    try {
      const doc = await task.promise;
      const pages = [];
      for (let index = 1; index <= doc.numPages; index++) {
        const sheet = await doc.getPage(index);
        const content = await sheet.getTextContent();
        pages.push(content.items.filter(item => item.str).map(item => ({
          text: item.str, x: item.transform[4], y: item.transform[5], width: item.width, size: item.height * sheet.userUnit
        })));
      }
      return pages;
    } finally {
      await task.destroy();
    }
  }, buffer.toString('base64'));
}

async function addText(page: Page, text: string) {
  await page.locator('[data-tool=text]').click();
  await page.locator('#textInput').fill(text);
  await page.getByRole('button', { name: 'Apply text to PDF' }).click();
  await expect(page.locator('#undoBtn')).toBeEnabled();
}

test('editing a shared page content array only changes the selected page', async ({ page }) => {
  const doc = await PDFDocument.create();
  const first = doc.addPage([300, 150]);
  const second = doc.addPage([300, 150]);
  first.drawText('Stationery', { x: 10, y: 110 });
  const shared = doc.context.register(first.node.Contents()!);
  first.node.set(PDFName.Contents, shared);
  second.node.set(PDFName.Contents, shared);
  second.node.set(PDFName.Resources, first.node.Resources()!);
  await openPDF(page, doc);
  await addText(page, 'Page one only');
  const [one, two] = await exportedText(page);
  expect(one.map(item => item.text)).toContain('Page one only');
  expect(two.map(item => item.text)).toEqual(['Stationery']);
});

test('keeps point sizes and explicit blank lines on a rotated cropped UserUnit page', async ({ page }) => {
  const doc = await PDFDocument.create();
  const sheet = doc.addPage([400, 300]);
  sheet.setCropBox(40, 50, 200, 100);
  sheet.setRotation(degrees(90));
  sheet.node.set(PDFName.of('UserUnit'), doc.context.obj(2));
  await openPDF(page, doc);
  await addText(page, 'Alpha\n\nBeta');
  const [items] = await exportedText(page);
  const alpha = items.find(item => item.text === 'Alpha')!;
  const beta = items.find(item => item.text === 'Beta')!;
  expect.soft(alpha.size).toBeCloseTo(10);
  expect(Math.abs(beta.x - alpha.x) * 2).toBeCloseTo(24);
});

test('clears a tabbed draft after adding it to the PDF', async ({ page }) => {
  const doc = await PDFDocument.create();
  doc.addPage();
  await openPDF(page, doc);
  await addText(page, 'First\tSecond\r\nThird\rFourth');
  await expect(page.locator('#textInput')).toHaveValue('');
  const pdf = await PDFDocument.load(await downloadPDF(page));
  const content = pdf.getPage(0).node.Contents() as PDFArray;
  const ops = content.asArray().map(ref => Buffer.from(decodePDFRawStream(pdf.context.lookup(ref, PDFRawStream)).decode()).toString('latin1')).join('\n');
  for (const line of ['First    Second', 'Third', 'Fourth']) {
    expect(ops).toContain('<' + Buffer.from(line).toString('hex').toUpperCase() + '> Tj');
  }
  const [items] = await exportedText(page);
  expect(items.map(item => item.text).join(' ')).toMatch(/First\s+Second/);
});

test('disabled tools stay hidden after saving configuration and reloading', async ({ page }) => {
  const doc = await PDFDocument.create();
  doc.addPage();
  await openPDF(page, doc);
  await page.getByRole('button', { name: 'Edit configuration' }).click();
  const configInput = page.locator('#configTextarea');
  const config = JSON.parse(await configInput.inputValue());
  config.editor.annotations.highlight.enabled = false;
  await configInput.fill(JSON.stringify(config));
  await page.getByRole('button', { name: 'Save configuration' }).click();
  await expect(page.locator('[data-tool=highlight]')).toBeHidden();
  await page.reload();
  await expect(page.locator('[data-tool=highlight]')).toBeHidden();
});

test('mobile file names stay readable inside the upload field and toast', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  const doc = await PDFDocument.create();
  doc.addPage([240, 150]);
  await openPDF(page, doc, 'a'.repeat(150) + '.pdf');
  for (const selector of ['#uploadZone', '#fileInfo', '.sidebar']) {
    expect(await page.locator(selector).evaluate(e => e.scrollWidth - e.clientWidth), selector).toBeLessThanOrEqual(1);
  }
  const bounds = (await page.locator('.toast').last().boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
});

test('audits accessibility of the editing controls with a file loaded', async ({ page, browserName }) => {
  const doc = await PDFDocument.create();
  doc.addPage([240, 150]);
  await openPDF(page, doc);
  await page.locator('[data-tool=text]').click();
  await page.getByRole('button', { name: 'Edit configuration' }).click();
  const audit = new AxeBuilder({ page });
  // Headless Firefox crashes inside axe's full ruleset. Run contrast there,
  // with the complete A/AA scan on both Chromium and WebKit.
  if (browserName === 'firefox') audit.withRules(['color-contrast']);
  else audit.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']);
  const { violations } = await audit.analyze();
  expect(violations.map(v => [v.id, v.nodes.map(node => node.target)])).toEqual([]);
});

test('a keyboard user can place a highlight, undo it and export the original bytes', async ({ page }) => {
  const doc = await PDFDocument.create();
  const sheet = doc.addPage([200, 160]);
  sheet.drawRectangle({ x: 0, y: 0, width: 200, height: 160, color: rgb(0, 0, 1) });
  const original = await openPDF(page, doc);
  await page.locator('[data-tool=highlight]').focus();
  await page.keyboard.press('Enter');
  const canvas = page.locator('#pdfCanvas');
  for (let i = 0; i < 45 && !await canvas.evaluate(el => el === document.activeElement); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(canvas).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('#undoBtn')).toBeEnabled();
  expect((await downloadPDF(page)).equals(original.buffer)).toBe(false);
  await page.locator('#undoBtn').click();
  expect((await downloadPDF(page)).equals(original.buffer)).toBe(true);
});

test('round-trips a form value, attachment and metadata through a page edit', async ({ page }) => {
  const doc = await PDFDocument.create();
  const sheet = doc.addPage([360, 400]);
  doc.setTitle('Application dossier');
  doc.setAuthor('Original author');
  const field = doc.getForm().createTextField('Applicant');
  field.setText('Eva Example');
  field.addToPage(sheet, { x: 40, y: 300, width: 200, height: 24 });
  const attachment = Uint8Array.from([0, 1, 2, 80, 68, 70, 250, 255]);
  await doc.attach(attachment, 'data.bin', { mimeType: 'application/octet-stream' });
  await openPDF(page, doc);
  await addText(page, 'Reviewed');
  const bytes = await downloadPDF(page);
  const exported = await PDFDocument.load(bytes, { updateMetadata: false });
  expect(exported.getTitle()).toEqual('Application dossier');
  expect(exported.getAuthor()).toEqual('Original author');
  expect(exported.getForm().getTextField('Applicant').getText()).toEqual('Eva Example');
  const content = await page.evaluate(async base64 => {
    const pdfjs = await import(new URL('./assets/pdf.min.mjs', location.href).href);
    pdfjs.GlobalWorkerOptions.workerSrc ||= new URL('./assets/pdf.worker.min.mjs', location.href).href;
    const task = pdfjs.getDocument({ data: Uint8Array.from(atob(base64), c => c.charCodeAt(0)) });
    try {
      const doc = await task.promise;
      return Array.from(await doc.getAttachmentContent('data.bin'));
    } finally {
      await task.destroy();
    }
  }, bytes.toString('base64'));
  expect(content).toEqual(Array.from(attachment));
});

test('a slow file read cannot replace the newer document or its edits', async ({ page }) => {
  await page.addInitScript(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      if (this.name === 'slow.pdf') {
        document.body.dataset.reading = 'yes';
        await new Promise<void>(resolve => window.addEventListener('release-file', () => resolve(), { once: true }));
      }
      return read.call(this);
    };
  });
  const doc = await PDFDocument.create();
  doc.addPage([240, 200]);
  const original = await openPDF(page, doc, 'initial.pdf');
  await page.locator('#fileInput').setInputFiles({ ...original, name: 'slow.pdf' });
  await expect(page.locator('body')).toHaveAttribute('data-reading', 'yes');
  const replacement = await PDFDocument.create();
  replacement.addPage([300, 240]).drawText('Current source', { x: 10, y: 180 });
  await page.locator('#fileInput').setInputFiles({
    ...original, name: 'replacement.pdf', buffer: Buffer.from(await replacement.save())
  });
  await expect(page.locator('#fileName')).toHaveText('replacement.pdf');
  await page.evaluate(() => window.dispatchEvent(new Event('release-file')));
  await addText(page, 'Current note');
  const [items] = await exportedText(page);
  expect(items.map(item => item.text)).toEqual(['Current source', 'Current note']);
});

test('an unrenderable overlay hides the obsolete preview and can be corrected in place', async ({ page }) => {
  const doc = await PDFDocument.create();
  doc.addPage([320, 180]).drawText('Source', { x: 20, y: 60 });
  await openPDF(page, doc);
  await page.locator('#disclaimerText').fill('漢字');
  await page.locator('#disclaimerCheckbox').check();
  await expect(page.locator('.toast.error')).toContainText('font');
  await expect(page.locator('#pdfCanvas')).toBeHidden();
  await expect(page.locator('#main-preview')).toContainText('font');
  await page.locator('#disclaimerCheckbox').uncheck();
  await expect(page.locator('#pdfCanvas')).toBeVisible();
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
});

test('text positions agree with PDF coordinates at all four page rotations', async ({ page }) => {
  const doc = await PDFDocument.create();
  const expected = [[50, 130], [60, 60], [230, 70], [220, 140]];
  for (const angle of [0, 90, 180, 270]) {
    const sheet = doc.addPage([400, 300]);
    sheet.setCropBox(40, 50, 200, 100);
    sheet.setRotation(degrees(angle));
    sheet.node.set(PDFName.of('UserUnit'), doc.context.obj(2));
  }
  await openPDF(page, doc);
  await page.locator('#zoomSelect').selectOption('1');
  const canvas = page.locator('#pdfCanvas');
  for (let i = 0; i < expected.length; i++) {
    await expect(canvas).toHaveAttribute('data-page', String(i + 1));
    await page.locator('[data-tool=text]').click();
    await canvas.click({ position: { x: 20, y: 40 } });
    await page.locator('#textInput').fill('Note');
    await page.getByRole('button', { name: 'Apply text to PDF' }).click();
    await expect(page.locator('#textInput')).toHaveValue('');
    if (i < expected.length - 1) await page.getByRole('button', { name: 'Next page' }).click();
  }
  const pages = await exportedText(page);
  expect(pages.map(items => items.map(item => [Math.round(item.x), Math.round(item.y)]))).toEqual(expected.map(p => [p]));
});

test('wraps an unbroken identifier inside the visible crop instead of clipping it', async ({ page }) => {
  const doc = await PDFDocument.create();
  doc.addPage([210, 220]);
  await openPDF(page, doc);
  const identifier = 'AB12'.repeat(8);
  await addText(page, identifier);
  const [items] = await exportedText(page);
  expect(items.map(item => item.text).join('')).toBe(identifier);
  expect(new Set(items.map(item => item.y)).size).toBeGreaterThan(1);
  await page.locator('#undoBtn').click();
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
  const marks = 'q\u0307'.repeat(35);
  await addText(page, marks);
  const [marked] = await exportedText(page);
  const lines = new Map<number, string>();
  for (const item of marked) lines.set(item.y, (lines.get(item.y) || '') + item.text);
  expect([...lines.values()].join('').normalize('NFD')).toBe(marks);
  expect(lines.size).toBeGreaterThan(1);
  for (const line of lines.values()) expect(line.normalize('NFD')).toMatch(/^(q\u0307)+$/u);
});

test('fits standard-font kerning pairs inside the downloaded page', async ({ page }) => {
  const doc = await PDFDocument.create();
  doc.addPage([160, 240]);
  await openPDF(page, doc);
  const note = 'AV'.repeat(16);
  await page.locator('[data-tool=text]').click();
  await page.locator('#textSize').selectOption('12pt');
  await addText(page, note);
  const [lines] = await exportedText(page);
  expect(lines.map(item => item.text).join('')).toBe(note);
  for (const line of lines) expect(line.x + line.width).toBeLessThanOrEqual(160.01);
});

test('retains the draft when text would run below the visible page', async ({ page }) => {
  const doc = await PDFDocument.create();
  doc.addPage([240, 100]);
  await openPDF(page, doc);
  const draft = ['Line one', 'Line two', 'Line three', 'Line four', 'Line five', 'Last line'].join('\n');
  await page.locator('[data-tool=text]').click();
  await page.locator('#textInput').fill(draft);
  await page.getByRole('button', { name: 'Apply text to PDF' }).click();
  await expect(page.locator('.toast.error')).toContainText('room');
  await expect(page.locator('#textInput')).toHaveValue(draft);
  await expect(page.locator('#undoBtn')).toBeDisabled();
});

test('can reset while the first file is still being read', async ({ page }) => {
  const doc = await PDFDocument.create();
  doc.addPage();
  const file = { name: 'slow-first.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
  await page.goto('./');
  await page.evaluate(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      await new Promise<void>(resolve => window.addEventListener('finish-file-read', () => resolve(), { once: true }));
      const bytes = await read.call(this);
      document.body.dataset.readFinished = 'true';
      return bytes;
    };
  });
  await page.locator('#fileInput').setInputFiles(file);
  await expect(page.locator('#uploadZone')).toContainText('Opening PDF');
  await page.locator('#resetBtn').click({ timeout: 2000 });
  await page.evaluate(() => window.dispatchEvent(new Event('finish-file-read')));
  await expect(page.locator('body')).toHaveAttribute('data-read-finished', 'true');
  await expect(page.locator('#uploadZone')).toContainText('Drag a PDF here');
  await expect(page.locator('#exportBtn')).toBeDisabled();
});

test('rejects a stale export when the same document changes before save completes', async ({ page }) => {
  const doc = await PDFDocument.create();
  doc.addPage();
  const original = await openPDF(page, doc);
  await page.evaluate(() => {
    const prototype = (window as any).PDFLib.PDFDocument.prototype;
    const save = prototype.save;
    prototype.save = async function (...args) {
      document.body.dataset.savePending = 'true';
      await new Promise<void>(resolve => window.addEventListener('finish-pending-save', () => resolve(), { once: true }));
      return save.apply(this, args);
    };
  });
  await page.locator('#disclaimerText').fill('Held version');
  await page.locator('#disclaimerCheckbox').check();
  await expect(page.locator('body')).toHaveAttribute('data-save-pending', 'true');
  const files: string[] = [];
  page.on('download', file => files.push(file.suggestedFilename()));
  await page.locator('#exportBtn').click();
  await page.locator('#disclaimerCheckbox').uncheck();
  await page.evaluate(() => window.dispatchEvent(new Event('finish-pending-save')));
  await expect(page.locator('.toast.warning')).toContainText('The PDF changed');
  expect(files).toEqual([]);
  expect(await downloadPDF(page)).toEqual(original.buffer);
});
