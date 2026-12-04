import { execFileSync } from 'node:child_process';
import { cp } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const app = new URL('app/', import.meta.url);
execFileSync(process.execPath, ['build.mjs', '--local-package'], { cwd: root, stdio: 'inherit' });
for (const name of ['config.json', 'config-schema.json']) {
    await cp(new URL(name, root), new URL(name, app));
}
