import { defineConfig } from 'tsup'

export default defineConfig({
  entry: { index: 'src/index.ts' },
  outExtension: () => ({ js: '.mjs' }),
  format: ['esm'],
  outDir: 'dist',
  bundle: true,
  // Bundle workspace package, keep external npm deps
  noExternal: ['@cli-anthropic/shared'],
  external: [
    'commander',
    'hono',
    '@hono/node-server',
    'chalk',
    'ora',
    'zod',
    // Heavy deps pulled in by @cli-anthropic/shared — not needed at runtime
    '@anthropic-ai/sdk',
    '@anthropic-ai/claude-code',
    'openai',
    'drizzle-orm',
    'better-sqlite3',
    'jose',
    'bcrypt',
    // Node built-ins
    'node:fs',
    'node:path',
    'node:os',
    'node:crypto',
    'node:child_process',
    'node:readline',
    'node:module',
    'node:events',
    'node:net',
    'node:stream',
  ],
  banner: { js: '#!/usr/bin/env node' },
  clean: true,
  dts: false,
  sourcemap: false,
  minify: false,
  // tsup handles ESM shims
  shims: true,
})
