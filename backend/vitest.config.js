import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      supertest: path.resolve(__dirname, 'node_modules/supertest/index.js')
    }
  },
  test: {
    dir: '../tests',
    environment: 'node',
    globals: false,
    testTimeout: 120000,
    hookTimeout: 60000,
    fileParallelism: false,
    server: {
      deps: {
        external: [/supertest/, /pdfkit/, /pdf-parse/, /pg/]
      }
    }
  }
});
