import { defineConfig } from 'vitest/config';

// Vitest picks up this file in preference to vite.config.js, so the dev-server
// basic-ssl plugin never loads during tests. The pure contact/stamp math is
// engine-agnostic — it constructs real THREE objects but needs no renderer or
// DOM — so the plain Node environment is all we want.
//
// `include` is scoped to co-located src unit tests (src/*.test.js). It must NOT
// swallow the Playwright specs in e2e/, which are *.spec.js and would otherwise
// match Vitest's default glob and blow up (different runner).
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.js'],
    exclude: ['node_modules/**', 'dist/**', 'e2e/**'],
  },
});
