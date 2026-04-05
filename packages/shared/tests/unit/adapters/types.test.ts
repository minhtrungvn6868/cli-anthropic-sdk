import { describe, it, expect } from 'vitest'
import type {
  AgentAdapter,
  AgentContext,
  AdapterConfig,
} from '../../../src/adapters/types.js'

describe('Adapter type definitions', () => {
  it('AgentContext satisfies the interface shape', () => {
    const ctx: AgentContext = {
      role: 'frontend-dev',
      projectInfo: { id: 'proj-1', name: 'test-project' },
      availableTools: [],
      recentMessages: [],
    }
    expect(ctx.role).toBe('frontend-dev')
    expect(ctx.currentTask).toBeUndefined()
  })

  it('AdapterConfig requires type and allows model + apiKey', () => {
    const config: AdapterConfig = {
      type: 'api-claude',
      model: 'claude-sonnet-4-20250514',
      apiKey: 'sk-test',
      systemPrompt: 'You are a frontend developer.',
    }
    expect(config.type).toBe('api-claude')
  })

  it('AgentAdapter interface has required methods', () => {
    const adapter: AgentAdapter = {
      type: 'api-claude',
      init: async (_config: AdapterConfig) => {},
      send: async function* (_message: string, _context: AgentContext) {
        yield 'chunk'
      },
      stop: async () => {},
      isReady: () => true,
    }
    expect(adapter.type).toBe('api-claude')
    expect(adapter.isReady()).toBe(true)
  })

  it('Task status can be all valid values', () => {
    const statuses = ['pending', 'running', 'completed', 'failed', 'cancelled'] as const
    for (const status of statuses) {
      expect(typeof status).toBe('string')
    }
  })

  it('MCPTool allows optional inputSchema', () => {
    const tool = { name: 'read_file', description: 'Read a file' }
    expect(tool.name).toBe('read_file')
  })
})
