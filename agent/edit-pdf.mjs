import { constants } from 'node:fs';
import { copyFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';

const [input, output, text, ...extra] = process.argv.slice(2);
if (input === '--help' || !input || !output || extra.length) {
    console.log('Usage: node agent/edit-pdf.mjs input.pdf output.pdf ["Text to add"]');
    process.exit(input === '--help' ? 0 : 1);
}

const appUrl = new URL(process.env.APP_URL ?? 'http://127.0.0.1:4174/pdf-editor/');
if (!['http:', 'https:'].includes(appUrl.protocol)) throw new Error('APP_URL must be an HTTP(S) URL.');

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
    const page = await browser.newPage({ acceptDownloads: true });
    const button = name => page.getByRole('button', { name, exact: true });
    const canvas = page.locator('#pdfCanvas');
    const expectPage = async () => {
        await expect(canvas).toHaveAttribute('data-page', '1');
        await expect(canvas).not.toHaveAttribute('aria-busy', 'true');
    };
    await page.goto(appUrl.href);
    if (new URL(page.url()).origin !== appUrl.origin) {
        throw new Error('The app redirected to a different origin.');
    }
    await page.getByRole('checkbox', { name: 'Enable disclaimer' }).uncheck();
    await page.getByLabel('Choose PDF file').setInputFiles(input);
    await expectPage();

    if (text !== undefined) {
        if (!text.trim()) throw new Error('Provide text with at least one visible character.');
        await button('Text tool').click();
        await canvas.press('Enter');
        const textInput = page.getByRole('textbox', { name: 'Enter text to place' });
        await textInput.fill(text);
        await button('Apply text to PDF').click();
        await expect(textInput).toHaveValue('');
        await expectPage();
    }

    const consent = page.waitForEvent('dialog').then(async dialog => {
        const message = dialog.message();
        await dialog.dismiss();
        throw new Error(message);
    });
    const download = page.waitForEvent('download');
    const result = Promise.race([download, consent]);
    // Start listening before clicking and handle a dialog or download in either order.
    const [file] = await Promise.all([result, button('Download PDF').click()]);
    const path = await file.path();
    if (!path) throw new Error('The browser did not save the PDF.');
    await copyFile(path, output, constants.COPYFILE_EXCL);
    console.log(output);
} finally {
    await browser.close();
}
