import { test as base } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import istanbul from 'istanbul-lib-coverage';
import { appName, appSource, instrumentApp } from './coverage-source.mjs';

export { expect, type Page } from '@playwright/test';

let instrumented: {
  original: string;
  sourceDigest: string;
  source: string;
  coverage: ReturnType<typeof instrumentApp>['coverage'];
} | undefined;

export const test = base.extend<{ collectAppCoverage: void }>({
  collectAppCoverage: [async ({ context, baseURL, browserName }, use, testInfo) => {
    if (process.env.PDF_CODE_COVERAGE !== '1' || browserName !== 'chromium') {
      await use();
      return;
    }

    if (!instrumented) {
      const original = readFileSync(new URL(`../.pages/${appName}/${appSource}`, import.meta.url), 'utf8');
      instrumented = {
        original,
        sourceDigest: createHash('sha256').update(original).digest('hex'),
        ...instrumentApp(original),
      };
    }
    const { original, sourceDigest, source, coverage: seed } = instrumented;
    const coverage = istanbul.createCoverageMap({});
    const merge = (snapshot: Record<string, typeof seed> | undefined) => {
      const counters = snapshot?.[appSource];
      if (!counters) return;
      coverage.merge({ [appSource]: counters });
    };
    // pagehide is synchronous. Keep the counters in the test context's
    // session storage so a reload cannot discard them before Playwright reads them.
    const historyKey = '__pdfTestCoverageHistory';
    await context.addInitScript(({ appSource, historyKey }) => {
      window.addEventListener('pagehide', () => {
        const data = (window as unknown as {
          __coverage__?: Record<string, { s: unknown; f: unknown; b: unknown }>;
        }).__coverage__?.[appSource];
        if (!data) return;
        const history = JSON.parse(sessionStorage[historyKey] || '[]');
        history.push({ s: data.s, f: data.f, b: data.b });
        sessionStorage[historyKey] = JSON.stringify(history);
      });
    }, { appSource, historyKey });
    const assets = new URL(baseURL!);
    await context.route(url => url.origin === assets.origin && (appSource === 'index.html'
      ? [assets.pathname, assets.pathname + appSource].includes(url.pathname)
      : url.pathname === new URL(appSource, assets).pathname), async route => {
      const response = await route.fetch();
      if (!response.ok()) {
        await route.fulfill({ response });
        return;
      }
      if (await response.text() !== original) throw new Error(`Served ${appSource} differs from the built source`);
      await route.fulfill({ response, body: source });
    });

    await use();
    if (testInfo.status !== 'passed') return;
    for (const page of context.pages()) {
      if (page.isClosed()) continue;
      const snapshots = await page.evaluate(({ appSource, historyKey }) => {
        const current = (window as unknown as {
          __coverage__?: Record<string, Pick<typeof seed, 's' | 'f' | 'b'>>;
        }).__coverage__?.[appSource];
        if (!current) return [];
        const history = JSON.parse(sessionStorage[historyKey] || '[]') as typeof current[];
        return [...history, current];
      }, { appSource, historyKey });
      for (const counters of snapshots) merge({ [appSource]: { ...seed, ...counters } });
    }
    if (coverage.files().length) {
      const output = testInfo.outputPath('app-code-coverage.json');
      await mkdir(dirname(output), { recursive: true });
      await writeFile(output, JSON.stringify({
        sourceDigest,
        title: testInfo.title,
        project: testInfo.project.name,
        retry: testInfo.retry,
        coverage: coverage.toJSON(),
      }));
    }
  }, { auto: true }],
});
