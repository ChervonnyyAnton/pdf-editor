import { constants } from 'node:fs';
import { copyFile, lstat, stat } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { editInput, inspectInput } from './contracts.mjs';
import { startSite } from './site.mjs';

const timeout = 30_000;
const shapeNames = { rectangle: 'rect', ellipse: 'circle', arrow: 'arrow' };
const toolLabels = { text: 'Text tool', highlight: 'Highlight', underline: 'Underline', shape: 'Shape' };
const button = (page, name) => page.getByRole('button', { name, exact: true });
const canvas = page => page.locator('#pdfCanvas');

async function documentInput(input) {
    const file = path.resolve(input);
    const details = await stat(file).catch(error => {
        if (error.code === 'ENOENT') throw new Error(`Input PDF was not found: ${file}`);
        throw error;
    });
    if (!path.basename(file).toLowerCase().endsWith('.pdf') || !details.isFile()) {
        throw new Error('Choose a local .pdf file.');
    }
    if (!details.size || details.size > 50 * 1024 ** 2) throw new Error('The input PDF must be between 1 byte and 50 MiB.');
    return file;
}

async function outputPath(output) {
    const file = path.resolve(output);
    if (!path.basename(file).toLowerCase().endsWith('.pdf')) throw new Error('Use a .pdf extension for the output.');
    const existing = await lstat(file).catch(error => {
        if (error.code !== 'ENOENT') throw error;
    });
    if (existing) throw new Error(`Output already exists: ${file}`);
    if (!(await stat(path.dirname(file)).catch(() => undefined))?.isDirectory()) throw new Error('The output directory must already exist.');
    return file;
}

async function withPage(run, signal) {
    signal?.throwIfAborted();
    const site = await startSite();
    let browser;
    let closing;
    const closeBrowser = () => browser && (closing ??= browser.close());
    const cancel = () => { void closeBrowser()?.catch(() => undefined); };
    signal?.addEventListener('abort', cancel, { once: true });
    try {
        signal?.throwIfAborted();
        browser = await chromium.launch().catch(error => {
            if (error.message.includes('Executable doesn\'t exist')) {
                throw new Error('Chromium is missing. Run pdf-editor install-browser first.');
            }
            throw error;
        });
        signal?.throwIfAborted();
        const context = await browser.newContext({ acceptDownloads: true, serviceWorkers: 'block', viewport: { width: 1440, height: 1100 } });
        await context.route('**/*', route => route.request().url().startsWith(site.url) ? route.continue() : route.abort());
        const page = await context.newPage();
        page.setDefaultTimeout(timeout);
        await page.addInitScript(() => {
            window.editorNotices = [];
            new MutationObserver(records => {
                for (const { addedNodes } of records) for (const node of addedNodes) {
                    if (node instanceof HTMLElement && node.classList.contains('toast')) {
                        window.editorNotices.push({ type: node.classList[1], text: node.textContent });
                    }
                }
            }).observe(document, { childList: true, subtree: true });
            document.addEventListener('change', event => {
                if (event.target.id === 'fileInput') window.editorSourceFile = event.target.files[0];
            }, true);
        });
        await page.goto(site.url);
        return await run(page);
    } finally {
        signal?.removeEventListener('abort', cancel);
        try { await closeBrowser(); }
        finally { await site.close(); }
    }
}

const noticeIndex = page => page.evaluate(() => window.editorNotices.length);

async function status(page, { since, ready, number, failureOnly = false }) {
    const observed = await page.waitForFunction(({ since, ready, number, failureOnly }) => {
        const notices = window.editorNotices.slice(since);
        const invalid = notices.find(item => ['error', 'warning'].includes(item.type));
        if (invalid) return { error: invalid.text };
        if (failureOnly) return false;
        if (ready && !notices.some(item => item.text === ready)) return false;
        if (number) {
            const surface = document.querySelector('#pdfCanvas');
            if (surface.dataset.page !== String(number) || surface.getAttribute('aria-busy') === 'true') return false;
        }
        return { success: true };
    }, { since, ready, number, failureOnly });
    const result = await observed.jsonValue();
    await observed.dispose();
    if (result.error) throw new Error(result.error);
}

async function open(page, input) {
    const since = await noticeIndex(page);
    await page.getByLabel('Choose PDF file').setInputFiles(input);
    await status(page, { since, number: 1 });
    const label = await page.locator('#pageInfo').textContent();
    return Number(label.split('/').at(-1).trim());
}

async function navigate(page, current, target) {
    const next = target > current ? 1 : -1;
    const control = button(page, next > 0 ? 'Next page' : 'Previous page');
    while (current !== target) {
        if (await control.isDisabled()) throw new Error('Page navigation is disabled by the configuration.');
        const since = await noticeIndex(page);
        await control.click();
        current += next;
        await status(page, { since, number: current });
    }
}

// Exact page fractions go through the editor's own placement path, the one its keyboard controls use.
async function choosePoint(page, point) {
    await canvas(page).evaluate((surface, detail) => surface.dispatchEvent(new CustomEvent('choosepoint', { detail })), point);
}

async function editOperation(page, op, number, textStyle) {
    const since = await noticeIndex(page);
    if (op.type === 'rotate') {
        const control = button(page, 'Rotate page');
        if (await control.isDisabled()) throw new Error('Page rotation is disabled by the configuration.');
        for (let turn = 0; turn < op.degrees / 90; turn++) {
            await control.click();
            await status(page, { since, number });
        }
        return;
    }
    if (op.type === 'undo') {
        const control = button(page, 'Undo last annotation');
        if (await control.isDisabled()) throw new Error('There is no annotation to undo.');
        await control.click();
        await status(page, { since, number });
        return;
    }
    if (op.type === 'drag') {
        await button(page, 'Select').click();
        await canvas(page).evaluate((surface, detail) => surface.dispatchEvent(new CustomEvent('dragpoints', { detail })), { from: op.from, to: op.to });
        await status(page, { since, number });
        return;
    }
    const shape = shapeNames[op.type];
    const tool = button(page, toolLabels[shape ? 'shape' : op.type]);
    if (!(await tool.isVisible())) throw new Error(`The ${op.type} tool is disabled by the configuration.`);
    await tool.click();
    if (op.type === 'text') {
        // Omitted style values use the configured defaults, not the previous operation's choice.
        await selectOption(page, 'Choose font', op.font ?? textStyle.font);
        await selectOption(page, 'Choose text size', op.size === undefined ? textStyle.size : `${op.size}pt`);
        await page.getByLabel('Choose text color').fill(op.color ?? textStyle.color);
        await choosePoint(page, op.at);
        await page.getByLabel('Enter text to place').fill(op.text);
        await button(page, 'Apply text to PDF').click();
        await status(page, { since, ready: 'Text added', number });
        return;
    }
    if (shape) await selectOption(page, 'Shape type', shape);
    if (op.color !== undefined) await page.getByLabel('Choose annotation color').fill(op.color);
    if (op.type === 'rectangle' || op.type === 'ellipse') {
        await page.getByLabel('Shape fill').selectOption(op.fillColor === undefined ? 'none' : op.fillColor === 'same' ? 'same' : 'custom');
        if (op.fillColor?.startsWith('#')) await page.getByLabel('Choose fill color').fill(op.fillColor);
    }
    await choosePoint(page, op.from);
    await choosePoint(page, op.to);
    await status(page, { since, number });
    if (await page.locator('#canvasGuide').isVisible()) {
        throw new Error('The annotation is too small. Choose points farther apart on the page.');
    }
}

async function selectOption(page, label, value) {
    const select = page.getByLabel(label);
    const options = await select.locator('option').evaluateAll(elements => elements.map(option => option.value));
    if (!options.includes(value)) throw new Error(`${label}: ${value} is unavailable in this configuration.`);
    await select.selectOption(value);
}

async function download(page, output, allowRemoveSignatures, signal) {
    const since = await noticeIndex(page);
    const consent = new Promise((_, reject) => page.once('dialog', dialog => {
        if (allowRemoveSignatures && dialog.type() === 'confirm' && dialog.message().includes('digital signature')) {
            void dialog.accept().catch(reject);
        } else {
            void dialog.dismiss().then(() => reject(new Error(dialog.message())), reject);
        }
    }));
    const result = Promise.race([page.waitForEvent('download'), consent, status(page, { since, failureOnly: true })]);
    const [download] = await Promise.all([result, button(page, 'Download PDF').click()]);
    const source = await download.path();
    signal?.throwIfAborted();
    try {
        await copyFile(source, output, constants.COPYFILE_EXCL);
    } catch (error) {
        if (error.code === 'EEXIST') throw new Error(`Output already exists: ${output}`);
        throw error;
    }
}

export async function editPDF(request, signal) {
    signal?.throwIfAborted();
    const { input, output, config, disclaimer, operations, allowRemoveSignatures, testSignature } = editInput.parse(request);
    const [source, destination] = await Promise.all([documentInput(input), outputPath(output)]);
    return withPage(async page => {
        if (config !== undefined) {
            const since = await noticeIndex(page);
            await button(page, 'Edit configuration').click();
            await page.getByLabel('JSON configuration').fill(JSON.stringify(config));
            await button(page, 'Save configuration').click();
            await status(page, { since, ready: 'Configuration saved' });
        }
        if (disclaimer !== 'default') await page.getByLabel('Enable disclaimer').setChecked(disclaimer === 'on');
        if (testSignature) {
            await page.getByLabel('Add an invalid test signature').check();
            await page.getByLabel('Signer', { exact: true }).fill(testSignature.signer);
            await page.getByLabel('Signing time (UTC)').fill(testSignature.signedAt ?? '');
            await page.getByLabel('Style', { exact: true }).selectOption(testSignature.style);
        }
        const pages = await open(page, source);
        const textStyle = await page.evaluate(() => ({
            font: document.getElementById('textFont').value,
            size: document.getElementById('textSize').value,
            color: document.getElementById('textColor').value
        }));
        let current = 1;
        for (const [index, op] of operations.entries()) {
            try {
                if (op.page !== undefined) {
                    if (op.page > pages) throw new Error(`Page ${op.page} is outside the document (${pages} pages).`);
                    await navigate(page, current, op.page);
                    current = op.page;
                }
                await editOperation(page, op, current, textStyle);
            } catch (error) {
                throw new Error(`Operation ${index + 1} (${op.type}): ${error.message}`);
            }
        }
        await download(page, destination, allowRemoveSignatures, signal);
        return { output: destination, pages, operations: operations.length };
    }, signal);
}

export async function inspectPDF(request, signal) {
    signal?.throwIfAborted();
    const source = await documentInput(inspectInput.parse(request).input);
    return withPage(async page => {
        await page.getByLabel('Enable disclaimer').uncheck();
        const pages = await open(page, source);
        const sizes = await page.waitForFunction(async () => {
            const { getDocument, GlobalWorkerOptions } = await import('/assets/pdf.min.mjs');
            GlobalWorkerOptions.workerSrc = '/assets/pdf.worker.min.mjs';
            const data = await window.editorSourceFile.arrayBuffer();
            const task = getDocument({ data, isEvalSupported: false });
            try {
                const pdf = await task.promise;
                const dimensions = [];
                for (let n = 1; n <= pdf.numPages; n++) {
                    const page = await pdf.getPage(n);
                    const { width, height, rotation } = page.getViewport({ scale: 1 });
                    dimensions.push({ page: n, widthPoints: width, heightPoints: height, rotation });
                }
                return dimensions;
            } finally { await task.destroy(); }
        });
        const pageSizes = await sizes.jsonValue();
        await sizes.dispose();
        return { input: source, pages, pageSizes };
    }, signal);
}
