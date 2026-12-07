import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { degrees, PDFArray, PDFDict, PDFDocument, PDFName, StandardFonts } from 'pdf-lib';
import { expect, test, type Page } from './test-fixtures';

async function source(rotation = 0) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const number of [1, 2]) doc.addPage([595, 842]).drawText('Contract page ' + number, { x: 60, y: 760, size: 16, font });
  doc.getPage(1).setRotation(degrees(rotation));
  return Buffer.from(await doc.save());
}

async function open(page: Page, buffer: Buffer, name = 'contract.pdf') {
  await page.locator('#disclaimerCheckbox').uncheck();
  await page.locator('#fileInput').setInputFiles({ name, mimeType: 'application/pdf', buffer });
  await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
}

async function sign(page: Page, signer: string, time: string) {
  await page.getByLabel('Add an invalid test signature').check();
  await page.getByLabel('Signer', { exact: true }).fill(signer);
  await page.getByLabel('Signing time (UTC)').fill(time);
  await page.getByLabel('Signing time (UTC)').press('Tab');
}

async function download(page: Page) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#exportBtn').click()]);
  return (await file.path())!;
}

test('adds a visible PDF-AS-style test signature that verifies but is marked invalid and untrusted', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-06T12:00:00Z'));
  await page.goto('./');
  await expect(page.locator('#signatureWarning')).toContainText('Fake and invalid');
  await open(page, await source());
  await sign(page, 'Max Mustermann', '2026-12-07T10:15:00Z');
  const path = await download(page);
  const report = execFileSync('pdfsig', [path], { encoding: 'utf8' });
  expect(report).toContain('Signature Field Name: Testsignatur 1');
  expect(report).toContain('Signer Certificate Common Name: MUSTER Testsignatur – UNGÜLTIG');
  expect(report).toContain('Signing Time: Dec 07 2026 10:15:00');
  expect(report).toContain('Signature Type: ETSI.CAdES.detached');
  expect(report).toContain('Total document signed');
  expect(report).toContain('Signature is Valid');
  expect(report).toContain('Certificate issuer is unknown');
  const text = execFileSync('pdftotext', ['-f', '2', '-l', '2', path, '-'], { encoding: 'utf8' });
  for (const expected of ['MUSTER – UNGÜLTIGE TESTSIGNATUR', 'SAMPLE – INVALID TEST SIGNATURE', 'Unterzeichner', 'Max Mustermann',
    'Datum/Zeit-UTC', '2026-12-07T10:15:00Z', 'Prüfinformation', 'for test data and testing only', 'Hinweis', 'no legal effect']) {
    expect(text).toContain(expected);
  }
  expect(execFileSync('pdftotext', ['-f', '1', '-l', '1', path, '-'], { encoding: 'utf8' })).not.toContain('TESTSIGNATUR');
  // The same signing time gives the same bytes.
  await page.getByRole('button', { name: 'Refresh preview' }).click();
  expect((await readFile(await download(page))).equals(await readFile(path))).toBe(true);

  // An empty time signs at the current time.
  await page.getByLabel('Signing time (UTC)').fill('');
  await page.getByLabel('Signing time (UTC)').press('Tab');
  expect(execFileSync('pdfsig', [await download(page)], { encoding: 'utf8' })).toContain('Signing Time: Dec 06 2026 12:00:00');
});

test('draws the test signature upright on a rotated last page and wraps long Unicode names', async ({ page }) => {
  await page.goto('./');
  await open(page, await source(90));
  const signer = 'Антон Червонный ' + 'W'.repeat(80);
  await sign(page, signer, '2026-12-07T10:15:00Z');
  const path = await download(page);
  expect(execFileSync('pdfsig', [path], { encoding: 'utf8' })).toContain('Signature is Valid');
  const doc = await PDFDocument.load(await readFile(path));
  const widget = doc.context.lookup(doc.getPage(1).node.Annots()!.get(0), PDFDict);
  const { x, y, width, height } = widget.lookup(PDFName.of('Rect'), PDFArray).asRectangle();
  // Rotated 90°: the block runs along the page height and sits near the visible bottom, which is the page's right edge.
  expect(height).toBeGreaterThan(width);
  expect(x + width).toBeGreaterThan(500);
  expect(y).toBeGreaterThan(0);
  const text = execFileSync('pdftotext', ['-f', '2', '-l', '2', path, '-'], { encoding: 'utf8' });
  expect(text).toContain('Антон Червонный');
  expect(text.replace(/\s/g, '')).toContain('W'.repeat(80));
});

test('draws the close-to-real style without the MUSTER banner, still marked as a test without legal effect', async ({ page }) => {
  await page.goto('./');
  await open(page, await source());
  await page.getByLabel('Style', { exact: true }).selectOption('realistic');
  await sign(page, 'Max Mustermann', '2026-12-07T10:15:00Z');
  const path = await download(page);
  const report = execFileSync('pdfsig', [path], { encoding: 'utf8' });
  expect(report).toContain('Signer Certificate Common Name: MUSTER Testsignatur – UNGÜLTIG');
  expect(report).toContain('Signature is Valid');
  expect(report).toContain('Certificate issuer is unknown');
  const text = execFileSync('pdftotext', ['-f', '2', '-l', '2', path, '-'], { encoding: 'utf8' }).replace(/\s+/g, ' ');
  for (const expected of ['SIGNATUR', 'Unterzeichner', 'Max Mustermann', 'Methode', 'ETSI.CAdES.detached, RSA-SHA256',
    'Hinweis', 'Testsignatur ohne Rechtswirkung.', 'MUSTER Testsignatur – UNGÜLTIG']) {
    expect(text).toContain(expected);
  }
  // The URL wraps at its slashes.
  expect(text.replace(/ /g, '')).toContain('https://www.signaturpruefung.gv.at');
  for (const banner of ['MUSTER – UNGÜLTIGE TESTSIGNATUR', 'SAMPLE – INVALID', 'TEST ']) expect(text).not.toContain(banner);
  expect((await readFile(path)).toString('latin1')).toMatch(/\/Reason <FEFF0054006500730074007300690067006E0061007400750072/i);
});

test('rejects an empty or overlong signer and impossible signing times', async ({ page }) => {
  await page.goto('./');
  await open(page, await source());
  const error = page.locator('#previewError');
  for (const [signer, time, message] of [
    [' ', '', 'Enter a signer name'],
    ['x'.repeat(101), '', 'Enter a signer name'],
    ['Max Mustermann', 'tomorrow', 'Enter the signing time in UTC'],
    ['Max Mustermann', '2026-13-01T00:00:00Z', 'Enter the signing time in UTC'],
    ['Max Mustermann', '2026-02-30T00:00:00Z', 'Enter the signing time in UTC'],
  ]) {
    await page.getByLabel('Add an invalid test signature').check();
    await page.getByLabel('Signer', { exact: true }).evaluate((input: HTMLInputElement, value) => {
      input.value = value;
      input.dispatchEvent(new Event('change'));
    }, signer);
    await page.getByLabel('Signing time (UTC)').fill(time);
    await page.getByLabel('Signing time (UTC)').press('Tab');
    await expect(error).toContainText(message);
  }
  await page.getByLabel('Add an invalid test signature').uncheck();
  await expect(error).toBeHidden();
});

test('clears the signature values of a signed source and adds one valid test signature', async ({ page }) => {
  const encoded = await readFile(new URL('./fixtures/signed.pdf.base64', import.meta.url), 'utf8');
  await page.goto('./');
  await open(page, Buffer.from(encoded, 'base64'), 'signed.pdf');
  await sign(page, 'Max Mustermann', '2026-12-07T10:15:00Z');
  page.once('dialog', dialog => dialog.accept());
  const path = await download(page);
  const report = execFileSync('pdfsig', [path], { encoding: 'utf8' });
  // The original field stays, without its invalidated value.
  expect(report).toContain('Signature Field Name: testSignature\n  The signature form field is not signed.');
  expect(report.match(/Signature is Valid/g)).toHaveLength(1);
  expect(report).toContain('Signature Field Name: Testsignatur 2');
  expect(report).toContain('Signature is Valid');
});
