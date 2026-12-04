import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { PDFDict, PDFDocument, PDFName, PDFSignature } from 'pdf-lib';
import { expect, test, type Page } from './test-fixtures';

async function download(page: Page) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#exportBtn').click()]);
  return file;
}

test('preserves a signed original and asks before downloading an edited unsigned copy', async ({ page }) => {
  const encoded = await readFile(new URL('./fixtures/signed.pdf.base64', import.meta.url), 'utf8');
  const original = Buffer.from(encoded, 'base64');
  await page.goto('./');
  await page.locator('#disclaimerCheckbox').uncheck();
  await page.locator('#fileInput').setInputFiles({ name: 'signed.pdf', mimeType: 'application/pdf', buffer: original });
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');

  const untouchedPath = (await (await download(page)).path())!;
  expect(await readFile(untouchedPath)).toEqual(original);
  expect(execFileSync('pdfsig', ['-nocert', untouchedPath], { encoding: 'utf8' })).toContain('Signature is Valid');

  await page.locator('[data-tool=text]').click();
  await page.locator('#textInput').fill('Unsigned copy edit');
  await page.getByRole('button', { name: 'Apply text to PDF' }).click();
  await expect(page.locator('#textInput')).toHaveValue('');
  const downloads: string[] = [];
  page.on('download', item => downloads.push(item.suggestedFilename()));
  const [warning] = await Promise.all([
    page.waitForEvent('dialog', { timeout: 5000 }).then(async dialog => {
      const message = dialog.message();
      await dialog.dismiss();
      return message;
    }),
    page.locator('#exportBtn').click(),
  ]);
  expect(warning).toMatch(/signature will be removed/);
  expect(downloads).toEqual([]);
  await expect(page.locator('#undoBtn')).toBeEnabled();

  page.once('dialog', dialog => dialog.accept());
  const edited = await download(page);
  const path = (await edited.path())!;
  const doc = await PDFDocument.load(await readFile(path));
  expect(doc.getForm().getFields().filter(field => field instanceof PDFSignature)
    .every(field => !field.acroField.dict.has(PDFName.of('V')))).toBe(true);
  const text = execFileSync('pdftotext', ['-raw', path, '-'], { encoding: 'utf8' });
  expect(text).toContain('Signature control page 1');
  expect(text).toContain('Unsigned copy edit');

  await page.locator('#undoBtn').click();
  expect(await readFile((await (await download(page)).path())!)).toEqual(original);
});

test('removes a document certification entry from the edited copy and keeps other permissions', async ({ page }) => {
  const doc = await PDFDocument.create();
  const sheet = doc.addPage([400, 300]);
  const form = doc.getForm();
  const field = form.createTextField('Note');
  field.setText('Retained form value');
  field.addToPage(sheet, { x: 30, y: 80, width: 180, height: 20 });
  // Reserved certification syntax independent of the signed CMS fixture above.
  const certification = doc.context.register(doc.context.obj({ Type: 'Sig', ByteRange: [0, 1, 2, 3] }));
  const perms = PDFName.of('Perms');
  doc.catalog.set(perms, doc.context.obj({ DocMDP: certification, Other: true }));
  const bytes = Buffer.from(await doc.save());
  await page.goto('./');
  await page.locator('#fileInput').setInputFiles({ name: 'certified.pdf', mimeType: 'application/pdf', buffer: bytes });
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
  const confirmed = page.waitForEvent('dialog').then(async dialog => {
    expect(dialog.message()).toContain('signature');
    await dialog.accept();
  });
  const [copy] = await Promise.all([download(page), confirmed]);
  const modified = await PDFDocument.load(await readFile((await copy.path())!));
  const permissions = modified.catalog.lookup(perms, PDFDict);
  expect(permissions.has(PDFName.of('DocMDP'))).toBe(false);
  expect(permissions.has(PDFName.of('Other'))).toBe(true);
  expect(modified.getForm().getTextField('Note').getText()).toBe('Retained form value');
});

test('finds an inherited signature even if another form entry is malformed', async ({ page }) => {
  const original = Buffer.from(await readFile(new URL('./fixtures/signed.pdf.base64', import.meta.url), 'utf8'), 'base64');
  const doc = await PDFDocument.load(original, { updateMetadata: false });
  const form = doc.catalog.getAcroForm()!;
  const field = doc.getForm().getSignature('testSignature');
  const valueKey = PDFName.of('V');
  const signature = field.acroField.dict.get(valueKey)!;
  const parent = doc.context.obj({ FT: 'Sig', V: signature, Kids: [field.ref, 42] });
  const parentRef = doc.context.register(parent);
  field.acroField.setParent(parentRef);
  field.acroField.dict.delete(valueKey);
  form.Fields()!.set(0, parentRef);
  form.Fields()!.push(doc.context.obj(42));
  // The source is structurally signed but these fixture edits invalidate the CMS ranges.
  const input = Buffer.from(await doc.save({ updateFieldAppearances: false }));
  await page.goto('./');
  await page.locator('#fileInput').setInputFiles({ name: 'inherited.pdf', mimeType: 'application/pdf', buffer: input });
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
  const confirmed = page.waitForEvent('dialog').then(dialog => dialog.accept());
  const [file] = await Promise.all([download(page), confirmed]);
  const output = await PDFDocument.load(await readFile((await file.path())!));
  expect(output.context.lookup(parentRef, PDFDict).has(valueKey)).toBe(false);
  expect(output.context.lookup(field.ref, PDFDict).has(PDFName.of('AP'))).toBe(false);
});
