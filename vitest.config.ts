import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@seo-auditor/shared': resolve(__dirname, 'packages/shared/src/index.ts'),
      '@seo-auditor/database': resolve(__dirname, 'packages/database/src/index.ts'),
      '@seo-auditor/crawler': resolve(__dirname, 'packages/crawler/src/index.ts'),
      '@seo-auditor/renderer': resolve(__dirname, 'packages/renderer/src/index.ts'),
      '@seo-auditor/seo-engine': resolve(__dirname, 'packages/seo-engine/src/index.ts'),
      '@seo-auditor/speed-engine': resolve(__dirname, 'packages/speed-engine/src/index.ts'),
      '@seo-auditor/aeo-engine': resolve(__dirname, 'packages/aeo-engine/src/index.ts'),
      '@seo-auditor/backlink-engine': resolve(__dirname, 'packages/backlink-engine/src/index.ts'),
      '@seo-auditor/integrations': resolve(__dirname, 'packages/integrations/src/index.ts'),
      '@seo-auditor/scoring-engine': resolve(__dirname, 'packages/scoring-engine/src/index.ts'),
      '@seo-auditor/report-engine': resolve(__dirname, 'packages/report-engine/src/index.ts'),
      '@seo-auditor/worker': resolve(__dirname, 'apps/worker/src/index.ts'),
      '@seo-auditor/api': resolve(__dirname, 'apps/api/src/index.ts'),
    },
  },
  test: {
    globals: false,
    environment: 'node',
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
