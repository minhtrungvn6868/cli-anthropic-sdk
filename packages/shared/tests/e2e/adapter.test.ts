/**
 * E2E: TerminalClaudeAdapter with real claude CLI
 *
 * Tests the adapter directly using @a-team/shared (workspace package).
 * Requires `claude` CLI authenticated.
 */
import { describe, it, expect } from 'vitest'
import { TerminalClaudeAdapter } from '../../src/adapters/terminal-claude.js'
import type { AgentContext } from '../../src/adapters/types.js'

function makeContext(role: string): AgentContext {
  return {
    role,
    projectInfo: { projectId: 'e2e-test', name: 'e2e' } as any,
    availableTools: [],
    recentMessages: [],
  }
}

async function ask(prompt: string, role = 'Assistant'): Promise<string> {
  const adapter = new TerminalClaudeAdapter()
  await adapter.init({} as any)
  const chunks: string[] = []
  for await (const chunk of adapter.send(prompt, makeContext(role))) {
    chunks.push(chunk)
  }
  await adapter.stop()
  return chunks.join('')
}

describe('3-component/adapter: TerminalClaudeAdapter', () => {
  it('answers arithmetic: 6 × 7 = 42', async () => {
    const reply = await ask('What is 6 multiplied by 7? Reply with only the number.')
    expect(reply).toMatch(/42/)
  }, 90_000)

  it('answers geography: capital of France = Paris', async () => {
    const reply = await ask('What is the capital of France? Reply with only the city name.')
    expect(reply).toMatch(/Paris/i)
  }, 90_000)
})
