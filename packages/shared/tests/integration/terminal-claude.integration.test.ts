/**
 * Integration test — spawns the REAL `claude` CLI and measures response time.
 *
 * Run: pnpm test -- tests/integration/terminal-claude.integration.test.ts --reporter=verbose
 *
 * Requires: `claude` CLI installed and authenticated.
 * Skip individually with: SKIP_CLAUDE_INTEGRATION=1 pnpm test ...
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { TerminalClaudeAdapter } from '../../src/adapters/terminal-claude.js'
import type { AgentContext } from '../../src/adapters/types.js'

const SKIP = process.env.SKIP_CLAUDE_INTEGRATION === '1'

function makeContext(): AgentContext {
  return {
    role: 'integration-test',
    projectInfo: { id: 'test', name: 'integration' },
    availableTools: [],
    recentMessages: [],
  }
}

async function collectWithTiming(
  adapter: TerminalClaudeAdapter,
  prompt: string,
): Promise<{ text: string; firstChunkMs: number; totalMs: number }> {
  const startAt = performance.now()
  let firstChunkMs = -1
  const chunks: string[] = []

  for await (const chunk of adapter.send(prompt, makeContext())) {
    if (firstChunkMs === -1) firstChunkMs = performance.now() - startAt
    chunks.push(chunk)
  }

  return {
    text: chunks.join(''),
    firstChunkMs: Math.round(firstChunkMs),
    totalMs: Math.round(performance.now() - startAt),
  }
}

describe.skipIf(SKIP)('TerminalClaudeAdapter — real claude CLI', () => {
  let adapter: TerminalClaudeAdapter

  beforeAll(async () => {
    adapter = new TerminalClaudeAdapter()
    await adapter.init({
      type: 'terminal-claude',
      timeout: 60_000,
      extraArgs: ['--dangerously-skip-permissions'],
    })
  })

  afterAll(async () => {
    await adapter.stop()
  })

  it('responds to a simple arithmetic question', async () => {
    const { text, firstChunkMs, totalMs } = await collectWithTiming(
      adapter,
      'What is 7 * 8? Reply with just the number.',
    )

    console.log(`\n[arithmetic] first-chunk=${firstChunkMs}ms  total=${totalMs}ms`)
    console.log(`[arithmetic] response: "${text.trim()}"`)

    expect(text).toMatch(/56/)
    expect(totalMs).toBeLessThan(30_000)
  }, 60_000)

  it('responds to a short coding question', async () => {
    const { text, firstChunkMs, totalMs } = await collectWithTiming(
      adapter,
      'Write a one-line TypeScript arrow function that adds two numbers. No explanation.',
    )

    console.log(`\n[coding] first-chunk=${firstChunkMs}ms  total=${totalMs}ms`)
    console.log(`[coding] response: "${text.trim()}"`)

    expect(text.length).toBeGreaterThan(5)
    expect(totalMs).toBeLessThan(30_000)
  }, 60_000)

  it('handles a second sequential turn on the same process', async () => {
    const turn1 = await collectWithTiming(adapter, 'My favourite fruit is mango. Just say "ok".')
    console.log(`\n[turn1] first-chunk=${turn1.firstChunkMs}ms  total=${turn1.totalMs}ms`)
    console.log(`[turn1] response: "${turn1.text.trim()}"`)

    const turn2 = await collectWithTiming(adapter, 'What fruit did I just mention? One word.')
    console.log(`[turn2] first-chunk=${turn2.firstChunkMs}ms  total=${turn2.totalMs}ms`)
    console.log(`[turn2] response: "${turn2.text.trim()}"`)

    // Second turn should remember context (same session)
    expect(turn2.text.toLowerCase()).toMatch(/mango/)
  }, 90_000)
})
