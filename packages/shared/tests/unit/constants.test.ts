import { describe, it, expect } from "vitest";
import {
  DEFAULT_HUB_PORT,
  HEARTBEAT_INTERVAL_MS,
  AGENT_OFFLINE_TIMEOUT_MS,
  MAX_AGENTS_PER_PROJECT,
  TASK_DEFAULT_TIMEOUT_MS,
  TASK_MAX_RETRIES,
  MESSAGE_QUEUE_MAX_SIZE,
  COMMAND_TIMEOUT_MS,
  ADAPTER_TYPES,
  USER_ROLES,
  AGENT_STATUSES,
  MESSAGE_TYPES,
  MESSAGE_PROTOCOLS,
  MESSAGE_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  AUDIT_LOG_SOURCES,
  DATA_CLASSIFICATIONS,
  DLQ_MAX_SIZE,
  DEDUP_WINDOW_DAYS,
  MESSAGE_QUEUE_WARNING_THRESHOLD,
  DLQ_RETRY_DELAYS,
} from "../../src/constants.js";

describe("Constants", () => {
  describe("Numeric constants", () => {
    it("should have correct DEFAULT_HUB_PORT", () => {
      expect(DEFAULT_HUB_PORT).toBe(3100);
    });

    it("should have correct HEARTBEAT_INTERVAL_MS", () => {
      expect(HEARTBEAT_INTERVAL_MS).toBe(30_000);
    });

    it("should have correct AGENT_OFFLINE_TIMEOUT_MS", () => {
      expect(AGENT_OFFLINE_TIMEOUT_MS).toBe(90_000);
    });

    it("should have correct MAX_AGENTS_PER_PROJECT", () => {
      expect(MAX_AGENTS_PER_PROJECT).toBe(20);
    });

    it("should have correct TASK_DEFAULT_TIMEOUT_MS", () => {
      expect(TASK_DEFAULT_TIMEOUT_MS).toBe(300_000);
    });

    it("should have correct TASK_MAX_RETRIES", () => {
      expect(TASK_MAX_RETRIES).toBe(3);
    });

    it("should have correct MESSAGE_QUEUE_MAX_SIZE", () => {
      expect(MESSAGE_QUEUE_MAX_SIZE).toBe(10_000);
    });

    it("should have correct COMMAND_TIMEOUT_MS", () => {
      expect(COMMAND_TIMEOUT_MS).toBe(30_000);
    });
  });

  describe("Enum arrays", () => {
    it("should have correct ADAPTER_TYPES", () => {
      expect(ADAPTER_TYPES).toEqual([
        "api-claude",
        "api-openai",
        "terminal-gemini",
        "terminal-codex",
        "terminal-custom",
      ]);
    });

    it("should have correct USER_ROLES", () => {
      expect(USER_ROLES).toEqual(["owner", "admin", "member", "viewer"]);
    });

    it("should have correct AGENT_STATUSES", () => {
      expect(AGENT_STATUSES).toEqual(["online", "offline", "busy"]);
    });

    it("should have correct MESSAGE_TYPES", () => {
      expect(MESSAGE_TYPES).toEqual(["chat", "task", "command", "result", "system"]);
    });

    it("should have correct MESSAGE_PROTOCOLS", () => {
      expect(MESSAGE_PROTOCOLS).toEqual(["a2a", "mcp", "internal"]);
    });

    it("should have correct MESSAGE_STATUSES", () => {
      expect(MESSAGE_STATUSES).toEqual(["queued", "sent", "delivered", "failed"]);
    });

    it("should have correct TASK_PRIORITIES", () => {
      expect(TASK_PRIORITIES).toEqual(["low", "normal", "high", "critical"]);
    });

    it("should have correct TASK_STATUSES", () => {
      expect(TASK_STATUSES).toEqual(["queued", "assigned", "running", "done", "failed", "cancelled"]);
    });

    it("should have correct AUDIT_LOG_SOURCES", () => {
      expect(AUDIT_LOG_SOURCES).toEqual(["cli", "web", "telegram", "system"]);
    });

    it("should have correct DATA_CLASSIFICATIONS", () => {
      expect(DATA_CLASSIFICATIONS).toEqual(["secret", "private", "internal", "public"]);
    });

    it("should have correct DLQ_RETRY_DELAYS", () => {
      expect(DLQ_RETRY_DELAYS).toEqual([1_000, 2_000, 4_000, 8_000, 16_000]);
    });
  });

  describe("DLQ / Dedup constants", () => {
    it("should have correct DLQ_MAX_SIZE", () => {
      expect(DLQ_MAX_SIZE).toBe(1_000);
    });

    it("should have correct DEDUP_WINDOW_DAYS", () => {
      expect(DEDUP_WINDOW_DAYS).toBe(7);
    });

    it("should have correct MESSAGE_QUEUE_WARNING_THRESHOLD", () => {
      expect(MESSAGE_QUEUE_WARNING_THRESHOLD).toBe(8_000);
    });
  });
});
