import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import {
  USER_ROLES,
  ADAPTER_TYPES,
  AGENT_STATUSES,
  MESSAGE_TYPES,
  MESSAGE_PROTOCOLS,
  MESSAGE_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  AUDIT_LOG_SOURCES,
} from "../constants.js";

// ─── Helpers ────────────────────────────────────────────────

const timestamps = {
  createdAt: text("created_at")
    .notNull()
    .default(sql`(datetime('now'))`),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(datetime('now'))`),
};

const createdAtOnly = {
  createdAt: text("created_at")
    .notNull()
    .default(sql`(datetime('now'))`),
};

// ─── users (Backend only) ───────────────────────────────────

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: USER_ROLES }).notNull(),
  apiKey: text("api_key").notNull(),
  ...timestamps,
});

// ─── workspaces (Backend only) ──────────────────────────────

export const workspaces = sqliteTable("workspaces", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => users.id),
  ...createdAtOnly,
});

// ─── projects (Backend only) ────────────────────────────────

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspaces.id),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  ...createdAtOnly,
});

// ─── agents (Hub + Backend) ─────────────────────────────────

export const agents = sqliteTable("agents", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull(),
  machineId: text("machine_id").notNull(),
  name: text("name").notNull(),
  folderPath: text("folder_path"),
  role: text("role").notNull(),
  adapterType: text("adapter_type", { enum: ADAPTER_TYPES }).notNull(),
  adapterConfig: text("adapter_config"), // JSON string
  a2aEndpoint: text("a2a_endpoint"),
  mcpEndpoint: text("mcp_endpoint"),
  agentSecretHash: text("agent_secret_hash"),
  status: text("status", { enum: AGENT_STATUSES })
    .notNull()
    .default("offline"),
  lastSeen: text("last_seen"),
  ...timestamps,
});

// ─── messages (Hub + Backend) ───────────────────────────────

export const messages = sqliteTable("messages", {
  id: text("id").primaryKey(),
  fromAgentId: text("from_agent_id").notNull(),
  toAgentId: text("to_agent_id"), // nullable for broadcast
  projectId: text("project_id").notNull(),
  type: text("type", { enum: MESSAGE_TYPES }).notNull(),
  payload: text("payload").notNull(), // JSON string
  protocol: text("protocol", { enum: MESSAGE_PROTOCOLS }).notNull(),
  status: text("status", { enum: MESSAGE_STATUSES })
    .notNull()
    .default("queued"),
  deliveredAt: text("delivered_at"),
  tokenCount: integer("token_count"),          // nullable — total tokens (all types + output)
  inputTokens: integer("input_tokens"),        // nullable — non-cached input tokens
  outputTokens: integer("output_tokens"),      // nullable — output tokens
  cacheReadTokens: integer("cache_read_tokens"),       // nullable — cache_read_input_tokens
  cacheCreationTokens: integer("cache_creation_tokens"), // nullable — cache_creation_input_tokens
  costUsd: real("cost_usd"),                   // nullable — total_cost_usd from claude CLI result event
  workspaceId: text("workspace_id"),   // nullable — set for workspace-scoped messages
  threadId: text("thread_id"),          // nullable — set for workspace-scoped messages
  ...timestamps,
});

// ─── tasks (Hub + Backend) ──────────────────────────────────

export const tasks = sqliteTable("tasks", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull(),
  assignedAgentId: text("assigned_agent_id"),
  createdByAgentId: text("created_by_agent_id"),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  priority: text("priority", { enum: TASK_PRIORITIES })
    .notNull()
    .default("normal"),
  status: text("status", { enum: TASK_STATUSES })
    .notNull()
    .default("queued"),
  failReason: text("fail_reason"),
  retryCount: integer("retry_count").notNull().default(0),
  timeoutMs: integer("timeout_ms").notNull().default(300_000),
  version: integer("version").notNull().default(1),
  result: text("result"), // JSON string, nullable
  ...timestamps,
});

// ─── dead_letter_messages (Hub) ─────────────────────────────

export const deadLetterMessages = sqliteTable("dead_letter_messages", {
  id: text("id").primaryKey(),
  originalMessageId: text("original_message_id").notNull(),
  fromAgentId: text("from_agent_id").notNull(),
  toAgentId: text("to_agent_id"),
  projectId: text("project_id").notNull(),
  type: text("type", { enum: MESSAGE_TYPES }).notNull(),
  payload: text("payload").notNull(), // JSON string
  protocol: text("protocol", { enum: MESSAGE_PROTOCOLS }).notNull(),
  failReason: text("fail_reason").notNull(),
  retryCount: integer("retry_count").notNull().default(0),
  ...createdAtOnly,
});

// ─── seen_message_ids (Hub) ──────────────────────────────────

export const seenMessageIds = sqliteTable("seen_message_ids", {
  messageId: text("message_id").primaryKey(),
  firstSeenAt: text("first_seen_at")
    .notNull()
    .default(sql`(datetime('now'))`),
});

// ─── audit_logs (Hub + Backend) ─────────────────────────────

export const auditLogs = sqliteTable("audit_logs", {
  id: text("id").primaryKey(),
  machineId: text("machine_id").notNull(),
  agentId: text("agent_id"),
  userId: text("user_id"),
  action: text("action").notNull(),
  detail: text("detail"), // JSON string
  source: text("source", { enum: AUDIT_LOG_SOURCES }).notNull(),
  synced: integer("synced", { mode: "boolean" }).notNull().default(false),
  ...createdAtOnly,
});

// ─── workspace_members (Backend only) ───────────────────────

export const workspaceMembers = sqliteTable("workspace_members", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspaces.id),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  role: text("role", { enum: ["owner", "admin", "member", "viewer"] }).notNull(),
  ...createdAtOnly,
});

// ─── queued_relay_messages (Hub) ─────────────────────────────

export const queuedRelayMessages = sqliteTable("queued_relay_messages", {
  id: text("id").primaryKey(),
  targetMachineId: text("target_machine_id").notNull(),
  message: text("message").notNull(),
  queuedAt: text("queued_at")
    .notNull()
    .default(sql`(datetime('now'))`),
  retryCount: integer("retry_count").notNull().default(0),
});
