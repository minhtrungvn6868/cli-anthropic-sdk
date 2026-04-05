import { Command } from 'commander'
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { agentKeyFile } from './key.js'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { Hono } from 'hono'
import { serve } from '@hono/node-server'
import { TerminalClaudeAdapter } from '@cli-anthropic/shared/adapters/terminal-claude'
import type { AgentAdapter } from '@cli-anthropic/shared/adapters/types'

type SessionAwareAdapter = AgentAdapter & { currentSessionId?: string | null }
import { verifyApiKey } from '@cli-anthropic/shared/auth/api-key'
import { readConfig, validateConfig } from '../config.js'
import { getFormatter } from '../formatter.js'
import type {
  ContentBlock,
  ConversationTurn,
  TextContentBlock,
  ImageContentBlock,
  ToolResultContentBlock,
} from '@cli-anthropic/shared/adapters/types'

// ---------------------------------------------------------------------------
// PID helpers
// ---------------------------------------------------------------------------

export function agentPidFile(agentId: string): string {
  return join(homedir(), '.a-team', 'agents', `${agentId}.pid`)
}

function writePid(agentId: string): void {
  const dir = join(homedir(), '.a-team', 'agents')
  mkdirSync(dir, { recursive: true })
  writeFileSync(agentPidFile(agentId), String(process.pid))
}

// ---------------------------------------------------------------------------
// SSE helpers
// ---------------------------------------------------------------------------

function sseEvent(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
}

// ---------------------------------------------------------------------------
// Anthropic API types (request body)
// ---------------------------------------------------------------------------

interface CacheControl { type: 'ephemeral'; ttl?: string }

type AnthropicContentBlock =
  | { type: 'text'; text: string; cache_control?: CacheControl }
  | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } | { type: 'url'; url: string } | { type: 'file'; file_id: string } }
  | { type: 'document'; source: { type: 'base64'; media_type: string; data: string } | { type: 'text'; text: string } | { type: 'url'; url: string } | { type: 'file'; file_id: string } }
  | { type: 'tool_result'; tool_use_id: string; content: string | AnthropicContentBlock[]; is_error?: boolean }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }

interface AnthropicMessage {
  role: 'user' | 'assistant'
  content: string | AnthropicContentBlock[]
}

interface AnthropicTool {
  name: string
  description?: string
  input_schema: Record<string, unknown>
  strict?: boolean
}

type ToolChoice =
  | { type: 'auto' }
  | { type: 'any' }
  | { type: 'tool'; name: string }
  | { type: 'none' }

interface OutputFormat {
  type: 'json_schema'
  // raw format: { json_schema: { name, schema } }
  json_schema?: {
    name: string
    schema: Record<string, unknown>
  }
  // zodOutputFormat: { schema: {...} } directly
  schema?: Record<string, unknown>
}

interface McpServer {
  type: 'stdio' | 'sse' | 'url'
  name: string
  // stdio
  command?: string
  args?: string[]
  env?: Record<string, string>
  // sse/url
  url?: string
  headers?: Record<string, string>
  tool_configuration?: { enabled?: boolean; allowed_tools?: string[] }
}

interface MessagesRequestBody {
  model?: string
  system?: string | Array<{ type: string; text: string; cache_control?: CacheControl }>
  messages: AnthropicMessage[]
  stream?: boolean
  max_tokens?: number
  tools?: AnthropicTool[]
  tool_choice?: ToolChoice
  output_config?: { format?: OutputFormat }
  mcp_servers?: McpServer[]
}

// ---------------------------------------------------------------------------
// Batch types
// ---------------------------------------------------------------------------

interface BatchRequest {
  custom_id: string
  params: MessagesRequestBody
}

interface BatchCreateBody {
  requests: BatchRequest[]
}

// In-memory batch store
interface BatchRecord {
  id: string
  processing_status: 'validating' | 'in_progress' | 'ended'
  request_counts: { processing: number; succeeded: number; errored: number; expired: number; canceled: number }
  created_at: number
  ended_at: number | null
  results: Array<{ custom_id: string; result: { type: 'succeeded'; message: unknown } | { type: 'errored'; error: { type: string; message: string } } }>
}

const batchStore = new Map<string, BatchRecord>()

// ---------------------------------------------------------------------------
// Files API — in-memory store
// ---------------------------------------------------------------------------

interface FileRecord {
  id: string
  filename: string
  size: number
  content_type: string
  data: Buffer
  created_at: number
}

const fileStore = new Map<string, FileRecord>()

function fileResponse(record: FileRecord) {
  return {
    id: record.id,
    type: 'file',
    object: 'file',
    filename: record.filename,
    size: record.size,
    content_type: record.content_type,
    created_at: record.created_at,
  }
}

function batchResponse(record: BatchRecord, requestUrl: string) {
  const base = new URL(requestUrl).origin
  return {
    id: record.id,
    type: 'message_batch',
    processing_status: record.processing_status,
    request_counts: record.request_counts,
    created_at: record.created_at,
    ended_at: record.ended_at,
    results_url: record.processing_status === 'ended'
      ? `${base}/v1/messages/batches/${record.id}/results`
      : null,
  }
}

// ---------------------------------------------------------------------------
// Convert Anthropic API messages → ConversationTurn[]
// ---------------------------------------------------------------------------

function normalizeContentBlocks(
  content: string | AnthropicContentBlock[]
): ContentBlock[] {
  if (typeof content === 'string') {
    return [{ type: 'text', text: content }]
  }

  return content.map((block): ContentBlock => {
    if (block.type === 'text') {
      return {
        type: 'text',
        text: block.text,
        ...(block.cache_control ? { cache_control: block.cache_control } : {}),
      } as TextContentBlock
    }

    if (block.type === 'image') {
      const src = block.source
      if (src.type === 'file') {
        // Resolve file_id → base64 image block
        const rec = fileStore.get(src.file_id)
        if (rec) {
          return {
            type: 'image',
            source: { type: 'base64', media_type: rec.content_type, data: rec.data.toString('base64') },
          } as ImageContentBlock
        }
        return { type: 'text', text: `[File ${src.file_id} not found]` } as TextContentBlock
      }
      if (src.type === 'base64') {
        console.log('[start] image block base64:', { media_type: src.media_type, dataLen: src.data.length, prefix: src.data.slice(0, 40) })
      } else {
        console.log('[start] image block url:', { url: src.url?.slice(0, 80) })
      }
      return block as ImageContentBlock
    }

    if (block.type === 'document') {
      const src = block.source
      if (src.type === 'file') {
        // Resolve file_id → inline text block
        const rec = fileStore.get(src.file_id)
        if (rec) {
          const text = rec.data.toString('utf8')
          return { type: 'text', text } as TextContentBlock
        }
        return { type: 'text', text: `[File ${src.file_id} not found]` } as TextContentBlock
      }
      if (src.type === 'text') {
        return { type: 'text', text: src.text } as TextContentBlock
      }
      // base64 / url — pass as text summary
      return { type: 'text', text: `[document: ${src.type}]` } as TextContentBlock
    }

    if (block.type === 'tool_result') {
      const inner = typeof block.content === 'string'
        ? [{ type: 'text' as const, text: block.content }]
        : normalizeContentBlocks(block.content as AnthropicContentBlock[])
      return {
        type: 'tool_result',
        tool_use_id: block.tool_use_id,
        content: inner,
        is_error: block.is_error,
      } as ToolResultContentBlock
    }

    if (block.type === 'tool_use') {
      return block as ContentBlock
    }

    return block as ContentBlock
  })
}

function buildTurns(messages: AnthropicMessage[]): ConversationTurn[] {
  return messages.map(m => ({
    role: m.role,
    content: normalizeContentBlocks(m.content),
  }))
}

/**
 * Build a system-level instruction for structured JSON output.
 */
function buildJsonSchemaPrompt(format: OutputFormat): string {
  const rawSchema = format.json_schema?.schema ?? format.schema ?? {}
  const name = format.json_schema?.name ?? 'output'
  const schema = JSON.stringify(rawSchema, null, 2)
  return `You MUST respond with a valid JSON object that conforms to the following JSON schema. Do not include any text before or after the JSON object.

Schema name: ${name}
Schema:
${schema}

Respond ONLY with the JSON object, no markdown code blocks, no explanation.`
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type ResponseContent = Array<{ type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }>
type RunResult = { content: ResponseContent; stop_reason: string; input_tokens: number; output_tokens: number; sessionId: string | null }


// ---------------------------------------------------------------------------
// Core: run a single messages request through the adapter
// ---------------------------------------------------------------------------

/** Parse TTL string like "1h", "30m", "3600s" → milliseconds */
function parseTtlMs(ttl: string): number {
  const match = ttl.match(/^(\d+)(h|m|s)$/)
  if (!match || !match[1] || !match[2]) return TerminalClaudeAdapter.DEFAULT_IDLE_TIMEOUT_MS
  const n = parseInt(match[1], 10)
  if (match[2] === 'h') return n * 60 * 60 * 1000
  if (match[2] === 'm') return n * 60 * 1000
  return n * 1000
}

async function runMessages(
  adapter: SessionAwareAdapter,
  body: MessagesRequestBody,
): Promise<RunResult> {
  const turns = buildTurns(body.messages)

  // Detect cache_control in system or messages — extend idle timeout accordingly
  const cacheControls: CacheControl[] = []
  if (Array.isArray(body.system)) {
    for (const s of body.system) {
      if (s.cache_control) cacheControls.push(s.cache_control)
    }
  }
  for (const msg of body.messages) {
    if (Array.isArray(msg.content)) {
      for (const b of msg.content) {
        if (b.type === 'text' && b.cache_control) cacheControls.push(b.cache_control)
      }
    }
  }
  if (cacheControls.length > 0) {
    // Use longest TTL found; default 1h if ttl field not set
    const maxMs = cacheControls.reduce((max, cc) => {
      const ms = cc.ttl ? parseTtlMs(cc.ttl) : 60 * 60 * 1000
      return Math.max(max, ms)
    }, 0)
    if (adapter.setIdleTimeout) adapter.setIdleTimeout(maxMs)
  } else if (adapter instanceof TerminalClaudeAdapter) {
    // No cache — kill process immediately after this request for a fresh session next time
    adapter.killAfterRequest()
  }

  const systemParts: string[] = []

  const rawSystem = typeof body.system === 'string'
    ? body.system
    : body.system?.filter(b => b.type === 'text').map(b => b.text).join('\n')
  if (rawSystem) systemParts.push(rawSystem)

  // Inject JSON schema instruction when output_config.format is present
  const jsonFormat = body.output_config?.format
  if (jsonFormat?.type === 'json_schema') {
    systemParts.push(buildJsonSchemaPrompt(jsonFormat))
  }

  const systemText = systemParts.join('\n\n')

  if (systemText && (turns.length === 0 || turns[0]?.role !== 'user')) {
    turns.unshift({
      role: 'user',
      content: [{ type: 'text', text: `[System: ${systemText}]` }],
    })
  } else if (systemText && turns[0]?.role === 'user') {
    const first = turns[0]
    turns[0] = {
      role: first.role,
      content: [{ type: 'text', text: `[System: ${systemText}]\n\n` }, ...first.content],
    }
  }

  const context = {
    role: 'assistant',
    projectInfo: { id: 'local', name: 'local' },
    availableTools: [],
    recentMessages: [],
    requestTools: body.tools ?? [],
    mcpServers: body.mcp_servers ?? [],
  } as any

  const textParts: string[] = []
  const toolUseBlocks: Array<{ type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }> = []

  for await (const chunk of adapter.send(turns, context)) {
    if (chunk.type === 'text') {
      textParts.push(chunk.text)
    } else if (chunk.type === 'tool_use') {
      toolUseBlocks.push({ type: 'tool_use', id: chunk.id, name: chunk.name, input: chunk.input })
    }
  }

  const responseContent: Array<{ type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }> = []
  const fullText = textParts.join('')

  if (toolUseBlocks.length > 0) {
    if (fullText) responseContent.push({ type: 'text', text: fullText })
    responseContent.push(...toolUseBlocks)
  } else {
    if (fullText) responseContent.push({ type: 'text', text: fullText })
  }

  const stopReason = toolUseBlocks.length > 0 ? 'tool_use' : 'end_turn'

  return {
    content: responseContent,
    stop_reason: stopReason,
    input_tokens: estimateTokens(turns),
    output_tokens: Math.ceil(fullText.length / 4),
    sessionId: adapter.currentSessionId ?? null,
  }
}

function estimateTokens(turns: ConversationTurn[]): number {
  return turns.reduce((acc, t) =>
    acc + t.content.reduce((a, b) => a + (b.type === 'text' ? Math.ceil(b.text.length / 4) : 0), 0), 0)
}


// ---------------------------------------------------------------------------
// Input validation
// ---------------------------------------------------------------------------

const KNOWN_MODELS = new Set([
  'claude-opus-4-6', 'claude-sonnet-4-6', 'claude-haiku-4-5', 'claude-haiku-4-5-20251001',
  'claude-opus-4-5', 'claude-sonnet-4-5', 'claude-3-5-sonnet-20241022', 'claude-3-5-haiku-20241022',
  'claude-3-opus-20240229', 'claude-3-sonnet-20240229', 'claude-3-haiku-20240307',
])

function validateRequest(body: MessagesRequestBody): { error: string; status: number } | null {
  if (!body.messages || body.messages.length === 0) {
    return { error: 'messages must not be empty', status: 400 }
  }
  if (body.max_tokens !== undefined && (body.max_tokens < 1 || !Number.isInteger(body.max_tokens))) {
    return { error: 'max_tokens must be a positive integer', status: 400 }
  }
  if (body.model && !KNOWN_MODELS.has(body.model)) {
    return { error: `model: ${body.model} not found`, status: 404 }
  }
  return null
}

// ---------------------------------------------------------------------------
// Anthropic-compatible proxy server
// ---------------------------------------------------------------------------

export function createProxyServer(adapter: AgentAdapter, apiKeyHash: string) {
  const app = new Hono()

  // Auth middleware
  app.use('/v1/*', async (c, next) => {
    const auth = c.req.header('authorization') ?? c.req.header('x-api-key') ?? ''
    const key = auth.startsWith('Bearer ') ? auth.slice(7) : auth
    if (!key || !verifyApiKey(key, apiKeyHash)) {
      return c.json({ type: 'error', error: { type: 'authentication_error', message: 'Invalid API key' } }, 401)
    }
    await next()
  })

  // POST /v1/messages — Anthropic Messages API compatible
  app.post('/v1/messages', async (c) => {
    const body = await c.req.json<MessagesRequestBody>()

    // Allow client to request a specific session to resume
    const resumeSessionId = c.req.header('x-resume-session-id')
    if (resumeSessionId && adapter instanceof TerminalClaudeAdapter) {
      if (adapter.currentSessionId !== resumeSessionId) {
        adapter.resumeSession(resumeSessionId)
      }
    }

    const validationError = validateRequest(body)
    if (validationError) {
      const errType = validationError.status === 404 ? 'not_found_error' : 'invalid_request_error'
      return c.json({
        type: 'error',
        error: { type: errType, message: validationError.error },
      }, validationError.status as 400 | 404)
    }

    const msgId = `msg_${Date.now().toString(36)}`
    const model = body.model ?? 'terminal-claude'

    if (body.stream) {
      const { readable, writable } = new TransformStream()
      const writer = writable.getWriter()
      const enc = new TextEncoder()
      const write = (chunk: string) => writer.write(enc.encode(chunk))

      ;(async () => {
        try {
          write(sseEvent('message_start', {
            type: 'message_start',
            message: {
              id: msgId, type: 'message', role: 'assistant', content: [],
              model, stop_reason: null, usage: { input_tokens: 0, output_tokens: 0 },
            },
          }))

          const result = await runMessages(adapter, body)

          let blockIndex = 0
          for (const block of result.content) {
            if (block.type === 'text') {
              write(sseEvent('content_block_start', {
                type: 'content_block_start', index: blockIndex,
                content_block: { type: 'text', text: '' },
              }))
              write(sseEvent('ping', { type: 'ping' }))
              write(sseEvent('content_block_delta', {
                type: 'content_block_delta', index: blockIndex,
                delta: { type: 'text_delta', text: block.text },
              }))
              write(sseEvent('content_block_stop', { type: 'content_block_stop', index: blockIndex }))
            } else if (block.type === 'tool_use') {
              write(sseEvent('content_block_start', {
                type: 'content_block_start', index: blockIndex,
                content_block: { type: 'tool_use', id: block.id, name: block.name, input: {} },
              }))
              write(sseEvent('content_block_delta', {
                type: 'content_block_delta', index: blockIndex,
                delta: { type: 'input_json_delta', partial_json: JSON.stringify(block.input) },
              }))
              write(sseEvent('content_block_stop', { type: 'content_block_stop', index: blockIndex }))
            }
            blockIndex++
          }

          write(sseEvent('message_delta', {
            type: 'message_delta',
            delta: { stop_reason: result.stop_reason, stop_sequence: null },
            usage: { output_tokens: result.output_tokens },
          }))
          write(sseEvent('message_stop', { type: 'message_stop' }))
          if (result.sessionId) {
            write(sseEvent('session', { type: 'session', session_id: result.sessionId }))
          }
        } catch (err) {
          write(sseEvent('error', { type: 'error', error: { type: 'api_error', message: String(err) } }))
        } finally {
          writer.close()
        }
      })()

      return new Response(readable, {
        headers: {
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache',
          'connection': 'keep-alive',
          'x-accel-buffering': 'no',
        },
      })
    }

    // Non-streaming
    try {
      const result = await runMessages(adapter, body)

      const res = c.json({
        id: msgId,
        type: 'message',
        role: 'assistant',
        model,
        content: result.content,
        stop_reason: result.stop_reason,
        stop_sequence: null,
        usage: { input_tokens: result.input_tokens, output_tokens: result.output_tokens },
      })
      if (result.sessionId) res.headers.set('x-session-id', result.sessionId)
      return res
    } catch (err) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const e = err as any
      const status = e?.status ?? 500
      const type = e?.error?.error?.type ?? 'api_error'
      const message = e?.error?.error?.message ?? String(err)
      return c.json({ type: 'error', error: { type, message } }, status)
    }
  })

  // ---------------------------------------------------------------------------
  // Batches API — /v1/messages/batches
  // ---------------------------------------------------------------------------

  app.post('/v1/messages/batches', async (c) => {
    const body = await c.req.json<BatchCreateBody>()

    if (!Array.isArray(body.requests) || body.requests.length === 0) {
      return c.json({ type: 'error', error: { type: 'invalid_request_error', message: 'requests must be a non-empty array' } }, 400)
    }

    const batchId = `msgbatch_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
    const record: BatchRecord = {
      id: batchId,
      processing_status: 'in_progress',
      request_counts: { processing: body.requests.length, succeeded: 0, errored: 0, expired: 0, canceled: 0 },
      created_at: Math.floor(Date.now() / 1000),
      ended_at: null,
      results: [],
    }
    batchStore.set(batchId, record)

    // Process all requests asynchronously
    ;(async () => {
      const results: BatchRecord['results'] = []
      for (const req of body.requests) {
        const validationError = validateRequest(req.params)
        if (validationError) {
          results.push({
            custom_id: req.custom_id,
            result: { type: 'errored', error: { type: 'invalid_request_error', message: validationError.error } },
          })
          record.request_counts.errored++
          record.request_counts.processing--
          continue
        }
        try {
          const msgId = `msg_${Date.now().toString(36)}`
          const model = req.params.model ?? 'terminal-claude'
          const res = await runMessages(adapter, req.params)
          results.push({
            custom_id: req.custom_id,
            result: {
              type: 'succeeded',
              message: {
                id: msgId,
                type: 'message',
                role: 'assistant',
                model,
                content: res.content,
                stop_reason: res.stop_reason,
                stop_sequence: null,
                usage: { input_tokens: res.input_tokens, output_tokens: res.output_tokens },
              },
            },
          })
          record.request_counts.succeeded++
        } catch (err) {
          results.push({
            custom_id: req.custom_id,
            result: { type: 'errored', error: { type: 'api_error', message: String(err) } },
          })
          record.request_counts.errored++
        }
        record.request_counts.processing--
      }
      record.results = results
      record.processing_status = 'ended'
      record.ended_at = Math.floor(Date.now() / 1000)
    })()

    return c.json(batchResponse(record, c.req.url), 200)
  })

  app.get('/v1/messages/batches/:id', async (c) => {
    const id = c.req.param('id')
    const record = batchStore.get(id)
    if (!record) {
      return c.json({ type: 'error', error: { type: 'not_found_error', message: `Batch ${id} not found` } }, 404)
    }
    return c.json(batchResponse(record, c.req.url))
  })

  app.get('/v1/messages/batches/:id/results', async (c) => {
    const id = c.req.param('id')
    const record = batchStore.get(id)
    if (!record) {
      return c.json({ type: 'error', error: { type: 'not_found_error', message: `Batch ${id} not found` } }, 404)
    }
    if (record.processing_status !== 'ended') {
      return c.json({ type: 'error', error: { type: 'invalid_request_error', message: 'Batch is not yet ended' } }, 422)
    }
    // Return JSONL — one JSON object per line
    const lines = record.results.map(r => JSON.stringify(r)).join('\n')
    return new Response(lines, {
      headers: { 'content-type': 'application/jsonl' },
    })
  })

  app.get('/v1/messages/batches', async (c) => {
    const limit = Math.min(Number(c.req.query('limit') ?? '20'), 100)
    const data = Array.from(batchStore.values())
      .sort((a, b) => b.created_at - a.created_at)
      .slice(0, limit)
      .map(r => batchResponse(r, c.req.url))

    return c.json({ data, has_more: false, first_id: data[0]?.id ?? null, last_id: data.at(-1)?.id ?? null })
  })

  // ---------------------------------------------------------------------------
  // Files API — /v1/files
  // ---------------------------------------------------------------------------

  // POST /v1/files — upload a file (multipart/form-data)
  app.post('/v1/files', async (c) => {
    try {
      const formData = await c.req.formData()
      const file = formData.get('file')
      if (!file || !(file instanceof File)) {
        return c.json({ type: 'error', error: { type: 'invalid_request_error', message: 'Missing file field' } }, 400)
      }

      const arrayBuffer = await file.arrayBuffer()
      const data = Buffer.from(arrayBuffer)
      const fileId = `file_${randomBytes(16).toString('hex')}`
      const record: FileRecord = {
        id: fileId,
        filename: file.name || 'upload',
        size: data.byteLength,
        content_type: file.type || 'application/octet-stream',
        data,
        created_at: Math.floor(Date.now() / 1000),
      }
      fileStore.set(fileId, record)
      return c.json(fileResponse(record), 200)
    } catch (err) {
      return c.json({ type: 'error', error: { type: 'api_error', message: String(err) } }, 500)
    }
  })

  // GET /v1/files — list files
  app.get('/v1/files', async (c) => {
    const limit = Math.min(Number(c.req.query('limit') ?? '20'), 100)
    const data = Array.from(fileStore.values())
      .sort((a, b) => b.created_at - a.created_at)
      .slice(0, limit)
      .map(fileResponse)
    return c.json({ data, has_more: false, first_id: data[0]?.id ?? null, last_id: data.at(-1)?.id ?? null })
  })

  // GET /v1/files/:id — get file metadata
  app.get('/v1/files/:id', async (c) => {
    const id = c.req.param('id')
    const record = fileStore.get(id)
    if (!record) {
      return c.json({ type: 'error', error: { type: 'not_found_error', message: `File ${id} not found` } }, 404)
    }
    return c.json(fileResponse(record))
  })

  // GET /v1/files/:id/content — download file content
  app.get('/v1/files/:id/content', async (c) => {
    const id = c.req.param('id')
    const record = fileStore.get(id)
    if (!record) {
      return c.json({ type: 'error', error: { type: 'not_found_error', message: `File ${id} not found` } }, 404)
    }
    return new Response(new Uint8Array(record.data), {
      headers: {
        'content-type': record.content_type,
        'content-disposition': `attachment; filename="${record.filename}"`,
        'content-length': String(record.size),
      },
    })
  })

  // DELETE /v1/files/:id — delete a file
  app.delete('/v1/files/:id', async (c) => {
    const id = c.req.param('id')
    if (!fileStore.has(id)) {
      return c.json({ type: 'error', error: { type: 'not_found_error', message: `File ${id} not found` } }, 404)
    }
    fileStore.delete(id)
    return c.json({ id, deleted: true })
  })

  return app
}

// ---------------------------------------------------------------------------
// Command
// ---------------------------------------------------------------------------

export function createStartCommand(): Command {
  return new Command('start')
    .description('Start agent — opens a local Anthropic-compatible API server')
    .option('--port <port>', 'Port to listen on (default: random)', '0')
    .option('--verbose', 'Show debug information')
    .action(async (options) => {
      const formatter = getFormatter(options)
      try {
        const config = readConfig(process.cwd())
        const validation = validateConfig(config)

        if (!validation.success) {
          const errors = (validation as { success: false; errors: string[] }).errors
          formatter.error('E001', 'Config validation failed', errors.join(', '))
          process.exit(1)
        }

        if (!config.apiKeyHash) {
          formatter.error('E002', 'No API key found', 'Run: claude-agent key gen')
          process.exit(1)
        }

        console.log('[start] spawning TerminalClaudeAdapter...')
        const adapter = new TerminalClaudeAdapter()
        try {
          await adapter.init({
            type: 'terminal-claude',
            cwd: process.cwd(),
            ...(config.adapter.config ?? {}),
          })
          console.log('[start] adapter init done')
        } catch (initErr) {
          console.error('[start] adapter init FAILED:', initErr)
          throw initErr
        }

        const app = createProxyServer(adapter, config.apiKeyHash)
        const port = Number(options.port) || 0

        const server = serve({ fetch: app.fetch, port }, (info) => {
          const listenPort = info.port

          writePid(config.agentId)

          const keyFile = agentKeyFile(config.agentId)
          const apiKey = existsSync(keyFile) ? readFileSync(keyFile, 'utf8').trim() : null

          formatter.success(`Agent '${config.name}' started`)
          console.log('')
          console.log(`ANTHROPIC_BASE_URL=http://localhost:${listenPort}`)
          if (apiKey) {
            console.log(`ANTHROPIC_API_KEY=${apiKey}`)
          } else {
            formatter.info('No key file found — run: claude-agent key gen')
          }
          console.log('')
        })

        process.on('SIGINT', () => { server.close(); process.exit(0) })
        process.on('SIGTERM', () => { server.close(); process.exit(0) })

        await new Promise(() => {}) // block
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err)
        formatter.error('E999', msg, 'Run with --verbose for details')
        process.exit(1)
      }
    })
}
