import { readFileSync } from 'node:fs';
import instrument from 'istanbul-lib-instrument';

const root = new URL('../', import.meta.url);
export const appName = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')).name;
export const appSource = appName === 'pdf-editor' ? 'editor.mjs' : 'index.html';
const scripts = /(<script\b([^>]*)>)([\s\S]*?)(<\/script\s*>)/gi;
const vendorScripts = appName === 'pdf-editor'
  ? ['./assets/pdf-lib.min.js', './assets/fontkit.umd.min.js']
  : ['./assets/jspdf.umd.min.js', './assets/jspdf.plugin.autotable.min.js'];

function applicationScripts(html) {
  const markup = html.replace(scripts, '');
  if (/<[a-z][^>]*\son[a-z]+\s*=/i.test(markup)) {
    throw new Error('Bind HTML event handlers in the instrumented script');
  }
  const own = [];
  for (const match of html.matchAll(scripts)) {
    const [, , attributes, code] = match;
    const src = attributes.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)?.slice(1).find(Boolean);
    const type = attributes.match(/\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)?.slice(1).find(Boolean);
    if (src && vendorScripts.includes(src) && !code.trim()) continue;
    if (!src && type === 'application/json') continue;
    own.push({ match, src, type, code });
  }
  return own;
}

function assertNoCoverageExclusions(code) {
  if (/\b(?:istanbul|c8|v8)\s+ignore\b/i.test(code)) {
    throw new Error('Coverage exclusion directives are not allowed in the application source');
  }
}

export function instrumentApp(source = readFileSync(new URL(appSource, root), 'utf8')) {
  const instrumenter = instrument.createInstrumenter({ esModules: appSource.endsWith('.mjs') });
  const html = appSource === 'index.html' ? source : readFileSync(new URL('index.html', root), 'utf8');
  const own = applicationScripts(html);
  if (appSource === 'index.html') {
    if (own.length !== 1 || own[0].src || own[0].type) throw new Error('Expected exactly one classic Creator script');
    const { match, code } = own[0];
    const before = source.slice(0, match.index);
    const blankLines = '\n'.repeat(before.split('\n').length - 1);
    assertNoCoverageExclusions(code);
    const instrumented = instrumenter.instrumentSync(blankLines + code, appSource);
    source = before + match[1] + instrumented + match[4] + source.slice(match.index + match[0].length);
  } else {
    if (own.length !== 1 || own[0].src !== './editor.mjs' || own[0].type !== 'module' || own[0].code.trim()) {
      throw new Error('Expected exactly one Editor application module');
    }
    assertNoCoverageExclusions(source);
    source = instrumenter.instrumentSync(source, appSource);
  }
  return { source, coverage: instrumenter.lastFileCoverage() };
}
