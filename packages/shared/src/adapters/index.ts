import type { AgentAdapter } from './types.js'
import { TerminalClaudeAdapter } from './terminal-claude.js'
import { ApiClaudeOAuthAdapter } from './api-claude-oauth.js'

export type AdapterFactory = () => AgentAdapter

export const adapterRegistry = new Map<string, AdapterFactory>()

adapterRegistry.set('terminal-claude', () => new TerminalClaudeAdapter())
adapterRegistry.set('api-claude-oauth', () => new ApiClaudeOAuthAdapter())

export function registerAdapter(type: string, factory: AdapterFactory): void {
  adapterRegistry.set(type, factory)
}

export function createAdapter(type: string): AgentAdapter {
  const factory = adapterRegistry.get(type)
  if (!factory) {
    const known = Array.from(adapterRegistry.keys()).join(', ')
    throw new Error(
      `Unknown adapter type "${type}". Known types: ${known}`
    )
  }
  return factory()
}

export type { AgentAdapter, AdapterConfig, AgentContext, ConversationTurn, SendChunk, ContentBlock } from './types.js'
export { TerminalClaudeAdapter } from './terminal-claude.js'
export type { ClaudeTerminalConfig } from './terminal-claude.js'
export { ApiClaudeOAuthAdapter, OAuthNotAvailableError } from './api-claude-oauth.js'
export type { ClaudeOAuthConfig } from './api-claude-oauth.js'
