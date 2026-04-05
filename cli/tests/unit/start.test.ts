import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { generateApiKey, hashApiKey } from '@cli-anthropic/shared/auth/api-key'
import { createProxyServer } from '../../src/commands/start.js'
import type { TerminalClaudeAdapter } from '@cli-anthropic/shared'

function makeAdapter(responseText = 'hello'): TerminalClaudeAdapter {
  return {
    type: 'terminal-claude',
    init: vi.fn().mockResolvedValue(undefined),
    send: vi.fn().mockImplementation(async function* () { yield responseText }),
    stop: vi.fn().mockResolvedValue(undefined),
    isReady: vi.fn().mockReturnValue(true),
  } as unknown as TerminalClaudeAdapter
}

describe('createProxyServer', () => {
  let apiKey: string
  let apiKeyHash: string

  beforeEach(() => {
    apiKey = generateApiKey()
    apiKeyHash = hashApiKey(apiKey)
  })

  it('returns 401 for missing Authorization header', async () => {
    const app = createProxyServer(makeAdapter(), apiKeyHash)
    const res = await app.request('/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
    })
    expect(res.status).toBe(401)
  })

  it('returns 401 for wrong API key', async () => {
    const app = createProxyServer(makeAdapter(), apiKeyHash)
    const res = await app.request('/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'authorization': 'Bearer atk_wrongkey',
      },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
    })
    expect(res.status).toBe(401)
  })

  it('returns non-streaming JSON response with correct shape', async () => {
    const adapter = makeAdapter('The answer is 42')
    const app = createProxyServer(adapter, apiKeyHash)

    const res = await app.request('/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'claude-opus-4-6',
        messages: [{ role: 'user', content: 'What is 6*7?' }],
      }),
    })

    expect(res.status).toBe(200)
    const body = await res.json() as any
    expect(body.type).toBe('message')
    expect(body.role).toBe('assistant')
    expect(body.content[0].type).toBe('text')
    expect(body.content[0].text).toBe('The answer is 42')
    expect(body.stop_reason).toBe('end_turn')
    expect(body.usage.output_tokens).toBeGreaterThan(0)
  })

  it('accepts x-api-key header as alternative to Authorization', async () => {
    const adapter = makeAdapter('ok')
    const app = createProxyServer(adapter, apiKeyHash)

    const res = await app.request('/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
      },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
    })

    expect(res.status).toBe(200)
  })

  it('returns SSE stream for stream: true', async () => {
    const adapter = makeAdapter('streamed chunk')
    const app = createProxyServer(adapter, apiKeyHash)

    const res = await app.request('/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        messages: [{ role: 'user', content: 'hello' }],
        stream: true,
      }),
    })

    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/event-stream')

    const text = await res.text()
    expect(text).toContain('event: message_start')
    expect(text).toContain('event: content_block_delta')
    expect(text).toContain('streamed chunk')
    expect(text).toContain('event: message_stop')
  })

  it('forwards system prompt prepended to user message', async () => {
    const adapter = makeAdapter('ok')
    const app = createProxyServer(adapter, apiKeyHash)

    await app.request('/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        system: 'You are a pirate.',
        messages: [{ role: 'user', content: 'Say hello' }],
      }),
    })

    const [prompt] = (adapter.send as ReturnType<typeof vi.fn>).mock.calls[0]
    expect(prompt).toContain('You are a pirate.')
    expect(prompt).toContain('Say hello')
  })

  it('extracts text from array content blocks', async () => {
    const adapter = makeAdapter('ok')
    const app = createProxyServer(adapter, apiKeyHash)

    await app.request('/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        messages: [{
          role: 'user',
          content: [{ type: 'text', text: 'block content' }],
        }],
      }),
    })

    const [prompt] = (adapter.send as ReturnType<typeof vi.fn>).mock.calls[0]
    expect(prompt).toBe('block content')
  })
})
