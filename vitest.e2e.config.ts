import { defineConfig } from 'vitest/config'

/**
 * E2E test config — spawns real processes, uses real TerminalClaudeAdapter.
 * Requires `claude` CLI authenticated on the machine.
 * Run with: pnpm test:e2e
 */
export default defineConfig({
  test: {
    name: 'e2e',
    globals: true,
    environment: 'node',
    include: ['tests/e2e/**/*.test.ts'],
    testTimeout: 120_000,
    hookTimeout: 120_000,
    reporters: ['verbose'],
    // Sequential — agents share a hub port, no parallel runs
    pool: 'forks',
    poolOptions: { forks: { singleFork: true } },
    bail: 1,
  },
})
