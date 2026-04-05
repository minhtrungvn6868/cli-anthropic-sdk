/**
 * ApiClaudeOAuthAdapter — calls Anthropic API natively using Claude Code's
 * OAuth credentials stored in the macOS keychain (or ~/.claude/.credentials.json
 * on Linux/Windows).
 *
 * Auth flow (from extension.js analysis):
 *   1. Credentials stored in keychain: service "Claude Code-credentials"
 *   2. JSON: { claudeAiOauth: { accessToken, refreshToken, expiresAt, scopes, ... } }
 *   3. Auth headers: Authorization: Bearer <accessToken> + anthropic-beta: oauth-2025-04-20
 *   4. Token refresh: POST https://platform.claude.com/v1/oauth/token
 *
 * Supports: text, image (base64 + url), tool_use, tool_result, streaming, batches.
 */

import { execSync, execFileSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import Anthropic from '@anthropic-ai/sdk'
import type {
  AgentAdapter,
  AdapterConfig,
  AgentContext,
  ConversationTurn,
  SendChunk,
} from './types.js'

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const KEYCHAIN_SERVICE = 'Claude Code-credentials'
const OAUTH_CLIENT_ID = '9d1c250a-e61b-44d9-88ed-5944d1962f5e'
const OAUTH_SCOPES = 'user:inference user:profile user:sessions:claude_code user:mcp_servers user:file_upload'
const TOKEN_REFRESH_URL = 'https://platform.claude.com/v1/oauth/token'
const ANTHROPIC_BETA_HEADER = 'oauth-2025-04-20'
const REFRESH_BUFFER_MS = 5 * 60 * 1000 // 5 minutes

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface OAuthCredentials {
  accessToken: string
  refreshToken: string | null
  expiresAt: number | null  // Unix ms
  scopes: string[]
  subscriptionType: string | null
}

interface KeychainPayload {
  claudeAiOauth: OAuthCredentials
}

export interface ClaudeOAuthConfig extends AdapterConfig {
  model?: string
  maxTokens?: number
  timeoutMs?: number
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class OAuthNotAvailableError extends Error {
  constructor(reason?: string) {
    super(`Claude Code OAuth credentials not available${reason ? ': ' + reason : ''}. Run "claude login" to authenticate.`)
    this.name = 'OAuthNotAvailableError'
  }
}

// ---------------------------------------------------------------------------
// Credential storage helpers
// ---------------------------------------------------------------------------

function getCredentialsFilePath(): string {
  const configDir = process.env['CLAUDE_CONFIG_DIR'] ?? path.join(os.homedir(), '.claude')
  return path.join(configDir, '.credentials.json')
}

function parseCredentials(raw: string): OAuthCredentials | null {
  try {
    const payload = JSON.parse(raw) as KeychainPayload
    const creds = payload?.claudeAiOauth
    if (!creds?.accessToken) return null
    return creds
  } catch {
    return null
  }
}

function loadCredentialsSync(): OAuthCredentials | null {
  if (process.platform === 'darwin') {
    try {
      const username = os.userInfo().username
      const raw = execFileSync('security', [
        'find-generic-password',
        '-a', username,
        '-s', KEYCHAIN_SERVICE,
        '-w',
      ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
      return parseCredentials(raw)
    } catch {
      // fall through to file-based storage
    }
  }

  // Linux / Windows / fallback
  const filePath = getCredentialsFilePath()
  try {
    const raw = fs.readFileSync(filePath, 'utf8')
    return parseCredentials(raw)
  } catch {
    return null
  }
}

function saveCredentialsSync(creds: OAuthCredentials): void {
  const payload: KeychainPayload = { claudeAiOauth: creds }
  const json = JSON.stringify(payload)

  if (process.platform === 'darwin') {
    try {
      const username = os.userInfo().username
      execSync(
        `security add-generic-password -U -a "${username}" -s "${KEYCHAIN_SERVICE}" -w '${json.replace(/'/g, "'\\''")}'`,
        { stdio: 'ignore' }
      )
      return
    } catch {
      // fall through to file
    }
  }

  const filePath = getCredentialsFilePath()
  const dir = path.dirname(filePath)
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  fs.writeFileSync(filePath, json, { encoding: 'utf8', mode: 0o600 })
}

// ---------------------------------------------------------------------------
// Token management
// ---------------------------------------------------------------------------

function isTokenExpired(creds: OAuthCredentials): boolean {
  if (creds.expiresAt === null) return false
  return Date.now() >= creds.expiresAt - REFRESH_BUFFER_MS
}

async function refreshAccessToken(refreshToken: string): Promise<OAuthCredentials> {
  const body = {
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: OAUTH_CLIENT_ID,
    scope: OAUTH_SCOPES,
  }

  const response = await fetch(TOKEN_REFRESH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new Error(`OAuth token refresh failed (${response.status}): ${text}`)
  }

  const data = await response.json() as {
    access_token: string
    refresh_token?: string
    expires_in?: number
    scope?: string
  }

  const refreshed: OAuthCredentials = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? refreshToken,
    expiresAt: data.expires_in ? Date.now() + data.expires_in * 1000 : null,
    scopes: data.scope ? data.scope.split(' ') : [],
    subscriptionType: null,
  }

  saveCredentialsSync(refreshed)
  return refreshed
}

// Singleton pending refresh — prevents concurrent refresh races
let pendingRefresh: Promise<OAuthCredentials> | null = null

async function getValidCredentials(): Promise<OAuthCredentials> {
  const creds = loadCredentialsSync()
  if (!creds) throw new OAuthNotAvailableError('no credentials found in keychain or file')

  if (!isTokenExpired(creds)) return creds

  if (!creds.refreshToken) throw new OAuthNotAvailableError('token expired and no refresh token available')

  // Deduplicate concurrent refresh calls
  if (!pendingRefresh) {
    pendingRefresh = refreshAccessToken(creds.refreshToken).finally(() => {
      pendingRefresh = null
    })
  }
  return await pendingRefresh
}

// ---------------------------------------------------------------------------
// Background token refresh (cron every 3 minutes)
// ---------------------------------------------------------------------------

const TOKEN_CHECK_INTERVAL_MS = 3 * 60 * 1000 // 3 minutes

const refreshLogger = {
  debug: (...args: unknown[]) => process.env.DEBUG ? console.debug('[token-refresh]', ...args) : undefined,
  info: (...args: unknown[]) => console.info('[token-refresh]', ...args),
  warn: (...args: unknown[]) => console.warn('[token-refresh]', ...args),
  error: (...args: unknown[]) => console.error('[token-refresh]', ...args),
}

function makeAnthropicClient(accessToken: string): Anthropic {
  return new Anthropic({
    authToken: accessToken,
    baseURL: 'https://api.anthropic.com',
    defaultHeaders: { 'anthropic-beta': ANTHROPIC_BETA_HEADER },
  })
}

export class TokenRefreshService {
  private timer: ReturnType<typeof setInterval> | null = null
  private currentClient: Anthropic | null = null
  // Prevents concurrent background refresh calls
  private pendingCheck: Promise<void> | null = null

  /** Start background refresh loop. Fires immediately, then every 3 minutes. */
  start(): void {
    if (this.timer !== null) return
    void this.checkAndRefresh()
    this.timer = setInterval(() => { void this.checkAndRefresh() }, TOKEN_CHECK_INTERVAL_MS)
    // Allow process to exit even if timer is running
    if (this.timer.unref) this.timer.unref()
  }

  stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  /** Returns the current active Anthropic client, creating one if needed. */
  async getClient(): Promise<Anthropic> {
    if (!this.currentClient) {
      const creds = await getValidCredentials()
      this.currentClient = makeAnthropicClient(creds.accessToken)
    }
    return this.currentClient
  }

  protected async checkAndRefresh(): Promise<void> {
    if (this.pendingCheck) return
    this.pendingCheck = this.doCheckAndRefresh().finally(() => { this.pendingCheck = null })
    return this.pendingCheck
  }

  private async doCheckAndRefresh(): Promise<void> {
    try {
      const creds = loadCredentialsSync()
      if (!creds || !isTokenExpired(creds)) return

      if (!creds.refreshToken) {
        refreshLogger.warn('token expired but no refresh token available')
        return
      }

      refreshLogger.info('token expired — refreshing...')
      const refreshed = await refreshAccessToken(creds.refreshToken)
      this.currentClient = makeAnthropicClient(refreshed.accessToken)
      refreshLogger.info('token refreshed, new client spawned')
    } catch (err) {
      refreshLogger.error('refresh failed:', err)
    }
  }
}

// ---------------------------------------------------------------------------
// Adapter
// ---------------------------------------------------------------------------

export class ApiClaudeOAuthAdapter implements AgentAdapter {
  readonly type = 'api-claude-oauth'

  private config: ClaudeOAuthConfig | null = null
  private ready = false
  private refreshService = new TokenRefreshService()

  async init(config: AdapterConfig): Promise<void> {
    this.config = config as ClaudeOAuthConfig
    // Probe credentials — throws OAuthNotAvailableError if not available
    await getValidCredentials()
    this.refreshService.start()
    this.ready = true
  }

  isReady(): boolean {
    return this.ready
  }

  /**
   * Returns auth headers for use with the Anthropic SDK.
   * Called by start.ts to construct an Anthropic client with OAuth headers.
   */
  async getAuthHeaders(): Promise<Record<string, string>> {
    const creds = await getValidCredentials()
    return {
      'Authorization': `Bearer ${creds.accessToken}`,
      'anthropic-beta': ANTHROPIC_BETA_HEADER,
    }
  }

  /**
   * Create an Anthropic client authenticated with the current OAuth token.
   * Uses the background refresh service so the client is always fresh.
   */
  async createClient(): Promise<Anthropic> {
    return this.refreshService.getClient()
  }

  async *send(turns: ConversationTurn[], _context: AgentContext): AsyncGenerator<SendChunk> {
    if (!this.ready) throw new Error('ApiClaudeOAuthAdapter: not initialized. Call init() first.')

    const model = this.config?.model ?? 'claude-opus-4-6'
    const maxTokens = this.config?.maxTokens ?? 8096

    const client = await this.createClient()

    // ConversationTurn content blocks are already Anthropic wire-format compatible
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const messages = turns.map(t => ({ role: t.role, content: t.content })) as any[]

    const stream = client.messages.stream({
      model,
      max_tokens: maxTokens,
      messages,
    })

    // Accumulate tool_use blocks (they arrive as deltas across multiple events)
    const toolUseBlocks = new Map<number, { id: string; name: string; inputJson: string }>()

    for await (const event of stream) {
      if (event.type === 'content_block_start') {
        if (event.content_block.type === 'tool_use') {
          toolUseBlocks.set(event.index, {
            id: event.content_block.id,
            name: event.content_block.name,
            inputJson: '',
          })
        }
      } else if (event.type === 'content_block_delta') {
        if (event.delta.type === 'text_delta') {
          yield { type: 'text', text: event.delta.text }
        } else if (event.delta.type === 'input_json_delta') {
          const block = toolUseBlocks.get(event.index)
          if (block) block.inputJson += event.delta.partial_json
        }
      } else if (event.type === 'content_block_stop') {
        const block = toolUseBlocks.get(event.index)
        if (block) {
          let input: Record<string, unknown> = {}
          try { input = JSON.parse(block.inputJson) as Record<string, unknown> } catch { /* empty input */ }
          yield { type: 'tool_use', id: block.id, name: block.name, input }
          toolUseBlocks.delete(event.index)
        }
      }
    }
  }

  async stop(): Promise<void> {
    this.refreshService.stop()
    this.ready = false
  }
}
