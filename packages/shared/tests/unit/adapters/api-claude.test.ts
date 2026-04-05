import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { ClaudeAdapter } from '../../../src/adapters/api-claude.js'
import type { AgentContext, AdapterConfig } from '../../../src/adapters/types.js'
import { anthropicSSEStream } from '../../helpers/msw-anthropic.js'

const BASE_URL = 'https://api.anthropic.com'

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
    type: 'api-claude',
    model: 'claude-sonnet-4-20250514',
    apiKey: 'sk-ant-test-key',
    systemPrompt: 'You are a test agent.',
    timeoutMs: 5000,
    maxRetries: 3,
    ...overrides,
  }
}

const handlers = [
  http.post(`${BASE_URL}/v1/messages`, () => {
    return new HttpResponse(anthropicSSEStream(['Hello', ' World']), {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    })
  }),
]

const server = setupServer(...handlers)

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

describe('ClaudeAdapter', () => {
  it('init sets the adapter to ready', async () => {
    const adapter = new ClaudeAdapter()
    expect(adapter.isReady()).toBe(false)
    await adapter.init(makeConfig())
    expect(adapter.isReady()).toBe(true)
    expect(adapter.type).toBe('api-claude')
  })

  it('init throws if apiKey is missing', async () => {
    const adapter = new ClaudeAdapter()
    await expect(adapter.init(makeConfig({ apiKey: undefined }))).rejects.toThrow(/apiKey/i)
  })

  it('send streams text chunks from Claude API', async () => {
    const adapter = new ClaudeAdapter()
    await adapter.init(makeConfig())

    const chunks: string[] = []
    for await (const chunk of adapter.send('Hello', makeContext())) {
      chunks.push(chunk)
    }

    expect(chunks).toEqual(['Hello', ' World'])
  })

  it('send includes system prompt and recent messages in request', async () => {
    let capturedBody: Record<string, unknown> | null = null

    server.use(
      http.post(`${BASE_URL}/v1/messages`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return new HttpResponse(anthropicSSEStream(['ok']), {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        })
      })
    )

    const adapter = new ClaudeAdapter()
    await adapter.init(makeConfig({ systemPrompt: 'Be helpful.' }))

    const ctx = makeContext({
      recentMessages: [
        { id: 'm1', from: 'user', to: 'agent', content: 'prior msg', timestamp: 1 },
      ],
    })

    const chunks: string[] = []
    for await (const chunk of adapter.send('Hello', ctx)) {
      chunks.push(chunk)
    }

    expect(capturedBody).not.toBeNull()
    expect(capturedBody!.system).toBe('Be helpful.')
    expect(capturedBody!.messages).toBeInstanceOf(Array)
  })

  it('handles HTTP 429 with retry', async () => {
    let attempt = 0

    server.use(
      http.post(`${BASE_URL}/v1/messages`, () => {
        attempt++
        if (attempt < 3) {
          return new HttpResponse(JSON.stringify({ error: { message: 'rate limited' } }), {
            status: 429,
            headers: { 'Retry-After': '0' },
          })
        }
        return new HttpResponse(anthropicSSEStream(['retried ok']), {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        })
      })
    )

    const adapter = new ClaudeAdapter()
    await adapter.init(makeConfig({ maxRetries: 3 }))

    const chunks: string[] = []
    for await (const chunk of adapter.send('test', makeContext())) {
      chunks.push(chunk)
    }

    expect(attempt).toBe(3)
    expect(chunks).toEqual(['retried ok'])
  })

  it('fails after exhausting retries on 429', async () => {
    server.use(
      http.post(`${BASE_URL}/v1/messages`, () => {
        return new HttpResponse(JSON.stringify({ error: { message: 'rate limited' } }), {
          status: 429,
          headers: { 'Retry-After': '0' },
        })
      })
    )

    const adapter = new ClaudeAdapter()
    await adapter.init(makeConfig({ maxRetries: 3 }))

    const gen = adapter.send('test', makeContext())
    await expect(async () => {
      for await (const _ of gen) { /* drain */ }
    }).rejects.toThrow(/rate limit|429/i)
  })

  it('wraps API errors without exposing raw stack traces', async () => {
    server.use(
      http.post(`${BASE_URL}/v1/messages`, () => {
        return new HttpResponse(JSON.stringify({ error: { message: 'bad request' } }), {
          status: 400,
        })
      })
    )

    const adapter = new ClaudeAdapter()
    await adapter.init(makeConfig())

    const gen = adapter.send('test', makeContext())
    await expect(async () => {
      for await (const _ of gen) { /* drain */ }
    }).rejects.toThrow(/bad request|API error/i)
  })

  it('stop sets adapter to not ready', async () => {
    const adapter = new ClaudeAdapter()
    await adapter.init(makeConfig())
    expect(adapter.isReady()).toBe(true)
    await adapter.stop()
    expect(adapter.isReady()).toBe(false)
  })

  it('send throws if adapter is not initialized', async () => {
    const adapter = new ClaudeAdapter()
    const gen = adapter.send('test', makeContext())
    await expect(async () => {
      for await (const _ of gen) { /* drain */ }
    }).rejects.toThrow(/not initialized|not ready/i)
  })

  it('uses default model if not specified', async () => {
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.post(`${BASE_URL}/v1/messages`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return new HttpResponse(anthropicSSEStream(['ok']), {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        })
      })
    )

    const adapter = new ClaudeAdapter()
    await adapter.init(makeConfig({ model: undefined }))

    for await (const _ of adapter.send('hi', makeContext())) { /* drain */ }
    expect(capturedBody!.model).toBe('claude-sonnet-4-20250514')
  })

  it('wraps non-Error thrown values as Error', async () => {
    const adapter = new ClaudeAdapter()
    await adapter.init(makeConfig({ maxRetries: 0 }))

    // Force the internal client to throw a plain string (not an Error)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(adapter as any).client = {
      messages: {
        stream: () => {
          throw 'plain string error'
        },
      },
    }

    const gen = adapter.send('test', makeContext())
    await expect(async () => {
      for await (const _ of gen) { /* drain */ }
    }).rejects.toThrow(/plain string error|API error/i)
  })

  it('maps messages from non-agent sender as user role', async () => {
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.post(`${BASE_URL}/v1/messages`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return new HttpResponse(anthropicSSEStream(['ok']), {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        })
      })
    )

    const adapter = new ClaudeAdapter()
    await adapter.init(makeConfig())

    const ctx = makeContext({
      role: 'agent',
      recentMessages: [
        // from === role → assistant
        { id: 'm1', from: 'agent', to: 'user', content: 'hi from agent', timestamp: 1 },
        // from !== role → user
        { id: 'm2', from: 'other-user', to: 'agent', content: 'hi from user', timestamp: 2 },
      ],
    })

    for await (const _ of adapter.send('new msg', ctx)) { /* drain */ }

    const msgs = capturedBody!.messages as Array<{ role: string; content: string }>
    expect(msgs[0].role).toBe('assistant')
    expect(msgs[1].role).toBe('user')
  })

  it('uses default maxRetries of 3 if not specified', async () => {
    let attempt = 0
    server.use(
      http.post(`${BASE_URL}/v1/messages`, () => {
        attempt++
        return new HttpResponse(JSON.stringify({ error: { message: 'rate limited' } }), {
          status: 429,
        })
      })
    )

    const adapter = new ClaudeAdapter()
    await adapter.init(makeConfig({ maxRetries: undefined }))

    const gen = adapter.send('test', makeContext())
    await expect(async () => {
      for await (const _ of gen) { /* drain */ }
    }).rejects.toThrow()

    // default maxRetries=3 means attempt 0,1,2,3 = 4 total attempts
    expect(attempt).toBe(4)
  })
})
