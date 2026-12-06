import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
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
// The browser uses the embedded default; the CLI and MCP report config.json. Keep them identical and valid.
const embedded = /<script[^>]*id="defaultConfig"[^>]*>([\s\S]*?)<\/script>/.exec(await readFile(path.join(root, 'index.html'), 'utf8'));
const published = JSON.parse(await readFile(path.join(root, 'config.json'), 'utf8'));
if (!embedded || !isDeepStrictEqual(JSON.parse(embedded[1]), published)) throw new Error('index.html defaultConfig differs from config.json');
if (!validate(published)) throw new Error('config.json does not match config-schema.json: ' + JSON.stringify(validate.errors));
await writeFile(path.join(output, 'assets', 'validate-config.mjs'), 'export default ' + validate.toModule() + '\n');

// Single-file build: the same page with every script and asset embedded, for use offline from disk.
if (!args.length) {
  const { readdir } = await import('node:fs/promises');
  const read = file => readFile(path.join(output, file));
  const base64 = async file => (await read(file)).toString('base64');
  const inline = code => code.replace(/<\/(script)/gi, '<\\/$1');
  const embeddedAssets = { 'pdf.worker.min.mjs': await base64('assets/pdf.worker.min.mjs'), 'DejaVuSans.ttf': await base64('assets/DejaVuSans.ttf') };
  for (const folder of ['cmaps', 'standard_fonts', 'wasm']) {
    for (const file of (await readdir(path.join(output, 'assets', folder))).sort()) {
      if (!/^(LICENSE|COPYING)/i.test(file)) embeddedAssets[folder + '/' + file] = await base64(`assets/${folder}/${file}`);
    }
  }
  const icc = await base64('assets/iccs/CGATS001Compat-v2-micro.icc');
  const moduleUrl = async file => 'data:text/javascript;base64,' + await base64(file);
  const imports = {
    './assets/pdf.min.mjs': await moduleUrl('assets/pdf.min.mjs'),
    './assets/validate-config.mjs': await moduleUrl('assets/validate-config.mjs'),
    './assets/bidi.min.mjs': await moduleUrl('assets/bidi.min.mjs'),
  };
  let editor = (await read('editor.mjs')).toString();
  // PDF.js reads the CMYK profile with a synchronous request in its worker; a data URL keeps the appended file name in its fragment.
  const iccSource = "iccUrl: assetUrl('iccs/')";
  if (editor.split(iccSource).length !== 2) throw new Error('editor.mjs: expected one iccUrl option');
  editor = editor.replace(iccSource, () => `iccUrl: 'data:application/vnd.iccprofile;base64,${icc}#/'`);
  const notices = [];
  for (const file of (await readdir(path.join(output, 'assets'))).filter(name => name.startsWith('LICENSE')).sort()) {
    notices.push(file.slice('LICENSE-'.length) + '\n' + (await read('assets/' + file)).toString());
  }
  // The embedded PDF.js data folders carry their own licenses.
  for (const folder of ['cmaps', 'standard_fonts', 'wasm']) {
    for (const file of (await readdir(path.join(output, 'assets', folder))).filter(name => /^(LICENSE|COPYING)/i.test(name)).sort()) {
      notices.push(folder + '/' + file + '\n' + (await read(`assets/${folder}/${file}`)).toString());
    }
  }
  const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const shim = `(() => {
    const assets = ${JSON.stringify(embeddedAssets)};
    const base = new URL('./assets/', location.href).href;
    const fetchFromNetwork = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href).href;
      if (!url.startsWith(base)) return fetchFromNetwork(input, init);
      const data = assets[url.slice(base.length)];
      if (data === undefined) return Promise.resolve(new Response(null, { status: 404 }));
      return Promise.resolve(new Response(Uint8Array.from(atob(data), character => character.charCodeAt(0))));
    };
  })();`;
  let html = (await read('index.html')).toString();
  const replaceOnce = (from, to) => {
    if (html.split(from).length !== 2) throw new Error('index.html: expected one ' + from);
    html = html.replace(from, () => to);
  };
  replaceOnce('<script defer src="./assets/pdf-lib.min.js"></script>', '<script>' + inline((await read('assets/pdf-lib.min.js')).toString()) + '</script>');
  replaceOnce('<script defer src="./assets/fontkit.umd.min.js"></script>', '<script>' + inline((await read('assets/fontkit.umd.min.js')).toString()) + '</script>\n<script>' + inline(shim) + '</script>\n<script type="importmap">' + inline(JSON.stringify({ imports })) + '</script>');
  // Run the module after the document is parsed, like the original external module script.
  replaceOnce('<script type="module" src="./editor.mjs"></script>', '');
  replaceOnce('</body>', '<style>.notices{flex:none;padding:.25rem 1.5rem .75rem;font-size:.8rem}.notices pre{max-height:40vh;overflow:auto;white-space:pre-wrap}</style>\n<details class="notices"><summary>Third-party notices</summary><pre>' + escape(notices.join('\n\n')) + '</pre></details>\n<script type="module">' + inline(editor) + '</script>\n</body>');
  await writeFile(path.join(output, 'pdf-editor.html'), html);
}
