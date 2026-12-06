// Moves docs/function-map.md coordinates from the committed app source (HEAD) to the working copy.
// Usage: node tests/update-function-map.mjs. New definitions are printed and need a table row by hand.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { appSource, instrumentApp } from './coverage-source.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const definitions = source => {
  const lines = source.split('\n');
  return Object.values(instrumentApp(source).coverage.fnMap).map(({ name, decl: { start } }) => ({
    // Anonymous Istanbul names shift when a function is added, so match on the source line instead.
    id: (name.startsWith('(anonymous') ? '(anonymous)' : name) + '|' + lines[start.line - 1].trim(),
    key: `${start.line}:${start.column + 1}`,
  }));
};
const before = definitions(execFileSync('git', ['show', 'HEAD:' + appSource], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }));
const after = definitions(readFileSync(new URL(appSource, `file://${root}`), 'utf8'));

// Longest common subsequence keeps the order of unchanged definitions.
const table = Array.from({ length: before.length + 1 }, () => new Int32Array(after.length + 1));
for (let i = before.length - 1; i >= 0; i--) for (let j = after.length - 1; j >= 0; j--) {
  table[i][j] = before[i].id === after[j].id ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
}
const moved = new Map();
const added = [];
const removed = [];
let i = 0;
let j = 0;
while (i < before.length && j < after.length) {
  if (before[i].id === after[j].id) moved.set(before[i++].key, after[j++].key);
  else if (table[i + 1][j] >= table[i][j + 1]) removed.push(before[i++]);
  else added.push(after[j++]);
}
removed.push(...before.slice(i));
added.push(...after.slice(j));

const map = new URL('docs/function-map.md', `file://${root}`);
writeFileSync(map, readFileSync(map, 'utf8').replace(/^\| (\d+:\d+) \|/gm,
  (row, key) => moved.has(key) ? `| ${moved.get(key)} |` : `| REMOVED ${key} |`));
console.log(`${after.length} definitions. Add rows for ${added.length}, replace ${removed.length} REMOVED rows.`);
for (const { key, id } of added) console.log('add', key, id);
for (const { key, id } of removed) console.log('removed', key, id);
