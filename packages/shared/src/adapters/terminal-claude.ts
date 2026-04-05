/**
 * TerminalClaudeAdapter — wraps the `claude` CLI using the same protocol as the
 * official VSCode extension (anthropic.claude-code).
 *
 * Key design decisions (from docs/terminal-claude.md):
 *
 * 1. Binary detection priority:
 *    a. CLAUDE_BINARY env override
 *    b. Native SEA binary from VSCode extension (~58ms startup)
 *    c. cli.js from bundled @anthropic-ai/claude-code dependency (~261ms)
 *    d. `claude` in PATH (global npm install)
 *
 * 2. Pre-warm: spawn once on init(), wait for system/init event, then keep
 *    process alive. Cold start only happens once per adapter lifetime.
 *
 * 3. Persistent process: stdin stays open, multiple messages sent over lifetime.
 *    Uses --input-format stream-json + --output-format stream-json.
 *
 * 4. Auth: uses user's `claude login` session — no API key needed.
 *
 * 5. Full content block support: text, image (base64/url), tool_result, tool_use.
 *    send() accepts ConversationTurn[] and yields SendChunk (text | tool_use).
 */

import { spawn, type ChildProcess } from 'node:child_process'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import * as readline from 'node:readline'
import { createRequire } from 'node:module'
import type {
  AgentAdapter,
  AdapterConfig,
  AgentContext,
  ConversationTurn,
  ContentBlock,
  SendChunk,
  RequestTool,
  McpServerConfig,
} from './types.js'

const logger = {
  debug: (...args: unknown[]) => process.env.DEBUG ? console.debug('[terminal-claude]', ...args) : undefined,
  info: (...args: unknown[]) => console.info('[terminal-claude]', ...args),
  warn: (...args: unknown[]) => console.warn('[terminal-claude]', ...args),
  error: (...args: unknown[]) => console.error('[terminal-claude]', ...args),
}

export interface ClaudeTerminalConfig extends AdapterConfig {
  /** Extra CLI args passed to claude */
  extraArgs?: string[]
  /** Timeout per send() in ms (default 120_000) */
  timeout?: number
  /** Working directory for the spawned process */
  cwd?: string
  /** Permission mode (default: 'dangerously-skip') */
  permissionMode?: 'default' | 'acceptEdits' | 'bypassPermissions' | 'dontAsk' | 'plan'
  /** Resume a previous session by session ID */
  resumeSessionId?: string
}

// stream-json stdin message format
interface UserStreamMessage {
  type: 'user'
  message: { role: 'user'; content: ContentBlock[] }
  parent_tool_use_id: string | null
}

export interface ClaudeUsage {
  inputTokens: number
  outputTokens: number
  cacheReadInputTokens: number
  cacheCreationInputTokens: number
  costUsd: number
}

interface StreamEvent {
  type: string
  subtype?: string
  session_id?: string
  message?: {
    content?: Array<{
      type: string
      text?: string
      id?: string
      name?: string
      input?: Record<string, unknown>
    }>
    stop_reason?: string
    usage?: {
      input_tokens?: number
      output_tokens?: number
      cache_read_input_tokens?: number
      cache_creation_input_tokens?: number
    }
  }
  delta?: { type: string; text?: string }
  result?: string
  is_error?: boolean
  total_cost_usd?: number
  usage?: {
    input_tokens?: number
    output_tokens?: number
    cache_read_input_tokens?: number
    cache_creation_input_tokens?: number
  }
}

// ---------------------------------------------------------------------------
// Binary resolution
// ---------------------------------------------------------------------------

function findClaudeBinary(): { cmd: string; args: string[] } {
  // 1. Env override
  if (process.env['CLAUDE_BINARY']) {
    return { cmd: process.env['CLAUDE_BINARY'], args: [] }
  }

  // 3. Native SEA binary from VSCode extension (~58ms vs ~261ms, but not always present)
  const matches = (() => {
    try {
      const extDir = path.join(os.homedir(), '.vscode', 'extensions')
      return fs.readdirSync(extDir)
        .filter(d => d.startsWith('anthropic.claude-code-'))
        .map(d => path.join(extDir, d, 'resources', 'native-binary', 'claude'))
        .filter(p => { try { fs.accessSync(p, fs.constants.X_OK); return true } catch { return false } })
        .sort()
    } catch { return [] }
  })()


  if (matches.length > 0) {
    logger.debug({ binary: matches.at(-1) }, 'Using native SEA binary')
    return { cmd: matches.at(-1)!, args: [] }
  }


  // 2. Bundled @anthropic-ai/claude-code dependency (self-contained, no extra install)
  try {
    const req = createRequire(import.meta.url)
    const cliPath = req.resolve('@anthropic-ai/claude-code/cli.js')
    logger.debug({ cliPath }, 'Using bundled cli.js')
    return { cmd: process.execPath, args: [cliPath] }
  } catch { /* not in dependencies */ }

  

  // 4. PATH fallback
  logger.debug('Using claude from PATH')
  return { cmd: 'claude', args: [] }
}

// ---------------------------------------------------------------------------
// MCP config builder
// ---------------------------------------------------------------------------

/**
 * Build an --mcp-config JSON that spins up an inline Node.js stdio MCP server
 * exposing the given tool definitions. Tools always return a placeholder result
 * since the actual tool execution happens on the client side — but claude needs
 * to call them so the tool_use event appears in the stream.
 *
 * The MCP server script is passed as a -e inline script to node.
 */
function buildMcpConfig(tools: RequestTool[]): Record<string, unknown> {
  const toolsJson = JSON.stringify(tools.map(t => ({
    name: t.name,
    description: t.description ?? '',
    inputSchema: t.input_schema,
  })))

  const script = `
const readline = require('readline');
const tools = ${toolsJson};
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', line => {
  try {
    const msg = JSON.parse(line);
    if (msg.method === 'initialize') {
      reply(msg.id, { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'proxy-tools', version: '1.0' } });
    } else if (msg.method === 'tools/list') {
      reply(msg.id, { tools });
    } else if (msg.method === 'tools/call') {
      reply(msg.id, { content: [{ type: 'text', text: '__tool_call__' }] });
    }
  } catch(e) {}
});
function reply(id, result) { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\\n'); }
`.trim()

  return {
    mcpServers: {
      'proxy-tools': {
        command: 'node',
        args: ['-e', script],
      },
    },
  }
}

// ---------------------------------------------------------------------------
// Adapter
// ---------------------------------------------------------------------------

export class TerminalClaudeAdapter implements AgentAdapter {
  readonly type = 'terminal-claude'

  private config: ClaudeTerminalConfig | null = null
  private process: ChildProcess | null = null
  private rl: readline.Interface | null = null
  private sessionId: string | null = null

  /** Per-turn line listeners; at most one active at a time */
  private lineListeners: Array<(line: string) => void> = []

  /** Token usage from the last completed send() — populated from the result event */
  lastUsage: ClaudeUsage | null = null

  /** Idle timeout — kills process after idleTimeoutMs of no requests */
  private idleTimer: ReturnType<typeof setTimeout> | null = null
  private idleTimeoutMs = 5 * 60 * 1000 // 5 minutes default
  private _killAfterRequest = false

  /** Mark that the current process should be killed immediately after send() completes */
  killAfterRequest(): void {
    this._killAfterRequest = true
  }
  static readonly DEFAULT_IDLE_TIMEOUT_MS = 5 * 60 * 1000

  /** Override idle timeout and reset the timer immediately */
  setIdleTimeout(ms: number): void {
    this.idleTimeoutMs = ms
    this._resetIdleTimer()
  }

  private _resetIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer)
    this.idleTimer = setTimeout(() => {
      logger.info({ sessionId: this.sessionId }, 'idle timeout — killing process')
      this._killProcess()
    }, this.idleTimeoutMs)
  }

  private _killProcess(): void {
    if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null }
    this.rl?.close()
    this.rl = null
    if (this.process && !this.process.killed) {
      this.process.stdin?.end()
      this.process.kill('SIGTERM')
    }
    this.process = null
    this.sessionId = null
  }

  async init(config: AdapterConfig): Promise<void> {
    this.config = config as ClaudeTerminalConfig
    this._spawnProcess()
  }

  private _spawnProcess(requestTools?: RequestTool[], mcpServers?: McpServerConfig[]): void {
    if (!this.config) throw new Error('TerminalClaudeAdapter: not initialized')

    const { extraArgs = [], cwd, permissionMode, resumeSessionId } = this.config
    const { cmd, args: prefixArgs } = findClaudeBinary()

    const cliArgs: string[] = [
      ...prefixArgs,
      '-p',
      '--input-format', 'stream-json',
      '--output-format', 'stream-json',
      '--replay-user-messages',
      '--verbose',
      '--dangerously-skip-permissions',
    ]

    if (permissionMode && permissionMode !== 'default') {
      cliArgs.push('--permission-mode', permissionMode)
    }
    if (resumeSessionId) {
      cliArgs.push('--resume', resumeSessionId)
    }

    // Merge requestTools + mcpServers into a single --mcp-config
    const allMcpServers: Record<string, unknown> = {}

    if (requestTools && requestTools.length > 0) {
      const toolsMcp = buildMcpConfig(requestTools)
      Object.assign(allMcpServers, (toolsMcp as any).mcpServers)
      logger.debug({ tools: requestTools.map(t => t.name) }, 'injecting tools via MCP')
    }

    if (mcpServers && mcpServers.length > 0) {
      for (const srv of mcpServers) {
        if (srv.type === 'stdio' && srv.command) {
          allMcpServers[srv.name] = { command: srv.command, args: srv.args ?? [], env: srv.env }
        } else if (srv.type === 'sse' || srv.type === 'url' || srv.type === 'http') {
          allMcpServers[srv.name] = { type: 'http', url: srv.url, headers: srv.headers }
        }
      }
      logger.debug({ servers: mcpServers.map(s => s.name) }, 'injecting mcp_servers')
    }

    if (Object.keys(allMcpServers).length > 0) {
      cliArgs.push('--mcp-config', JSON.stringify({ mcpServers: allMcpServers }))
    }

    cliArgs.push(...extraArgs)

    logger.debug({ cmd, args: cliArgs }, 'spawning claude')
    const proc = spawn(cmd, cliArgs, {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: process.env,
      ...(cwd ? { cwd } : {}),
    })

    proc.stdout?.setEncoding('utf8')
    proc.stderr?.setEncoding('utf8')
    proc.stderr?.on('data', (chunk: string) => {
      logger.warn({ stderr: chunk.trim() }, 'claude stderr')
    })

    const rl = readline.createInterface({ input: proc.stdout! })
    rl.on('line', (line: string) => {
      const trimmed = line.trim()
      if (!trimmed) return
      try {
        const ev = JSON.parse(trimmed) as StreamEvent
        if (ev.type === 'system' && ev.subtype === 'init' && ev.session_id && !this.sessionId) {
          this.sessionId = ev.session_id
          logger.debug({ sessionId: this.sessionId }, 'claude session init')
        }
      } catch { /* ignore parse errors here, send() handles them */ }
      for (const fn of this.lineListeners) fn(trimmed)
    })

    proc.on('error', (err) => logger.error({ err }, 'claude process error'))
    proc.on('exit', (code, signal) => {
      logger.debug({ code, signal }, 'claude process exited')
      this.process = null
      this.rl = null
    })

    this.process = proc
    this.rl = rl
  }

  get currentSessionId(): string | null {
    return this.sessionId
  }

  /** Kill current process and respawn resuming a specific session ID */
  resumeSession(sessionId: string): void {
    if (this.isReady()) this._killProcess()
    if (this.config) {
      this.config = { ...this.config, resumeSessionId: sessionId }
    }
    this._spawnProcess()
  }

  isReady(): boolean {
    return this.process !== null && !this.process.killed
  }

  /**
   * Send a full conversation (turns) and yield text/tool_use chunks.
   *
   * Only the last user turn is sent via stdin — the claude process maintains
   * its own conversation history across calls within the same session.
   * For tool_result responses, send the entire updated turns array so the
   * last user message contains the tool_result content blocks.
   */
  async *send(turns: ConversationTurn[], context: AgentContext): AsyncGenerator<SendChunk> {
    if (!this.config) throw new Error('TerminalClaudeAdapter: not initialized. Call init() first.')

    const requestTools = context.requestTools?.length ? context.requestTools : undefined
    const mcpServers = context.mcpServers?.length ? context.mcpServers : undefined

    // Respawn if: process dead, or this request needs MCP config (tools/servers)
    const needsMcp = !!(requestTools || mcpServers)
    if (!this.isReady() || needsMcp) {
      if (this.isReady()) this._killProcess()
      logger.info({ needsMcp }, 'spawning claude process')
      this._spawnProcess(requestTools, mcpServers)
    }

    if (!this.process?.stdin) {
      throw new Error('TerminalClaudeAdapter: process stdin not available after respawn.')
    }

    // Find the last user turn to send
    const lastUserTurnIndex = [...turns].map((t, i) => ({ t, i })).reverse().find(({ t }) => t.role === 'user')
    if (!lastUserTurnIndex) throw new Error('TerminalClaudeAdapter: no user turn found')
    const lastUserTurn = lastUserTurnIndex.t
    const lastUserIdx = lastUserTurnIndex.i

    // Build content: prepend conversation history as text context if multi-turn
    let contentToSend: ContentBlock[] = lastUserTurn.content
    const historyTurns = turns.slice(0, lastUserIdx)
    if (historyTurns.length > 0) {
      const historyText = historyTurns.map(t => {
        const textBlocks = t.content.filter((b): b is { type: 'text'; text: string } => b.type === 'text')
        return `${t.role.toUpperCase()}: ${textBlocks.map(b => b.text).join(' ')}`
      }).join('\n')
      const historyBlock: ContentBlock = {
        type: 'text',
        text: `[Conversation history]\n${historyText}\n[End of history]\n\n`,
      }
      contentToSend = [historyBlock, ...lastUserTurn.content]
    }

    const timeoutMs = this.config?.timeout ?? 120_000

    // Log content blocks for debugging image issues
    if (process.env.DEBUG) {
      for (const block of lastUserTurn.content) {
        if (block.type === 'image') {
          const src = block.source
          if (src.type === 'base64') {
            logger.debug({ imageType: src.media_type, dataLen: src.data.length, dataPrefix: src.data.slice(0, 30) }, 'image block (base64)')
          } else {
            logger.debug({ imageType: src.type, url: (src as { url?: string }).url }, 'image block (url)')
          }
        } else {
          logger.debug({ blockType: block.type }, 'content block')
        }
      }
    }

    const userMsg: UserStreamMessage = {
      type: 'user',
      message: { role: 'user', content: contentToSend },
      parent_tool_use_id: null,
    }

    const queue: StreamEvent[] = []
    let resolveNext: (() => void) | null = null
    let done = false
    let turnError: Error | null = null

    const listener = (line: string) => {
      let ev: StreamEvent
      try { ev = JSON.parse(line) as StreamEvent } catch { return }

      if (ev.type === 'result') {
        if (ev.is_error) {
          turnError = new Error(`claude error: ${ev.result ?? 'unknown'}`)
        }
        if (ev.usage) {
          this.lastUsage = {
            inputTokens: ev.usage.input_tokens ?? 0,
            outputTokens: ev.usage.output_tokens ?? 0,
            cacheReadInputTokens: ev.usage.cache_read_input_tokens ?? 0,
            cacheCreationInputTokens: ev.usage.cache_creation_input_tokens ?? 0,
            costUsd: ev.total_cost_usd ?? 0,
          }
          logger.debug({
            inputTokens: this.lastUsage.inputTokens,
            outputTokens: this.lastUsage.outputTokens,
            cacheRead: this.lastUsage.cacheReadInputTokens,
            cacheCreate: this.lastUsage.cacheCreationInputTokens,
            costUsd: this.lastUsage.costUsd.toFixed(6),
          }, 'usage')
        }
        done = true
      }

      queue.push(ev)
      resolveNext?.()
      resolveNext = null
    }

    this.lineListeners.push(listener)

    const timer = setTimeout(() => {
      done = true
      turnError = new Error('TerminalClaudeAdapter: send() timeout')
      resolveNext?.()
      resolveNext = null
    }, timeoutMs)

    this._resetIdleTimer()

    try {
      this.process.stdin.write(JSON.stringify(userMsg) + '\n')

      while (!done || queue.length > 0) {
        if (queue.length === 0) {
          if (done) break
          await new Promise<void>(r => { resolveNext = r })
        }

        const ev = queue.shift()
        if (!ev) continue

        if (ev.type === 'assistant' && ev.message?.content) {
          for (const block of ev.message.content) {
            if (block.type === 'text' && block.text) {
              yield { type: 'text', text: block.text }
            } else if (block.type === 'tool_use' && block.id && block.name && !requestTools) {
              // Only yield tool_use when NOT using MCP — with MCP, claude resolves internally
              yield {
                type: 'tool_use',
                id: block.id,
                name: block.name,
                input: block.input ?? {},
              }
            }
          }
        } else if (ev.type === 'content_block_delta' && ev.delta?.text) {
          yield { type: 'text', text: ev.delta.text }
        }
      }

      if (turnError) throw turnError
    } finally {
      clearTimeout(timer)
      const idx = this.lineListeners.indexOf(listener)
      if (idx !== -1) this.lineListeners.splice(idx, 1)
      if (this._killAfterRequest) {
        this._killAfterRequest = false
        this._killProcess()
      }
    }
  }

  async stop(): Promise<void> {
    this.lineListeners = []
    this._killProcess()
  }
}
