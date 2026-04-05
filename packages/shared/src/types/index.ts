import { z } from "zod";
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
  DATA_CLASSIFICATIONS,
  WORKSPACE_MESSAGE_SCOPES,
  WORKSPACE_PARTICIPANT_ROLES,
  WORKSPACE_SESSION_STATUSES,
} from "../constants.js";

// ─── User ───────────────────────────────────────────────────

export const UserSchema = z.object({
  id: z.string().min(1),
  username: z.string().min(1),
  role: z.enum(USER_ROLES),
});

export type User = z.infer<typeof UserSchema>;

// ─── Workspace ──────────────────────────────────────────────

export const WorkspaceSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  ownerId: z.string().min(1),
});

export type Workspace = z.infer<typeof WorkspaceSchema>;

// ─── Project ────────────────────────────────────────────────

export const ProjectSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
});

export type Project = z.infer<typeof ProjectSchema>;

// ─── Agent ──────────────────────────────────────────────────

export const AgentSchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  machineId: z.string().min(1),
  name: z.string().min(1),
  role: z.string().min(1),
  adapterType: z.enum(ADAPTER_TYPES),
  status: z.enum(AGENT_STATUSES),
  folderPath: z.string().optional(),
  adapterConfig: z.record(z.unknown()).optional(),
  a2aEndpoint: z.string().url().optional(),
  mcpEndpoint: z.string().url().optional(),
  lastSeen: z.string().datetime().optional(),
});

export type Agent = z.infer<typeof AgentSchema>;

// ─── Message ────────────────────────────────────────────────

export const MessageSchema = z.object({
  id: z.string().min(1),
  fromAgentId: z.string().min(1),
  toAgentId: z.string().min(1).nullable().optional(),
  projectId: z.string().min(1),
  type: z.enum(MESSAGE_TYPES),
  payload: z.record(z.unknown()),
  protocol: z.enum(MESSAGE_PROTOCOLS),
  status: z.enum(MESSAGE_STATUSES),
  deliveredAt: z.string().datetime().optional(),
});

export type Message = z.infer<typeof MessageSchema>;

// ─── Task ───────────────────────────────────────────────────

export const TaskSchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  assignedAgentId: z.string().min(1).nullable().optional(),
  createdByAgentId: z.string().min(1).nullable().optional(),
  title: z.string().min(1),
  description: z.string().optional().default(""),
  priority: z.enum(TASK_PRIORITIES).default("normal"),
  status: z.enum(TASK_STATUSES),
  failReason: z.string().nullable().optional(),
  retryCount: z.number().int().min(0).default(0),
  timeoutMs: z.number().int().positive().default(300_000),
  version: z.number().int().positive().default(1),
  result: z.record(z.unknown()).nullable().optional(),
});

export type Task = z.infer<typeof TaskSchema>;

// ─── Audit Log ──────────────────────────────────────────────

export const AuditLogSchema = z.object({
  id: z.string().min(1),
  machineId: z.string().min(1),
  agentId: z.string().min(1).nullable().optional(),
  userId: z.string().min(1).nullable().optional(),
  action: z.string().min(1),
  detail: z.record(z.unknown()).optional(),
  source: z.enum(AUDIT_LOG_SOURCES),
  synced: z.boolean().optional().default(false),
});

export type AuditLog = z.infer<typeof AuditLogSchema>;

// ─── Dead Letter Message ─────────────────────────────────────

export const DeadLetterMessageSchema = z.object({
  id: z.string().min(1),
  originalMessageId: z.string().min(1),
  fromAgentId: z.string().min(1),
  toAgentId: z.string().min(1).nullable().optional(),
  projectId: z.string().min(1),
  type: z.enum(MESSAGE_TYPES),
  payload: z.record(z.unknown()),
  protocol: z.enum(MESSAGE_PROTOCOLS),
  failReason: z.string().min(1),
  retryCount: z.number().int().min(0).default(0),
});

export type DeadLetterMessage = z.infer<typeof DeadLetterMessageSchema>;

// ─── Seen Message ID ────────────────────────────────────────

export const SeenMessageIdSchema = z.object({
  messageId: z.string().min(1),
  firstSeenAt: z.string().datetime(),
});

export type SeenMessageId = z.infer<typeof SeenMessageIdSchema>;

// ─── Data Classification ────────────────────────────────────

export const DataClassificationSchema = z.enum(DATA_CLASSIFICATIONS);

export type DataClassification = z.infer<typeof DataClassificationSchema>;

// ─── Hub Workspace (in-memory, hub-only) ────────────────────

export const WorkspaceMessageScopeSchema = z.enum(WORKSPACE_MESSAGE_SCOPES);
export type WorkspaceMessageScope = typeof WORKSPACE_MESSAGE_SCOPES[number];

export const WorkspaceMemberSchema = z.object({
  participantId: z.string().min(1),
  role: z.enum(WORKSPACE_PARTICIPANT_ROLES),
  status: z.enum(AGENT_STATUSES),
  joinedAt: z.string().datetime(),
  currentSessionId: z.string().optional(),   // which workspace session agent is tracking
  conversationId: z.string().optional(),     // agent's own LLM conversation context ID
});
export type WorkspaceMember = z.infer<typeof WorkspaceMemberSchema>;

export const WorkspaceSessionSchema = z.object({
  id: z.string().min(1),                     // "session-<uuid>"
  workspaceId: z.string().min(1),
  name: z.string().optional(),
  threadId: z.string().min(1),              // same as id (1:1)
  createdAt: z.string().datetime(),
  status: z.enum(WORKSPACE_SESSION_STATUSES),
});
export type WorkspaceSession = z.infer<typeof WorkspaceSessionSchema>;

export const AgentConversationEntrySchema = z.object({
  ts: z.string().datetime(),
  role: z.enum(["user", "assistant", "system"]),
  content: z.string(),
  workspaceId: z.string().optional(),
  sessionId: z.string().optional(),
});
export type AgentConversationEntry = z.infer<typeof AgentConversationEntrySchema>;

export const HubWorkspaceSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  createdAt: z.string().datetime(),
});
export type HubWorkspace = z.infer<typeof HubWorkspaceSchema>;

export const WorkspaceThreadEntrySchema = z.object({
  ts: z.string().datetime(),
  workspaceId: z.string().min(1),
  threadId: z.string().min(1),
  fromId: z.string().min(1),
  toId: z.string().min(1).optional(),       // present for agent_dm
  scope: WorkspaceMessageScopeSchema,
  content: z.string(),
  messageId: z.string().min(1),
  mentions: z.array(z.string()).optional(),
});
export type WorkspaceThreadEntry = z.infer<typeof WorkspaceThreadEntrySchema>;

// Zod schema for POST /workspaces/:id/messages body
export const WorkspaceSendSchema = z.object({
  content: z.string().min(1),
  scope: WorkspaceMessageScopeSchema,
  toId: z.string().min(1).optional(),
  threadId: z.string().min(1).optional(),
  mentions: z.array(z.string()).optional(),
}).refine(
  (data) => data.scope !== "agent_dm" || !!data.toId,
  { message: "toId is required for agent_dm scope", path: ["toId"] }
);
export type WorkspaceSend = z.infer<typeof WorkspaceSendSchema>;
