import type { Page } from './test-fixtures';
import { releaseManifest } from './release-settings.mjs';

export function observeDocumentRequests(page: Page, baseURL: string) {
  const app = new URL(baseURL);
  const allowed = new Set([
    app.pathname,
    ...Object.keys(releaseManifest()).map(file => new URL(file, app).pathname),
  ]);
  const requests: { url: string; method: string; body: string | null; origin: string; path: string; search: string }[] = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      requests.push({
        url: decodeURIComponent(url.href), method: request.method(), body: request.postData(),
        origin: url.origin, path: url.pathname, search: url.search,
      });
    }
  });
  return {
    paths: () => requests.map(request => request.path),
    violations: (secrets: string[]) => requests.filter(request =>
      request.origin !== app.origin || request.method !== 'GET' || request.body !== null
      || !allowed.has(request.path) || request.search !== ''
      || secrets.some(secret => request.url.includes(secret))),
  };
}
