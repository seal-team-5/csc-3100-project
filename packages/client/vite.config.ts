// Vite config: React plugin, coverage instrumentation and API proxy.
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import istanbul from 'vite-plugin-istanbul';

const coverage = process.env.BROWSER_COVERAGE === '1';

export default defineConfig({
  plugins: [
    react(),
    coverage &&
      istanbul({
        include: 'src/**/*',
        exclude: ['**/*.test.*', '**/node_modules/**'],
        extension: ['.ts', '.tsx'],
        forceBuildInstrument: true,
      }),
  ],
  build: coverage
    ? { sourcemap: true, outDir: 'dist-test-coverage' }
    : undefined,
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:3000' },
  },
});
