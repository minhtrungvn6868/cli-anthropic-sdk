import { describe, it, expect } from "vitest";
import {
  AgentSchema,
  MessageSchema,
  TaskSchema,
  AuditLogSchema,
  UserSchema,
  WorkspaceSchema,
  ProjectSchema,
  DeadLetterMessageSchema,
  SeenMessageIdSchema,
  DataClassificationSchema,
  type Agent,
  type Message,
  type Task,
} from "../../src/types/index.js";

describe("Zod Schemas", () => {
  describe("UserSchema", () => {
    it("should validate a valid user", () => {
      const result = UserSchema.safeParse({
        id: "user-1",
        username: "alice",
        role: "owner",
      });
      expect(result.success).toBe(true);
    });

    it("should reject invalid role", () => {
      const result = UserSchema.safeParse({
        id: "user-1",
        username: "alice",
        role: "superadmin",
      });
      expect(result.success).toBe(false);
    });

    it("should reject missing username", () => {
      const result = UserSchema.safeParse({
        id: "user-1",
        role: "owner",
      });
      expect(result.success).toBe(false);
    });
  });

  describe("WorkspaceSchema", () => {
    it("should validate a valid workspace", () => {
      const result = WorkspaceSchema.safeParse({
        id: "ws-1",
        name: "My Workspace",
        ownerId: "user-1",
      });
      expect(result.success).toBe(true);
    });
  });

  describe("ProjectSchema", () => {
    it("should validate a valid project", () => {
      const result = ProjectSchema.safeParse({
        id: "proj-1",
        workspaceId: "ws-1",
        name: "My Project",
      });
      expect(result.success).toBe(true);
    });

    it("should allow optional description", () => {
      const result = ProjectSchema.safeParse({
        id: "proj-1",
        workspaceId: "ws-1",
        name: "My Project",
        description: "A cool project",
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.description).toBe("A cool project");
      }
    });
  });

  describe("AgentSchema", () => {
    it("should validate a valid agent", () => {
      const result = AgentSchema.safeParse({
        id: "agent-1",
        projectId: "project-1",
        machineId: "machine-1",
        name: "frontend-dev",
        role: "frontend-dev",
        adapterType: "api-claude",
        status: "online",
      });
      expect(result.success).toBe(true);
    });

    it("should reject invalid adapter type", () => {
      const result = AgentSchema.safeParse({
        id: "agent-1",
        projectId: "project-1",
        machineId: "machine-1",
        name: "test",
        role: "dev",
        adapterType: "invalid-adapter",
        status: "online",
      });
      expect(result.success).toBe(false);
    });

    it("should reject invalid status", () => {
      const result = AgentSchema.safeParse({
        id: "agent-1",
        projectId: "project-1",
        machineId: "machine-1",
        name: "test",
        role: "dev",
        adapterType: "api-claude",
        status: "sleeping",
      });
      expect(result.success).toBe(false);
    });

    it("should allow optional fields", () => {
      const result = AgentSchema.safeParse({
        id: "agent-1",
        projectId: "project-1",
        machineId: "machine-1",
        name: "test",
        role: "dev",
        adapterType: "api-claude",
        status: "online",
        folderPath: "/home/user/project",
        a2aEndpoint: "http://localhost:3001/a2a",
        mcpEndpoint: "http://localhost:3001/mcp",
      });
      expect(result.success).toBe(true);
    });
  });

  describe("MessageSchema", () => {
    it("should validate a valid message", () => {
      const result = MessageSchema.safeParse({
        id: "msg-1",
        fromAgentId: "agent-1",
        projectId: "project-1",
        type: "chat",
        payload: { text: "Hello" },
        protocol: "internal",
        status: "queued",
      });
      expect(result.success).toBe(true);
    });

    it("should allow null toAgentId (broadcast)", () => {
      const result = MessageSchema.safeParse({
        id: "msg-1",
        fromAgentId: "agent-1",
        toAgentId: null,
        projectId: "project-1",
        type: "chat",
        payload: { text: "broadcast" },
        protocol: "internal",
        status: "queued",
      });
      expect(result.success).toBe(true);
    });

    it("should reject invalid message type", () => {
      const result = MessageSchema.safeParse({
        id: "msg-1",
        fromAgentId: "agent-1",
        projectId: "project-1",
        type: "invalid",
        payload: {},
        protocol: "internal",
        status: "queued",
      });
      expect(result.success).toBe(false);
    });
  });

  describe("TaskSchema", () => {
    it("should validate a valid task", () => {
      const result = TaskSchema.safeParse({
        id: "task-1",
        projectId: "project-1",
        title: "Fix bug",
        status: "queued",
      });
      expect(result.success).toBe(true);
    });

    it("should apply defaults", () => {
      const result = TaskSchema.safeParse({
        id: "task-1",
        projectId: "project-1",
        title: "Fix bug",
        status: "queued",
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.priority).toBe("normal");
        expect(result.data.retryCount).toBe(0);
        expect(result.data.timeoutMs).toBe(300000);
        expect(result.data.version).toBe(1);
      }
    });

    it("should reject invalid priority", () => {
      const result = TaskSchema.safeParse({
        id: "task-1",
        projectId: "project-1",
        title: "Fix",
        status: "queued",
        priority: "urgent",
      });
      expect(result.success).toBe(false);
    });

    it("should reject invalid status", () => {
      const result = TaskSchema.safeParse({
        id: "task-1",
        projectId: "project-1",
        title: "Fix",
        status: "paused",
      });
      expect(result.success).toBe(false);
    });
  });

  describe("AuditLogSchema", () => {
    it("should validate a valid audit log", () => {
      const result = AuditLogSchema.safeParse({
        id: "log-1",
        machineId: "machine-1",
        action: "agent.spawn",
        source: "cli",
      });
      expect(result.success).toBe(true);
    });

    it("should allow optional fields", () => {
      const result = AuditLogSchema.safeParse({
        id: "log-1",
        machineId: "machine-1",
        agentId: "agent-1",
        userId: "user-1",
        action: "message.send",
        detail: { messageId: "msg-1" },
        source: "web",
        synced: true,
      });
      expect(result.success).toBe(true);
    });

    it("should reject invalid source", () => {
      const result = AuditLogSchema.safeParse({
        id: "log-1",
        machineId: "machine-1",
        action: "test",
        source: "api",
      });
      expect(result.success).toBe(false);
    });
  });

  describe("DeadLetterMessageSchema", () => {
    it("should validate a valid dead letter message", () => {
      const result = DeadLetterMessageSchema.safeParse({
        id: "dlq-1",
        originalMessageId: "msg-1",
        fromAgentId: "agent-1",
        projectId: "project-1",
        type: "task",
        payload: { text: "hello" },
        protocol: "a2a",
        failReason: "timeout",
        retryCount: 2,
      });
      expect(result.success).toBe(true);
    });

    it("should allow null toAgentId", () => {
      const result = DeadLetterMessageSchema.safeParse({
        id: "dlq-2",
        originalMessageId: "msg-2",
        fromAgentId: "agent-1",
        toAgentId: null,
        projectId: "project-1",
        type: "chat",
        payload: {},
        protocol: "internal",
        failReason: "agent offline",
      });
      expect(result.success).toBe(true);
    });

    it("should reject missing failReason", () => {
      const result = DeadLetterMessageSchema.safeParse({
        id: "dlq-3",
        originalMessageId: "msg-3",
        fromAgentId: "agent-1",
        projectId: "project-1",
        type: "chat",
        payload: {},
        protocol: "internal",
      });
      expect(result.success).toBe(false);
    });

    it("should apply default retryCount of 0", () => {
      const result = DeadLetterMessageSchema.safeParse({
        id: "dlq-4",
        originalMessageId: "msg-4",
        fromAgentId: "agent-1",
        projectId: "project-1",
        type: "chat",
        payload: {},
        protocol: "internal",
        failReason: "error",
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.retryCount).toBe(0);
      }
    });
  });

  describe("SeenMessageIdSchema", () => {
    it("should validate a valid seen message id", () => {
      const result = SeenMessageIdSchema.safeParse({
        messageId: "msg-1",
        firstSeenAt: "2026-04-04T00:00:00.000Z",
      });
      expect(result.success).toBe(true);
    });

    it("should reject missing messageId", () => {
      const result = SeenMessageIdSchema.safeParse({
        firstSeenAt: "2026-04-04T00:00:00.000Z",
      });
      expect(result.success).toBe(false);
    });

    it("should reject invalid datetime", () => {
      const result = SeenMessageIdSchema.safeParse({
        messageId: "msg-1",
        firstSeenAt: "not-a-date",
      });
      expect(result.success).toBe(false);
    });
  });

  describe("DataClassificationSchema", () => {
    it("should accept all valid classifications", () => {
      for (const level of ["secret", "private", "internal", "public"]) {
        expect(DataClassificationSchema.safeParse(level).success).toBe(true);
      }
    });

    it("should reject invalid classification", () => {
      expect(DataClassificationSchema.safeParse("confidential").success).toBe(false);
    });
  });
});
