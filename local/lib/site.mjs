import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('../app/', import.meta.url));
const types = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
    '.wasm': 'application/wasm', '.ttf': 'font/ttf', '.otf': 'font/otf', '.json': 'application/json',
};

export const readConfig = async schema => JSON.parse(await readFile(path.join(app, schema ? 'config-schema.json' : 'config.json'), 'utf8'));

async function serve(request, response) {
    if (!['GET', 'HEAD'].includes(request.method)) {
        response.writeHead(405, { Allow: 'GET, HEAD' }).end();
        return;
    }
    const pathname = new URL(request.url, 'http://127.0.0.1').pathname;
    const name = pathname === '/' ? 'index.html' : pathname.slice(1);
    if (!['index.html', 'editor.mjs'].includes(name) && !/^assets\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+$/.test(name)) {
        response.writeHead(404).end();
        return;
    }
    const file = path.join(app, name);
    const details = await stat(file).catch(() => undefined);
    if (!details?.isFile()) {
        response.writeHead(404).end();
        return;
    }
    response.writeHead(200, {
        'Content-Type': types[path.extname(name)] ?? 'application/octet-stream',
        'Content-Length': details.size,
        'X-Content-Type-Options': 'nosniff',
    });
    if (request.method === 'HEAD') response.end();
    else await pipeline(createReadStream(file), response);
}

export async function startSite() {
    await stat(path.join(app, 'index.html')).catch(() => {
        throw new Error('Editor assets are missing. Install the packaged release or run npm pack ./local from the repository.');
    });
    const server = createServer((request, response) => {
        void serve(request, response).catch(() => {
            if (response.headersSent) response.destroy();
            else response.writeHead(400).end();
        });
    });
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
    });
    return {
        url: `http://127.0.0.1:${server.address().port}/`,
        close: () => new Promise(resolve => {
            server.close(resolve);
            server.closeAllConnections();
        }),
    };
}
