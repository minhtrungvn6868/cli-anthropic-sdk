import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('openai', () => {
  const mockCreate = vi.fn()
  const OpenAI = vi.fn().mockImplementation(() => ({
    chat: {
      completions: {
        create: mockCreate,
      },
    },
  }))
  return { default: OpenAI }
})

import OpenAI from 'openai'
import { OpenAIAdapter } from '../../../src/adapters/api-openai.js'
import type { AgentContext, AdapterConfig } from '../../../src/adapters/types.js'

type MockOpenAIInstance = {
  chat: { completions: { create: ReturnType<typeof vi.fn> } }
}

function getLatestMockInstance(): MockOpenAIInstance {
  const calls = (OpenAI as ReturnType<typeof vi.fn>).mock.results
  return calls[calls.length - 1].value as MockOpenAIInstance
}

function makeContext(overrides: Partial<AgentContext> = {}): AgentContext {
  return {
    role: 'test-agent',
    projectInfo: { id: 'p1', name: 'test' },
    availableTools: [],
    recentMessages: [],
    ...overrides,
  }
}

function makeConfig(overrides: Partial<AdapterConfig> = {}): AdapterConfig {
  return {
    type: 'api-openai',
    model: 'gpt-4o',
    apiKey: 'sk-test-key',
    systemPrompt: 'You are a test agent.',
    maxRetries: 3,
    ...overrides,
  }
}

async function* makeOpenAIStream(
  chunks: string[],
): AsyncIterable<{ choices: { delta: { content?: string } }[] }> {
  for (const chunk of chunks) {
    yield { choices: [{ delta: { content: chunk } }] }
  }
}

describe('OpenAIAdapter', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('type is api-openai', () => {
    const adapter = new OpenAIAdapter()
    expect(adapter.type).toBe('api-openai')
  })

  it('init() sets adapter to ready', async () => {
    const adapter = new OpenAIAdapter()
    expect(adapter.isReady()).toBe(false)
    await adapter.init(makeConfig())
    expect(adapter.isReady()).toBe(true)
  })

  it('init() throws if apiKey is missing', async () => {
    const adapter = new OpenAIAdapter()
    await expect(adapter.init(makeConfig({ apiKey: undefined }))).rejects.toThrow(/apiKey/)
  })

  it('send() throws if not initialized', async () => {
    const adapter = new OpenAIAdapter()
    const gen = adapter.send('hello', makeContext())
    await expect(gen.next()).rejects.toThrow(/not initialized/)
  })

  it('send() streams text chunks from OpenAI API', async () => {
    const adapter = new OpenAIAdapter()
    await adapter.init(makeConfig())

    const mockInstance = getLatestMockInstance()
    mockInstance.chat.completions.create.mockResolvedValue(
      makeOpenAIStream(['Hello', ' world']),
    )

    const chunks: string[] = []
    for await (const c of adapter.send('hi', makeContext())) {
      chunks.push(c)
    }
    expect(chunks).toEqual(['Hello', ' world'])
  })

  it('send() passes system prompt and messages correctly', async () => {
    const adapter = new OpenAIAdapter()
    await adapter.init(makeConfig())

    const mockInstance = getLatestMockInstance()
    mockInstance.chat.completions.create.mockResolvedValue(makeOpenAIStream(['ok']))

    const context = makeContext({
      recentMessages: [
        { id: '1', from: 'other', to: 'test-agent', content: 'prev msg', timestamp: 0 },
      ],
    })

    for await (const _ of adapter.send('new msg', context)) { /* consume */ }

    const callArgs = mockInstance.chat.completions.create.mock.calls[0][0]
    expect(callArgs.model).toBe('gpt-4o')
    expect(callArgs.stream).toBe(true)
    expect(callArgs.messages[0]).toEqual({ role: 'system', content: 'You are a test agent.' })
    expect(callArgs.messages[1]).toEqual({ role: 'user', content: 'prev msg' })
    expect(callArgs.messages[2]).toEqual({ role: 'user', content: 'new msg' })
  })

  it('send() retries on 429 rate limit with exponential backoff', async () => {
    vi.useFakeTimers()
    const adapter = new OpenAIAdapter()
    await adapter.init(makeConfig({ maxRetries: 2 }))

    const mockInstance = getLatestMockInstance()
    const rateLimitError = Object.assign(new Error('Rate limit exceeded'), { status: 429 })
    mockInstance.chat.completions.create
      .mockRejectedValueOnce(rateLimitError)
      .mockResolvedValue(makeOpenAIStream(['ok']))

    const genPromise = (async () => {
      const chunks: string[] = []
      for await (const c of adapter.send('hi', makeContext())) chunks.push(c)
      return chunks
    })()

    await vi.runAllTimersAsync()
    const chunks = await genPromise
    expect(chunks).toEqual(['ok'])
    expect(mockInstance.chat.completions.create).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })

  it('send() throws after exhausting retries on rate limit', async () => {
    vi.useFakeTimers()
    const adapter = new OpenAIAdapter()
    await adapter.init(makeConfig({ maxRetries: 1 }))

    const mockInstance = getLatestMockInstance()
    const rateLimitError = Object.assign(new Error('Rate limit exceeded'), { status: 429 })
    mockInstance.chat.completions.create.mockRejectedValue(rateLimitError)

    const genPromise = (async () => {
      for await (const _ of adapter.send('hi', makeContext())) { /* consume */ }
    })()

    await vi.runAllTimersAsync()
    await expect(genPromise).rejects.toThrow(/OpenAIAdapter API error/)
    vi.useRealTimers()
  })

  it('send() throws immediately on non-429 error without retrying', async () => {
    const adapter = new OpenAIAdapter()
    await adapter.init(makeConfig())

    const mockInstance = getLatestMockInstance()
    mockInstance.chat.completions.create.mockRejectedValue(new Error('Internal server error'))

    await expect(
      (async () => {
        for await (const _ of adapter.send('hi', makeContext())) { /* consume */ }
      })(),
    ).rejects.toThrow(/OpenAIAdapter API error/)
    expect(mockInstance.chat.completions.create).toHaveBeenCalledTimes(1)
  })

  it('stop() sets adapter to not ready', async () => {
    const adapter = new OpenAIAdapter()
    await adapter.init(makeConfig())
    await adapter.stop()
    expect(adapter.isReady()).toBe(false)
  })

  it('send() uses default model and maxRetries when not specified', async () => {
    const adapter = new OpenAIAdapter()
    await adapter.init({ type: 'api-openai', apiKey: 'sk-test' })

    const mockInstance = getLatestMockInstance()
    mockInstance.chat.completions.create.mockResolvedValue(makeOpenAIStream(['ok']))

    for await (const _ of adapter.send('hi', makeContext())) { /* consume */ }

    const callArgs = mockInstance.chat.completions.create.mock.calls[0][0]
    expect(callArgs.model).toBe('gpt-4o')
  })

  it('send() assigns assistant role when message is from self', async () => {
    const adapter = new OpenAIAdapter()
    await adapter.init(makeConfig())

    const mockInstance = getLatestMockInstance()
    mockInstance.chat.completions.create.mockResolvedValue(makeOpenAIStream(['ok']))

    const context = makeContext({
      recentMessages: [
        { id: '1', from: 'test-agent', to: 'other', content: 'my prev msg', timestamp: 0 },
      ],
    })

    for await (const _ of adapter.send('new msg', context)) { /* consume */ }

    const callArgs = mockInstance.chat.completions.create.mock.calls[0][0]
    expect(callArgs.messages[1]).toEqual({ role: 'assistant', content: 'my prev msg' })
  })

  it('send() wraps non-Error rejections in Error', async () => {
    const adapter = new OpenAIAdapter()
    await adapter.init(makeConfig())

    const mockInstance = getLatestMockInstance()
    mockInstance.chat.completions.create.mockRejectedValue('plain string error')

    await expect(
      (async () => {
        for await (const _ of adapter.send('hi', makeContext())) { /* consume */ }
      })(),
    ).rejects.toThrow(/OpenAIAdapter API error/)
  })
})
