export interface ProjectInfo {
  id: string
  name: string
}

export interface MCPTool {
  name: string
  description: string
  inputSchema?: Record<string, unknown>
}

export interface Message {
  id: string
  from: string
  to: string
  content: string
  timestamp: number
}

export interface Task {
  id: string
  title: string
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled'
  assignee?: string
  timeoutMs?: number
}

export interface RequestTool {
  name: string
  description?: string
  input_schema: Record<string, unknown>
}

export interface McpServerConfig {
  type: 'stdio' | 'sse' | 'url' | 'http'
  name: string
  command?: string
  args?: string[]
  env?: Record<string, string>
  url?: string
  headers?: Record<string, string>
}

export interface AgentContext {
  role: string
  projectInfo: ProjectInfo
  availableTools: MCPTool[]
  recentMessages: Message[]
  currentTask?: Task
  /** Custom tools from the API request — used to build MCP config */
  requestTools?: RequestTool[]
  /** MCP servers from the API request */
  mcpServers?: McpServerConfig[]
}

export interface AdapterConfig {
  type: string
  model?: string
  apiKey?: string
  baseURL?: string
  systemPrompt?: string
  timeoutMs?: number
  maxRetries?: number
  [key: string]: unknown
}

// --------------------------------------------------------------------------
// Content block types (Anthropic Messages API compatible)
// --------------------------------------------------------------------------

export interface CacheControl {
  type: 'ephemeral'
  ttl?: string
}

export interface TextContentBlock {
  type: 'text'
  text: string
  cache_control?: CacheControl
}

export interface ImageContentBlockBase64 {
  type: 'image'
  source: {
    type: 'base64'
    media_type: 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp'
    data: string
  }
}

export interface ImageContentBlockUrl {
  type: 'image'
  source: {
    type: 'url'
    url: string
  }
}

export type ImageContentBlock = ImageContentBlockBase64 | ImageContentBlockUrl

export interface ToolResultContentBlock {
  type: 'tool_result'
  tool_use_id: string
  content: string | ContentBlock[]
  is_error?: boolean
}

export interface ToolUseContentBlock {
  type: 'tool_use'
  id: string
  name: string
  input: Record<string, unknown>
}

export type ContentBlock =
  | TextContentBlock
  | ImageContentBlock
  | ToolResultContentBlock
  | ToolUseContentBlock

// A single turn in a conversation
export interface ConversationTurn {
  role: 'user' | 'assistant'
  content: ContentBlock[]
}

// Output chunk from send() — either a text delta or a complete tool_use block
export type SendChunk =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }

export interface AgentAdapter {
  type: string
  init(config: AdapterConfig): Promise<void>
  /**
   * Send a conversation turn and stream back chunks.
   * `turns` is the full conversation history including the new user message.
   */
  send(turns: ConversationTurn[], context: AgentContext): AsyncGenerator<SendChunk>
  stop(): Promise<void>
  isReady(): boolean
  /** Override the idle timeout for the current session (ms). Resets the timer. */
  setIdleTimeout?(ms: number): void
}
