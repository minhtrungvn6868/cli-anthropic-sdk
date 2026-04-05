import { describe, it, expect } from "vitest";
import {
  users,
  workspaces,
  projects,
  agents,
  messages,
  tasks,
  auditLogs,
  deadLetterMessages,
  seenMessageIds,
} from "../../src/db/schema.js";
import { getTableName } from "drizzle-orm";

describe("DB Schema", () => {
  describe("users table", () => {
    it("should be named 'users'", () => {
      expect(getTableName(users)).toBe("users");
    });
  });

  describe("workspaces table", () => {
    it("should be named 'workspaces'", () => {
      expect(getTableName(workspaces)).toBe("workspaces");
    });
  });

  describe("projects table", () => {
    it("should be named 'projects'", () => {
      expect(getTableName(projects)).toBe("projects");
    });
  });

  describe("agents table", () => {
    it("should be named 'agents'", () => {
      expect(getTableName(agents)).toBe("agents");
    });
  });

  describe("messages table", () => {
    it("should be named 'messages'", () => {
      expect(getTableName(messages)).toBe("messages");
    });
  });

  describe("tasks table", () => {
    it("should be named 'tasks'", () => {
      expect(getTableName(tasks)).toBe("tasks");
    });
  });

  describe("auditLogs table", () => {
    it("should be named 'audit_logs'", () => {
      expect(getTableName(auditLogs)).toBe("audit_logs");
    });
  });

  describe("deadLetterMessages table", () => {
    it("should be named 'dead_letter_messages'", () => {
      expect(getTableName(deadLetterMessages)).toBe("dead_letter_messages");
    });
  });

  describe("seenMessageIds table", () => {
    it("should be named 'seen_message_ids'", () => {
      expect(getTableName(seenMessageIds)).toBe("seen_message_ids");
    });
  });
});
