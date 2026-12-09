// Jest config for the TA 7 database tests (SWC transform for TypeScript).
export default {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/packages/server/tests/ta7/**/*.test.js'],

  extensionsToTreatAsEsm: ['.ts'],

  transform: {
    '^.+\\.ts$': [
      '@swc/jest',
      {
        jsc: {
          parser: {
            syntax: 'typescript',
          },
          target: 'es2022',
        },
        module: {
          type: 'es6',
        },
      },
    ],
  },
};
