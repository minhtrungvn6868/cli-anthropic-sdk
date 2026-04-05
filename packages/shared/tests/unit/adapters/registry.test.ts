import { describe, it, expect } from 'vitest'
import {
  adapterRegistry,
  createAdapter,
  registerAdapter,
} from '../../../src/adapters/index.js'
import { ClaudeAdapter } from '../../../src/adapters/api-claude.js'
import type { AgentAdapter, AdapterConfig, AgentContext } from '../../../src/adapters/types.js'

describe('Adapter Registry', () => {
  it('has api-claude registered by default', () => {
    expect(adapterRegistry.has('api-claude')).toBe(true)
  })

  it('createAdapter returns a ClaudeAdapter for type api-claude', () => {
    const adapter = createAdapter('api-claude')
    expect(adapter).toBeInstanceOf(ClaudeAdapter)
    expect(adapter.type).toBe('api-claude')
  })

  it('createAdapter throws for unknown adapter type', () => {
    expect(() => createAdapter('api-nonexistent')).toThrow(
      /unknown adapter type.*api-nonexistent/i
    )
  })

  it('error message lists known adapter types', () => {
    try {
      createAdapter('bad-type')
    } catch (e) {
      expect((e as Error).message).toContain('api-claude')
    }
  })

  it('registerAdapter adds a custom adapter', () => {
    class CustomAdapter implements AgentAdapter {
      type = 'custom'
      async init(_config: AdapterConfig) {}
      async *send(_msg: string, _ctx: AgentContext) { yield 'custom' }
      async stop() {}
      isReady() { return false }
    }

    registerAdapter('custom', () => new CustomAdapter())
    const adapter = createAdapter('custom')
    expect(adapter.type).toBe('custom')

    adapterRegistry.delete('custom')
  })

  it('createAdapter returns a new instance each call', () => {
    const a1 = createAdapter('api-claude')
    const a2 = createAdapter('api-claude')
    expect(a1).not.toBe(a2)
  })

  it('registerAdapter overwrites existing type', () => {
    class MockAdapter implements AgentAdapter {
      type = 'api-claude'
      async init(_config: AdapterConfig) {}
      async *send(_msg: string, _ctx: AgentContext) { yield 'mock' }
      async stop() {}
      isReady() { return true }
    }

    const originalFactory = adapterRegistry.get('api-claude')!
    registerAdapter('api-claude', () => new MockAdapter())
    const adapter = createAdapter('api-claude')
    expect(adapter).toBeInstanceOf(MockAdapter)

    // Restore
    adapterRegistry.set('api-claude', originalFactory)
  })
})
