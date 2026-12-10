// Runs Node tests against a temporary MongoDB, with optional coverage.
import { spawn } from 'node:child_process';
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { createTestDatabase } from '../packages/server/tests/helpers/database.js';

const coverage = process.argv.includes('--coverage');
const integrationOnly = process.argv.includes('--integration');
const reportDirectory = 'test-results/node';
const sourceDirectories = [
  'packages/server',
  'packages/shared',
  'packages/client/src',
  'vercel',
];

async function filesIn(directory, predicate) {
  const files = await readdir(directory, {
    recursive: true,
    withFileTypes: true,
  });
  return files
    .filter((entry) => entry.isFile() && predicate(entry.name))
    .map((entry) => `${entry.parentPath}/${entry.name}`)
    .sort();
}

const integration = await filesIn('packages/server/tests/integration', (name) =>
  name.endsWith('.test.js')
);
const unit = [
  ...(
    await filesIn('packages/server/tests', (name) => name.endsWith('.test.js'))
  ).filter(
    (file) => !file.includes('/integration/') && !file.includes('/ta7/')
  ),
  ...(await filesIn('packages/shared', (name) => name.endsWith('.test.js'))),
  ...(await filesIn('packages/client/src', (name) =>
    name.endsWith('.test.ts')
  )),
];

const coverageArgs = [
  '--experimental-test-coverage',
  ...sourceDirectories.map(
    (directory) => `--test-coverage-include=${directory}/**/*.{js,ts,tsx}`
  ),
  '--test-coverage-exclude=**/*.test.*',
  '--test-reporter=junit',
  `--test-reporter-destination=${reportDirectory}/results.xml`,
  '--test-reporter=lcov',
  `--test-reporter-destination=${reportDirectory}/lcov.info`,
];

if (coverage) await mkdir(reportDirectory, { recursive: true });
const mongo = await createTestDatabase();
try {
  const uri = mongo.getUri('recipeme_test');
  const child = spawn(
    process.execPath,
    [
      '--test',
      '--test-reporter=spec',
      '--test-reporter-destination=stdout',
      ...(coverage ? coverageArgs : []),
      ...(integrationOnly ? integration : [...unit, ...integration]),
    ],
    {
      stdio: 'inherit',
      env: { ...process.env, MONGO_URI: uri, MONGODB_URL: uri },
    }
  );
  process.exitCode = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => resolve(code ?? 1));
  });
  if (coverage) {
    const lcov = await readFile(`${reportDirectory}/lcov.info`, 'utf8');
    const measured = lcov.match(/^SF:/gm)?.length ?? 0;
    const sourceFiles = await Promise.all(
      sourceDirectories.map((directory) =>
        filesIn(
          directory,
          (name) => /\.(js|ts|tsx)$/.test(name) && !name.includes('.test.')
        )
      )
    );
    console.log(
      `Source files measured: ${measured} of ${sourceFiles.flat().length}`
    );
  }
} finally {
  await mongo.stop();
}
