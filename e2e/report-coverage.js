// Builds the client coverage report from Playwright data.
import { readFile, readdir } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import coverage from 'istanbul-lib-coverage';
import report from 'istanbul-lib-report';
import reports from 'istanbul-reports';
import sourceMaps from 'istanbul-lib-source-maps';

const output = 'test-results/browser';
const coverageMap = coverage.createCoverageMap();
const sourceRoot = resolve('packages/client/src');
const files = await readdir(output, { recursive: true, withFileTypes: true });
for (const file of files) {
  if (file.isFile() && file.name.startsWith('source-coverage-')) {
    const snapshot = JSON.parse(
      await readFile(resolve(file.parentPath, file.name))
    );
    coverageMap.merge(snapshot);
  }
}

const sourceCoverage = await sourceMaps
  .createSourceMapStore()
  .transformCoverage(coverageMap);
const measured = sourceCoverage.files().filter((file) => {
  const path = relative(sourceRoot, file);
  return path && !path.startsWith('..');
});
if (measured.length === 0) {
  throw new Error(
    'No client source coverage was collected. Run the instrumented browser build.'
  );
}
sourceCoverage.filter((file) => measured.includes(file));
const sources = await readdir(sourceRoot, {
  recursive: true,
  withFileTypes: true,
});
const total = sources.filter(
  (entry) =>
    entry.isFile() &&
    /\.(ts|tsx)$/.test(entry.name) &&
    !entry.name.includes('.test.')
).length;
console.log(`Client source files measured: ${measured.length} of ${total}`);
const context = report.createContext({
  dir: 'test-results/browser-coverage',
  coverageMap: sourceCoverage,
});
reports.create('lcovonly').execute(context);
reports.create('text-summary').execute(context);
