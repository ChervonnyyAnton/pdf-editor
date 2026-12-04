import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { validator } from '@exodus/schemasafe';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
if (args.length && (args.length !== 1 || args[0] !== '--local-package')) {
  throw new Error('Usage: node build.mjs [--local-package]');
}
const root = path.dirname(fileURLToPath(import.meta.url));
const output = path.join(root, args.length ? 'local/app' : '.pages/pdf-editor');
const assets = [
  ['LICENSE-schemasafe', '@exodus/schemasafe/LICENSE'],
  ['bidi.min.mjs', 'bidi-js/dist/bidi.min.mjs'],
  ['LICENSE-bidi-js', 'bidi-js/LICENSE.txt'],
  ['DejaVuSans.ttf', 'dejavu-fonts-ttf/ttf/DejaVuSans.ttf'],
  ['LICENSE-DejaVu', 'dejavu-fonts-ttf/LICENSE'],
  ['pdf-lib.min.js', 'pdf-lib/dist/pdf-lib.min.js'],
  ['LICENSE-pdf-lib', 'pdf-lib/LICENSE.md'],
  ['fontkit.umd.min.js', '@pdf-lib/fontkit/dist/fontkit.umd.min.js'],
  ['pdf.min.mjs', 'pdfjs-dist/legacy/build/pdf.min.mjs'],
  ['pdf.worker.min.mjs', 'pdfjs-dist/legacy/build/pdf.worker.min.mjs'],
  ['LICENSE-PDF.js', 'pdfjs-dist/LICENSE'],
  ['cmaps', 'pdfjs-dist/cmaps'],
  ['standard_fonts', 'pdfjs-dist/standard_fonts'],
  ['wasm', 'pdfjs-dist/wasm'],
  ['iccs', 'pdfjs-dist/iccs'],
];

await rm(output, { recursive: true, force: true });
await mkdir(path.join(output, 'assets'), { recursive: true });
for (const file of ['index.html', 'llms.txt', '.nojekyll']) {
  await cp(path.join(root, file), path.join(output, file));
}
await cp(path.join(root, 'editor.mjs'), path.join(output, 'editor.mjs'));
await cp(path.join(root, 'LICENSE-fontkit'), path.join(output, 'assets', 'LICENSE-fontkit'));
for (const [name, source] of assets) {
  await cp(path.join(root, 'node_modules', source), path.join(output, 'assets', name), { recursive: true });
}

const schema = JSON.parse(await readFile(path.join(root, 'config-schema.json'), 'utf8'));
const validate = validator(schema, { includeErrors: true });
await writeFile(path.join(output, 'assets', 'validate-config.mjs'), 'export default ' + validate.toModule() + '\n');
