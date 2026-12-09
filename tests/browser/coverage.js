// Helper that saves client code coverage from Playwright pages.
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { test } from '@playwright/test';

export async function snapshotCoverage(page) {
  const coverage = await page.evaluate(() => globalThis.__coverage__);
  if (coverage) {
    const info = test.info();
    await mkdir(info.outputDir, { recursive: true });
    await writeFile(
      info.outputPath(`source-coverage-${randomUUID()}.json`),
      JSON.stringify(coverage)
    );
  }
}
