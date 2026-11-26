import type { Download, TestInfo } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { relative } from 'node:path';
import { sampleName, sha256 } from './release-settings.mjs';

export async function attachReleaseSample(download: Download, testInfo: TestInfo) {
  if (process.env.PDF_SAVE_SAMPLES !== '1') return;
  const path = testInfo.outputPath(sampleName);
  await download.saveAs(path);
  const bytes = await readFile(path);
  await testInfo.attach('public-sample-evidence', {
    body: Buffer.from(JSON.stringify({
      file: relative(testInfo.project.outputDir, path), sha256: sha256(bytes), bytes: bytes.length,
    })),
    contentType: 'application/json',
  });
}
