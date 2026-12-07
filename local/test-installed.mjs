import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { decodePDFRawStream, PDFArray, PDFDocument, PDFRawStream } from 'pdf-lib';

const tarball = process.argv[2] && path.resolve(process.argv[2]);
if (!tarball || !process.env.npm_execpath) throw new Error('Usage: npm run test:local -- /path/to/pdf-editor-local-<version>.tgz');
const temporary = await mkdtemp(path.join(os.tmpdir(), 'pdf-editor-installed-'));
const npm = (...args) => execFileSync(process.execPath, [process.env.npm_execpath, ...args], { cwd: temporary, encoding: 'utf8' });

try {
    npm('install', '--ignore-scripts', '--no-audit', '--no-fund', tarball);
    const installed = path.join(temporary, 'node_modules', 'pdf-editor-local');
    const bin = path.join(installed, 'bin', 'pdf-editor.mjs');
    const shim = process.platform === 'win32' ? 'pdf-editor.cmd' : 'pdf-editor';
    await access(path.join(temporary, 'node_modules', '.bin', shim));
    const { version } = JSON.parse(await readFile(path.join(installed, 'package.json'), 'utf8'));
    assert.equal(npm('exec', '--offline', '--', 'pdf-editor', '--version').trim(), version);
    assert.equal(version, JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version, 'the app and the local package share one version');
    const run = (...args) => execFileSync(process.execPath, [bin, ...args], { cwd: temporary, encoding: 'utf8', timeout: 120_000 });
    const json = (...args) => JSON.parse(run(...args));
    const config = json('config');
    assert.equal(json('config', '--schema').title, 'PDF Editor Configuration Schema');
    if (process.env.PDF_EDITOR_SKIP_BROWSER_INSTALL !== '1') {
        const flags = process.env.PDF_EDITOR_BROWSER_WITH_DEPS === '1' ? ['--with-deps'] : [];
        execFileSync(process.execPath, [bin, 'install-browser', ...flags], { cwd: temporary, stdio: 'inherit', timeout: 360_000 });
    }

    const { startSite } = await import(pathToFileURL(path.join(installed, 'lib', 'site.mjs')).href);
    const site = await startSite();
    try {
        assert.equal(new URL(site.url).hostname, '127.0.0.1');
        assert.equal((await fetch(site.url)).status, 200);
        assert.equal((await fetch(new URL('assets/pdf.worker.min.mjs', site.url), { method: 'HEAD' })).status, 200);
        for (const url of ['config.json', 'asset/../../package.json', 'assets/%2e%2e/package.json', 'source.pdf', '/C:/Windows/win.ini', '/etc/passwd']) {
            assert.equal((await fetch(new URL(url, site.url))).status, 404, url);
        }
        assert.equal((await fetch(site.url, { method: 'POST' })).status, 405);
    } finally { await site.close(); }

    const source = path.join(temporary, 'source.pdf');
    const document = await PDFDocument.create();
    document.addPage([600, 760]).drawText('Original page one', { x: 12, y: 715 });
    document.addPage([400, 600]).drawText('Original page two', { x: 12, y: 540 });
    const bytes = Buffer.from(await document.save());
    await writeFile(source, bytes);
    const inspected = json('inspect', source);
    assert.deepEqual(inspected.pageSizes, [
        { page: 1, widthPoints: 600, heightPoints: 760, rotation: 0 },
        { page: 2, widthPoints: 400, heightPoints: 600, rotation: 0 },
    ]);
    const unchanged = path.join(temporary, 'unchanged.pdf');
    json('edit', source, unchanged, '--disclaimer', 'off');
    assert.deepEqual(await readFile(unchanged), bytes);
    assert.throws(() => run('edit', source, unchanged), /Output already exists/);
    assert.deepEqual(await readFile(unchanged), bytes);

    const operations = [
        { type: 'text', page: 1, at: [0.2, 0.25], text: 'CLI sample: Grüß dich', size: 12, color: '#222222' },
        { type: 'highlight', from: [0.1, 0.39], to: [0.35, 0.43] },
        { type: 'underline', from: [0.1, 0.50], to: [0.33, 0.50] },
        { type: 'rectangle', from: [0.45, 0.45], to: [0.72, 0.56] },
        { type: 'ellipse', from: [0.1, 0.66], to: [0.32, 0.8], fillColor: '#336699' },
        { type: 'rectangle', from: [0.75, 0.1], to: [0.9, 0.2], color: '#ff0000', fillColor: 'same' },
        { type: 'arrow', from: [0.45, 0.68], to: [0.71, 0.78] },
        { type: 'text', page: 1, at: [0.1, 0.92], text: 'Undo this line' },
        { type: 'undo' },
        { type: 'rotate', page: 2, degrees: 90 },
    ];
    const cliOutput = path.join(temporary, 'cli.pdf');
    const plan = path.join(temporary, 'operations.json');
    const settings = path.join(temporary, 'settings.json');
    config.disclaimer.text = 'Shared renderer test';
    await writeFile(plan, JSON.stringify(operations));
    await writeFile(settings, JSON.stringify(config));
    assert.deepEqual(json('edit', source, cliOutput, '--operations', plan, '--config', settings), {
        output: cliOutput, pages: 2, operations: operations.length,
    });
    const editedBytes = await readFile(cliOutput);
    const edited = await PDFDocument.load(editedBytes);
    assert.equal(edited.getPage(1).getRotation().angle, 90);
    const first = edited.getPage(0);
    const contents = first.node.Contents();
    assert.ok(contents instanceof PDFArray);
    assert.ok(contents.size() >= 2);
    const added = edited.context.lookup(contents.get(contents.size() - 1), PDFRawStream);
    const operators = Buffer.from(decodePDFRawStream(added).decode()).toString('latin1');
    assert.match(operators, / l\nh\nS\n/, 'overlay includes a closed stroked rectangle');
    assert.match(operators, /\bc\b/, 'overlay includes the ellipse curves');
    assert.match(operators, /0\.2 0\.4 0\.6 rg/, 'overlay fills the ellipse with its own color');
    assert.match(operators, /1 0 0 rg[^]*\bB\b/, 'overlay fills the rectangle with its outline color');
    assert.equal([...operators.matchAll(/\bBT\b/g)].length, 2, 'overlay includes added text and disclaimer, omitting undone text');
    assert.equal(json('inspect', cliOutput).pageSizes[1].rotation, 90);

    // Omitted text styles fall back to the defaults, and page fractions are exact up to the page edge.
    const exactPlan = path.join(temporary, 'exact.json');
    const exactOutput = path.join(temporary, 'exact.pdf');
    await writeFile(exactPlan, JSON.stringify([
        { type: 'text', at: [0.1, 0.1], text: 'Styled', font: 'courier', size: 12, color: '#ff0000' },
        { type: 'text', at: [0.1, 0.3], text: 'Default' },
        { type: 'rectangle', from: [0, 0.5], to: [1, 1] },
    ]));
    json('edit', source, exactOutput, '--operations', exactPlan, '--disclaimer', 'off');
    const exact = await PDFDocument.load(await readFile(exactOutput));
    const exactContents = exact.getPage(0).node.Contents();
    const overlay = Buffer.from(decodePDFRawStream(exact.context.lookup(exactContents.get(exactContents.size() - 1), PDFRawStream)).decode()).toString('latin1');
    const texts = overlay.split('BT').slice(1);
    assert.match(texts[0], /1 0 0 rg[^]*12 Tf/, 'the first text is red and 12 pt');
    assert.match(texts[1], /0 0 0 rg[^]*10 Tf/, 'the second text uses the default black 10 pt');
    assert.match(overlay, /\n0 0 m\n0 380 l\n600 380 l\n600 0 l\n/, 'the rectangle reaches the page edges exactly');

    // A drag moves an addition from a point on it and resizes it from a corner, like the Select tool.
    const dragPlan = path.join(temporary, 'drag.json');
    const dragOutput = path.join(temporary, 'drag.pdf');
    await writeFile(dragPlan, JSON.stringify([
        { type: 'rectangle', from: [0.1, 0.1], to: [0.3, 0.3] },
        { type: 'drag', from: [0.2, 0.2], to: [0.5, 0.4] },
        { type: 'drag', from: [0.6, 0.5], to: [0.9, 0.9] },
    ]));
    json('edit', source, dragOutput, '--operations', dragPlan, '--disclaimer', 'off');
    const dragged = await PDFDocument.load(await readFile(dragOutput));
    const draggedContents = dragged.getPage(0).node.Contents();
    const draggedOverlay = Buffer.from(decodePDFRawStream(dragged.context.lookup(draggedContents.get(draggedContents.size() - 1), PDFRawStream)).decode()).toString('latin1');
    const [, x, y, height, width] = draggedOverlay.match(/1 0 0 1 ([\d.]+) ([\d.]+) cm[^]*?\n0 0 m\n0 ([\d.]+) l\n([\d.]+) /).map(Number);
    assert.deepEqual([x, y, width, height].map(Math.round), [240, 76, 300, 456], 'the rectangle was moved, then resized from its corner');
    await writeFile(dragPlan, JSON.stringify([{ type: 'drag', from: [0.5, 0.5], to: [0.6, 0.6] }]));
    assert.throws(() => run('edit', source, path.join(temporary, 'no-drag.pdf'), '--operations', dragPlan), /Operation 1 \(drag\): There is no addition at this point/);

    // A fake test signature: deterministic for a fixed signing time, cryptographically intact, marked invalid.
    const signedPlan = path.join(temporary, 'test-signature.pdf');
    const testSignature = { signer: 'Max Mustermann', signedAt: '2026-12-07T10:15:00Z' };
    json('edit', source, signedPlan, '--disclaimer', 'off', '--test-signature', testSignature.signer, '--signed-at', testSignature.signedAt);
    const testSigned = await readFile(signedPlan);
    assert.match(testSigned.toString('latin1'), /\/SubFilter \/ETSI\.CAdES\.detached/);
    assert.match(testSigned.toString('latin1'), /\/T \(Testsignatur 1\)/);
    // The close-to-real style replaces the MUSTER banner and its reason; the test certificate stays.
    const realisticPlan = path.join(temporary, 'realistic-signature.pdf');
    json('edit', source, realisticPlan, '--disclaimer', 'off', '--test-signature', testSignature.signer, '--signed-at', testSignature.signedAt,
        '--signature-style', 'realistic');
    const realistic = (await readFile(realisticPlan)).toString('latin1');
    const reason = text => 'FEFF' + Buffer.from(text, 'utf16le').swap16().toString('hex');
    assert.ok(realistic.toLowerCase().includes(reason('Testsignatur ohne Rechtswirkung.').toLowerCase()));
    assert.ok(!testSigned.toString('latin1').toLowerCase().includes(reason('Testsignatur ohne Rechtswirkung.').toLowerCase()));
    assert.throws(() => run('edit', source, path.join(temporary, 'bad-style.pdf'), '--test-signature', 'A', '--signature-style', 'real'), /style/);

    const requireInstalled = createRequire(bin);
    const sdk = async suffix => import(pathToFileURL(requireInstalled.resolve(`@modelcontextprotocol/sdk/${suffix}`)).href);
    const { Client } = await sdk('client/index.js');
    const { StdioClientTransport } = await sdk('client/stdio.js');
    const client = new Client({ name: 'pdf-editor-installed-test', version: '1.0.0' });
    const env = Object.fromEntries(['PLAYWRIGHT_BROWSERS_PATH', 'PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS', 'LD_LIBRARY_PATH']
        .filter(key => process.env[key] !== undefined).map(key => [key, process.env[key]]));
    const transport = new StdioClientTransport({ command: process.execPath, args: [bin, 'mcp'], cwd: temporary, env });
    await client.connect(transport);
    try {
        // Slow CI runners (Windows) can take longer than the SDK's 60 s default to start a browser.
        const slow = { timeout: 180_000 };
        const { tools } = await client.listTools();
        assert.deepEqual(tools.map(tool => tool.name).sort(), ['pdf_editor_config', 'pdf_editor_edit', 'pdf_editor_inspect']);
        const inspection = await client.callTool({ name: 'pdf_editor_inspect', arguments: { input: source } }, undefined, slow);
        assert.ok(!inspection.isError, inspection.content[0]?.text);
        assert.deepEqual(inspection.structuredContent, inspected);
        const schema = await client.callTool({ name: 'pdf_editor_config', arguments: { schema: true } }, undefined, slow);
        assert.ok(!schema.isError, schema.content[0]?.text);
        assert.equal(schema.structuredContent.title, 'PDF Editor Configuration Schema');
        const mcpOutput = path.join(temporary, 'mcp.pdf');
        const result = await client.callTool({ name: 'pdf_editor_edit', arguments: { input: source, output: mcpOutput, operations, config } }, undefined, slow);
        assert.ok(!result.isError, result.content[0]?.text);
        assert.deepEqual(await readFile(mcpOutput), editedBytes, 'CLI and MCP export identical PDFs');
        const mcpSigned = path.join(temporary, 'mcp-test-signature.pdf');
        const signedResult = await client.callTool({ name: 'pdf_editor_edit', arguments: { input: source, output: mcpSigned, disclaimer: 'off', testSignature } }, undefined, slow);
        assert.ok(!signedResult.isError, signedResult.content[0]?.text);
        assert.deepEqual(await readFile(mcpSigned), testSigned, 'CLI and MCP export identical test signatures');
        const failed = await client.callTool({ name: 'pdf_editor_edit', arguments: { input: source, output: mcpOutput } }, undefined, slow);
        assert.equal(failed.isError, true);
        assert.match(failed.content[0].text, /Output already exists/);
        const cancelledOutput = path.join(temporary, 'cancelled.pdf');
        const controller = new AbortController();
        const cancelled = client.callTool({ name: 'pdf_editor_edit', arguments: {
            input: source, output: cancelledOutput,
            operations: Array.from({ length: 60 }, () => ({ type: 'rotate', degrees: 90 })),
        } }, undefined, { ...slow, signal: controller.signal });
        const rejected = assert.rejects(cancelled, /abort|cancel/i);
        await delay(100);
        controller.abort();
        await rejected;
        await client.callTool({ name: 'pdf_editor_config', arguments: {} }, undefined, slow);
        await assert.rejects(access(cancelledOutput), { code: 'ENOENT' });
    } finally { await client.close(); }

    const signed = path.join(temporary, 'signed.pdf');
    const signedOutput = path.join(temporary, 'signed-edited.pdf');
    await writeFile(signed, Buffer.from(await readFile(new URL('../tests/fixtures/signed.pdf.base64', import.meta.url), 'utf8'), 'base64'));
    assert.throws(() => run('edit', signed, signedOutput), /signature will be removed/i);
    await assert.rejects(access(signedOutput), { code: 'ENOENT' });
    json('edit', signed, signedOutput, '--allow-remove-signatures');
    assert.notDeepEqual(await readFile(signedOutput), await readFile(signed));
    console.log('Installed PDF Editor CLI and MCP passed local asset isolation, settings, edits, byte parity, and signature consent.');
} finally { await rm(temporary, { recursive: true, force: true }); }
