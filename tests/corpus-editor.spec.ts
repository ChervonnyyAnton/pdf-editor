// Optional local files, kept outside the repository. Use the checkout's normal
// Playwright command with PDF_EDITOR_CORPUS='["/path/a.pdf","/path/b.pdf"]'
// and optionally PDF_EDITOR_ENCRYPTED=/path/locked.pdf. Requires Poppler.
import { expect, test } from './test-fixtures';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';

const files: string[] = JSON.parse(process.env.PDF_EDITOR_CORPUS || '[]');
const hash = (data: Buffer) => createHash('sha256').update(data).digest('hex');
const text = (path: string) => execFileSync('pdftotext', ['-raw', path, '-'], { encoding: 'utf8' });
const words = (s: string) => s.replace(/\s+/gu, ' ').trim();
const fonts = (path: string) => execFileSync('pdffonts', [path], { encoding: 'utf8' }).trimEnd()
  .split('\n').slice(2).map(row => row.replace(/\s+\d+\s+\d+\s*$/, '').trim());
const pixels = (path: string, page: number) => execFileSync('pdftoppm',
  ['-f', String(page), '-l', String(page), '-singlefile', '-scale-to', '240', path]);

if (files.length) test('independent Poppler corpus retains text, fonts and untouched page rasters', async ({ page, browser }, info) => {
  test.setTimeout(180000);
  const documents = [];
  await page.goto('./');
  await page.locator('#disclaimerCheckbox').uncheck();
  for (const [index, path] of files.entries()) {
    const input = await readFile(path);
    const openStarted = performance.now();
    await page.locator('#fileInput').setInputFiles(path);
    await expect(page.locator('#fileName')).toHaveText(basename(path));
    const openMs = Math.round(performance.now() - openStarted);
    await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
    const firstRasterMs = Math.round(performance.now() - openStarted);
    const download = async () => {
      const next = page.waitForEvent('download');
      await page.locator('#exportBtn').click();
      return (await next).path();
    };
    expect(hash(await readFile((await download())!))).toBe(hash(input));
    await page.locator('[data-tool=text]').click();
    const note = 'QA Appendix';
    await page.locator('#textInput').fill(note);
    const editStarted = performance.now();
    await page.getByRole('button', { name: 'Text auf PDF anwenden' }).click();
    await expect(page.locator('#textInput')).toHaveValue('');
    await expect(page.locator('#pdfCanvas')).toHaveAttribute('data-page', '1');
    const editedRasterMs = Math.round(performance.now() - editStarted);
    const exportStarted = performance.now();
    const output = await readFile((await download())!);
    const exportMs = Math.round(performance.now() - exportStarted);
    const edited = info.outputPath('corpus-' + index + '.pdf');
    await writeFile(edited, output);
    const sourceText = text(path);
    const outputText = text(edited);
    expect(sourceText).not.toContain(note);
    expect(outputText.split(note)).toHaveLength(2);
    expect(words(outputText.replace(note, ''))).toBe(words(sourceText));
    const pageCount = sourceText.split('\f').length - 1;
    expect(outputText.split('\f').length - 1).toBe(pageCount);
    expect(fonts(edited)).toEqual(expect.arrayContaining(fonts(path)));
    const unchanged = [];
    for (let number = 2; number <= pageCount; number++) {
      const sourcePixels = pixels(path, number);
      const digest = hash(sourcePixels);
      expect(hash(pixels(edited, number)), 'page ' + number).toBe(digest);
      unchanged.push({ page: number, sha256: digest, bytes: sourcePixels.length });
    }
    documents.push({ name: basename(path), inputBytes: input.length, inputSha256: hash(input),
      outputBytes: output.length, outputSha256: hash(output), pageCount, sourceFonts: fonts(path), unchanged,
      observedMs: { open: openMs, firstRaster: firstRasterMs, editedRaster: editedRasterMs, export: exportMs } });
  }
  const encrypted = process.env.PDF_EDITOR_ENCRYPTED;
  if (encrypted) {
    await page.locator('#fileInput').setInputFiles(encrypted);
    await expect(page.locator('.toast.error').last()).toContainText('Passwortgeschützte');
    await expect(page.locator('#fileName')).toHaveText(basename(files.at(-1)!));
  }
  const report = { url: page.url(), browser: browser.browserType().name() + ' ' + browser.version(), poppler: spawnSync('pdftoppm', ['-v'], { encoding: 'utf8' }).stderr.split('\n')[0],
    documents, encrypted: encrypted && { name: basename(encrypted), sha256: hash(await readFile(encrypted)) } };
  await writeFile(info.outputPath('corpus-evidence.json'), JSON.stringify(report, null, 2) + '\n');
});
