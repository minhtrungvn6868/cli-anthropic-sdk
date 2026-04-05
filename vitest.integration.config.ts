import { defineConfig } from 'vitest/config'

/**
 * Integration test config — runs HTTP API tests against a live hub.
 * Start the hub before running: pnpm --filter @cli-anthropic/hub dev
 * Run with: pnpm vitest run --config vitest.integration.config.ts
 */
export default defineConfig({
  test: {
    name: 'integration',
    globals: true,
    environment: 'node',
    include: ['tests/integration/hub-*.test.ts'],
    testTimeout: 15_000,
    hookTimeout: 15_000,
    reporters: ['verbose'],
    pool: 'forks',
    poolOptions: { forks: { singleFork: true } },
  },
})
