import { expect, test } from './test-fixtures';
import { readFile } from 'node:fs/promises';
import { appName, appSource } from './coverage-source.mjs';
import { releaseFiles, releaseManifest, releaseTitle, sha256 } from './release-settings.mjs';

test(releaseTitle, async ({ request, baseURL, browserName }, testInfo) => {
  test.setTimeout(110_000);
  const url = new URL(baseURL!);
  expect(url.pathname).toBe(`/${appName}/`);
  const manifest = releaseManifest();
  const entry = await request.get(url.href);
  expect(await entry.text()).toContain('<link rel="help" href="./llms.txt" type="text/plain">');
  await entry.dispose();
  if (process.env.PDF_RELEASE_MANIFEST) {
    const testedManifest = JSON.parse(await readFile(process.env.PDF_RELEASE_MANIFEST, 'utf8'));
    expect(manifest).toEqual(testedManifest);
  }

  const receivedDigest = async (file: string) => {
    const target = file === 'index.html' ? url.href : new URL(file, url).href;
    const response = await request.get(target, { timeout: 7000, maxRetries: 2 });
    try {
      return response.ok() ? sha256(await response.body()) : `HTTP ${response.status()}`;
    } finally {
      await response.dispose();
    }
  };
  await expect.poll(() => receivedDigest(appSource), {
    timeout: 60_000, intervals: [500, 1500, 4000, 7000],
  }).toBe(manifest[appSource]);

  const files = browserName === 'chromium'
    ? Object.keys(manifest).filter(file => file !== '.nojekyll')
    : releaseFiles;
  for (let i = 0; i < files.length; i += 8) {
    await Promise.all(files.slice(i, i + 8).map(async file => {
      const actual = await receivedDigest(file);
      expect(actual, file).toBe(manifest[file]);
    }));
  }
  await testInfo.attach('release-digests', {
    body: Buffer.from(JSON.stringify({ manifest, files })),
    contentType: 'application/json',
  });
});
