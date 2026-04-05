import { describe, it, expect, vi } from 'vitest'

vi.mock('node:child_process', () => ({
  spawn: vi.fn(),
}))

vi.mock('openai', () => {
  const OpenAI = vi.fn().mockImplementation(() => ({
    chat: { completions: { create: vi.fn() } },
  }))
  return { default: OpenAI }
})

import { createAdapter, adapterRegistry } from '../../../src/adapters/index.js'

describe('Adapter Registry — Plan 2B adapters', () => {
  it('all 4 new adapter types are registered', () => {
    const types = Array.from(adapterRegistry.keys())
    expect(types).toContain('terminal-gemini')
    expect(types).toContain('terminal-codex')
    expect(types).toContain('terminal-custom')
    expect(types).toContain('api-openai')
  })

  it('createAdapter("terminal-gemini") returns TerminalGeminiAdapter', () => {
    const adapter = createAdapter('terminal-gemini')
    expect(adapter.type).toBe('terminal-gemini')
  })

  it('createAdapter("terminal-codex") returns TerminalCodexAdapter', () => {
    const adapter = createAdapter('terminal-codex')
    expect(adapter.type).toBe('terminal-codex')
  })

  it('createAdapter("terminal-custom") returns TerminalCustomAdapter', () => {
    const adapter = createAdapter('terminal-custom')
    expect(adapter.type).toBe('terminal-custom')
  })

  it('createAdapter("api-openai") returns OpenAIAdapter', () => {
    const adapter = createAdapter('api-openai')
    expect(adapter.type).toBe('api-openai')
  })

  it('createAdapter still throws for unknown types', () => {
    expect(() => createAdapter('nonexistent-adapter')).toThrow(/Unknown adapter type/)
  })

  it('existing api-claude adapter still works after adding new adapters', () => {
    const adapter = createAdapter('api-claude')
    expect(adapter.type).toBe('api-claude')
  })
})
