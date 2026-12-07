#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parseArgs } from 'node:util';

const help = `Usage: pdf-editor <command>

  inspect INPUT.pdf                       Inspect pages, dimensions, and rotation
  edit INPUT.pdf OUTPUT.pdf                Apply a plan and save a new PDF
      --operations operations.json         Ordered text, annotation, drag, and rotation operations
      --config config.json                 Apply browser editor settings
      --disclaimer default|on|off          Override the initial disclaimer checkbox
      --allow-remove-signatures            Approve downloading an unsigned edited copy
      --test-signature NAME                Add a FAKE, invalid signature for test data only
      --signed-at 2026-12-07T10:15:00Z     Its UTC signing time (default: now)
      --signature-style sample|realistic   MUSTER banner (default) or a close-to-real layout
  config [--schema]                        Print built-in settings or their schema
  install-browser [--with-deps]            Install this version’s Chromium headless shell
  mcp                                      Start the local MCP server over stdio
  --version                                Print the package version`;

const jsonFile = async filename => {
    try { return JSON.parse(await readFile(filename, 'utf8')); }
    catch (error) { throw new Error(`Could not read ${filename}: ${error.message}`); }
};

async function installBrowser(values) {
    const require = createRequire(import.meta.url);
    const cli = path.join(path.dirname(require.resolve('playwright/package.json')), 'cli.js');
    const args = ['install', '--only-shell'];
    if (values['with-deps']) args.push('--with-deps');
    args.push('chromium');
    const exitCode = await new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [cli, ...args], { stdio: 'inherit' });
        child.once('error', reject);
        child.once('exit', (code, signal) => resolve(signal ? 1 : code));
    });
    process.exitCode = exitCode;
}

const commands = {
    inspect: { count: 1 },
    edit: { count: 2, options: {
        operations: { type: 'string' }, config: { type: 'string' }, disclaimer: { type: 'string' },
        'allow-remove-signatures': { type: 'boolean' }, 'test-signature': { type: 'string' }, 'signed-at': { type: 'string' }, 'signature-style': { type: 'string' },
    } },
    config: { count: 0, options: { schema: { type: 'boolean' } } },
    'install-browser': { count: 0, options: { 'with-deps': { type: 'boolean' } } },
    mcp: { count: 0 },
};

async function main([command, ...args]) {
    const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
    if (!command || command === '--help' || command === '-h' || command === 'help') {
        console.log(help);
        return;
    }
    if (command === '--version' && !args.length) {
        console.log(version);
        return;
    }
    if (!Object.hasOwn(commands, command)) throw new Error(`Unknown command ${command}. Run pdf-editor --help.`);
    const spec = commands[command];
    const { values, positionals } = parseArgs({
        args, allowPositionals: true, strict: true,
        options: { ...spec.options, help: { type: 'boolean', short: 'h' } },
    });
    if (values.help) {
        console.log(help);
        return;
    }
    if (positionals.length !== spec.count) throw new Error(`Invalid arguments for ${command}. Run pdf-editor --help.`);
    if (command === 'install-browser') return installBrowser(values);
    if (command === 'mcp') {
        const { serveMcp } = await import('../lib/mcp.mjs');
        return serveMcp(version);
    }
    if (command === 'config') {
        const { readConfig } = await import('../lib/site.mjs');
        console.log(JSON.stringify(await readConfig(values.schema), null, 2));
        return;
    }
    const { editPDF, inspectPDF } = await import('../lib/engine.mjs');
    const [input, output] = positionals;
    const result = command === 'inspect' ? await inspectPDF({ input }) : await editPDF({
        input, output, operations: values.operations ? await jsonFile(values.operations) : undefined,
        config: values.config ? await jsonFile(values.config) : undefined,
        disclaimer: values.disclaimer, allowRemoveSignatures: values['allow-remove-signatures'],
        testSignature: values['test-signature'] === undefined && values['signed-at'] === undefined && values['signature-style'] === undefined
            ? undefined : { signer: values['test-signature'], signedAt: values['signed-at'], style: values['signature-style'] },
    });
    console.log(JSON.stringify(result, null, 2));
}

try { await main(process.argv.slice(2)); }
catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
