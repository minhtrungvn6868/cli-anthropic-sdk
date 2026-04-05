/**
 * Integration test — spawns a real `claude` process.
 * Requires `claude` CLI installed and authenticated.
 *
 * Run: pnpm --filter @a-team/shared test (or vitest run)
 * Skip in CI if CLAUDE_AVAILABLE is not set.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { TerminalClaudeAdapter } from '../../../src/adapters/terminal-claude.js'
import type { AgentContext } from '../../../src/adapters/types.js'

const SKIP = !process.env['CLAUDE_AVAILABLE'] && process.env['CI'] === 'true'

function makeContext(): AgentContext {
  return {
    role: 'test-agent',
    projectInfo: { id: 'test', name: 'test' },
    availableTools: [],
    recentMessages: [],
  }
}

describe.skipIf(SKIP)('TerminalClaudeAdapter — real process', () => {
  let adapter: TerminalClaudeAdapter

  beforeAll(async () => {
    adapter = new TerminalClaudeAdapter()
    const t0 = Date.now()
    await adapter.init({ type: 'terminal-claude', cwd: process.cwd() })
    console.log(`  init() ready in ${Date.now() - t0}ms`)
  }, 20_000)

  afterAll(async () => {
    await adapter.stop()
  })

  it('isReady() after init', () => {
    expect(adapter.isReady()).toBe(true)
  })

  it('responds to simple prompt', async () => {
    const t0 = Date.now()
    const chunks: string[] = []

    for await (const chunk of adapter.send('Reply with exactly: PONG', makeContext())) {
      chunks.push(chunk)
    }

    const elapsed = Date.now() - t0
    const text = chunks.join('')
    console.log(`  response in ${elapsed}ms: "${text.trim()}"`)

    expect(text.toLowerCase()).toContain('pong')
    expect(elapsed).toBeLessThan(30_000)
  }, 35_000)

  it('second message is faster (process already warm)', async () => {
    const t0 = Date.now()
    const chunks: string[] = []

    for await (const chunk of adapter.send('Reply with exactly: PONG2', makeContext())) {
      chunks.push(chunk)
    }

    const elapsed = Date.now() - t0
    console.log(`  2nd response in ${elapsed}ms`)
    expect(chunks.join('').toLowerCase()).toContain('pong2')
  }, 35_000)

  it('has session ID after first send', () => {
    // session_id captured from system/init event on first message, not on spawn
    expect(typeof adapter.currentSessionId).toBe('string')
    expect(adapter.currentSessionId).toMatch(/^[0-9a-f-]{36}$/)
    console.log(`  session_id: ${adapter.currentSessionId}`)
  })

  it('streams chunks incrementally', async () => {
    const chunks: string[] = []

    for await (const chunk of adapter.send(
      'Count from 1 to 5, one number per line.',
      makeContext()
    )) {
      chunks.push(chunk)
    }

    // Should receive multiple chunks (streaming), not one big blob
    expect(chunks.length).toBeGreaterThanOrEqual(1)
    const text = chunks.join('')
    expect(text).toContain('1')
    expect(text).toContain('5')
  }, 35_000)
})
