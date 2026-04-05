// ─── Numeric Constants ─────────────────────────────────────

/** Default port for the Local Hub HTTP server */
export const DEFAULT_HUB_PORT = 3100;

/** Interval between agent heartbeat pings (ms) */
export const HEARTBEAT_INTERVAL_MS = 30_000;

/** Time after which an agent is considered offline (ms) */
export const AGENT_OFFLINE_TIMEOUT_MS = 90_000;

/** Maximum number of agents allowed per project */
export const MAX_AGENTS_PER_PROJECT = 20;

/** Default timeout for task execution (ms) */
export const TASK_DEFAULT_TIMEOUT_MS = 300_000;

/** Maximum number of retries for a failed task */
export const TASK_MAX_RETRIES = 3;

/** Maximum number of messages in the queue */
export const MESSAGE_QUEUE_MAX_SIZE = 10_000;

/** Default timeout for CLI commands (ms) */
export const COMMAND_TIMEOUT_MS = 30_000;

// ─── Enum Arrays ───────────────────────────────────────────

/** Supported LLM adapter types */
export const ADAPTER_TYPES = [
  "api-claude",
  "api-openai",
  "terminal-gemini",
  "terminal-codex",
  "terminal-custom",
] as const;

/** User roles */
export const USER_ROLES = ["owner", "admin", "member", "viewer"] as const;

/** Agent statuses */
export const AGENT_STATUSES = ["online", "offline", "busy"] as const;

/** Message types */
export const MESSAGE_TYPES = ["chat", "task", "command", "result", "system"] as const;

/** Message protocols */
export const MESSAGE_PROTOCOLS = ["a2a", "mcp", "internal"] as const;

/** Message statuses */
export const MESSAGE_STATUSES = ["queued", "sent", "delivered", "failed"] as const;

/** Task priorities */
export const TASK_PRIORITIES = ["low", "normal", "high", "critical"] as const;

/** Task statuses */
export const TASK_STATUSES = ["queued", "assigned", "running", "done", "failed", "cancelled"] as const;

/** Audit log sources */
export const AUDIT_LOG_SOURCES = ["cli", "web", "telegram", "system"] as const;

/** Data classification levels */
export const DATA_CLASSIFICATIONS = ["secret", "private", "internal", "public"] as const;

// ─── DLQ / Dedup Constants ─────────────────────────────────

/** Maximum number of messages in the dead letter queue */
export const DLQ_MAX_SIZE = 1_000;

/** Number of days to retain seen message IDs for deduplication */
export const DEDUP_WINDOW_DAYS = 7;

/** Warning threshold for message queue size */
export const MESSAGE_QUEUE_WARNING_THRESHOLD = 8_000;

/** Retry delays for DLQ messages (ms) */
export const DLQ_RETRY_DELAYS = [1_000, 2_000, 4_000, 8_000, 16_000] as const;

// ─── Workspace Messaging ───────────────────────────────────

/** Message scopes for workspace multi-agent communication */
export const WORKSPACE_MESSAGE_SCOPES = [
  "user_request",  // user → agents, triggers processing
  "agent_result",  // agent → user, STOP (no further trigger)
  "agent_dm",      // agent ↔ agent, visible in feed, STOP
  "agent_notify",  // agent → all, inform only, STOP
] as const;

/** Participant roles in a hub workspace */
export const WORKSPACE_PARTICIPANT_ROLES = ["agent", "human"] as const;

/** Maximum members per hub workspace */
export const WORKSPACE_MAX_MEMBERS = 20;

/** Default thread ID for workspace messages */
export const WORKSPACE_DEFAULT_THREAD = "main";

/** Workspace session statuses */
export const WORKSPACE_SESSION_STATUSES = ["active", "archived"] as const;

/** Max sessions retained per workspace */
export const WORKSPACE_MAX_SESSIONS = 100;

/** Max lines per agent conversation file */
export const AGENT_CONVERSATION_MAX_LINES = 5_000;
