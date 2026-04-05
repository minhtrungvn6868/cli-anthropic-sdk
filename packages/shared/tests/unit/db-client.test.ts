import { describe, it, expect, afterEach, vi } from "vitest";
import { createDb, closeDb } from "../../src/db/client.js";
import { users, agents, messages, tasks, auditLogs, deadLetterMessages, seenMessageIds } from "../../src/db/schema.js";

describe("DB Client", () => {
  afterEach(() => {
    closeDb();
  });

  it("should create an in-memory SQLite database", () => {
    const db = createDb({ mode: "memory" });
    expect(db).toBeDefined();
  });

  it("should be able to insert and query users", () => {
    const db = createDb({ mode: "memory" });

    db.insert(users).values({
      id: "test-user-id",
      username: "testuser",
      passwordHash: "hashed",
      role: "owner",
      apiKey: "hashed-key",
    }).run();

    const result = db.select().from(users).all();
    expect(result).toHaveLength(1);
    expect(result[0]!.username).toBe("testuser");
    expect(result[0]!.role).toBe("owner");
  });

  it("should be able to insert and query agents", () => {
    const db = createDb({ mode: "memory" });

    db.insert(agents).values({
      id: "agent-1",
      projectId: "project-1",
      machineId: "machine-1",
      name: "frontend-agent",
      role: "frontend-dev",
      adapterType: "api-claude",
      status: "online",
    }).run();

    const result = db.select().from(agents).all();
    expect(result).toHaveLength(1);
    expect(result[0]!.name).toBe("frontend-agent");
    expect(result[0]!.status).toBe("online");
  });

  it("should be able to insert and query messages", () => {
    const db = createDb({ mode: "memory" });

    db.insert(messages).values({
      id: "msg-1",
      fromAgentId: "agent-1",
      projectId: "project-1",
      type: "chat",
      payload: JSON.stringify({ text: "hello" }),
      protocol: "internal",
      status: "queued",
    }).run();

    const result = db.select().from(messages).all();
    expect(result).toHaveLength(1);
    expect(result[0]!.type).toBe("chat");
  });

  it("should be able to insert and query tasks with all fields", () => {
    const db = createDb({ mode: "memory" });

    db.insert(tasks).values({
      id: "task-1",
      projectId: "project-1",
      assignedAgentId: "agent-1",
      createdByAgentId: "agent-2",
      title: "Fix bug",
      description: "Fix the login bug",
      priority: "high",
      status: "queued",
      timeoutMs: 300000,
    }).run();

    const result = db.select().from(tasks).all();
    expect(result).toHaveLength(1);
    expect(result[0]!.priority).toBe("high");
    expect(result[0]!.version).toBe(1);
    expect(result[0]!.retryCount).toBe(0);
  });

  it("should be able to insert and query audit_logs", () => {
    const db = createDb({ mode: "memory" });

    db.insert(auditLogs).values({
      id: "log-1",
      machineId: "machine-1",
      action: "agent.spawn",
      source: "cli",
      synced: false,
    }).run();

    const result = db.select().from(auditLogs).all();
    expect(result).toHaveLength(1);
    expect(result[0]!.synced).toBe(false);
  });

  it("should create a file-backed SQLite database with WAL mode", async () => {
    const tmpPath = `/tmp/a-team-test-${Date.now()}.db`;
    const db = createDb({ mode: "file", filePath: tmpPath });
    expect(db).toBeDefined();

    // Verify we can insert and query
    db.insert(users).values({
      id: "file-user",
      username: "fileuser",
      passwordHash: "hash",
      role: "owner",
      apiKey: "key",
    }).run();

    const result = db.select().from(users).all();
    expect(result).toHaveLength(1);

    closeDb();

    // Cleanup
    const fs = await import("node:fs");
    for (const suffix of ["", "-wal", "-shm"]) {
      try { fs.unlinkSync(tmpPath + suffix); } catch {}
    }
  });

  it("should use default file path when filePath not provided in file mode", async () => {
    const defaultDbPath = "a-team.db";
    const db = createDb({ mode: "file" });
    expect(db).toBeDefined();
    closeDb();

    const fs = await import("node:fs");
    for (const suffix of ["", "-wal", "-shm"]) {
      try { fs.unlinkSync(defaultDbPath + suffix); } catch {}
    }
  });

  it("should close the database connection", () => {
    createDb({ mode: "memory" });
    expect(() => closeDb()).not.toThrow();
  });

  it("should handle multiple createDb calls (returns same instance)", () => {
    const db1 = createDb({ mode: "memory" });
    const db2 = createDb({ mode: "memory" });
    expect(db1).toBe(db2);
  });

  it("should warn when createDb is called again with a different mode", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    createDb({ mode: "memory" });
    createDb({ mode: "file" }); // different mode — should warn
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("Returning existing instance"));
    warnSpy.mockRestore();
  });

  it("should be able to insert and query dead_letter_messages", () => {
    const db = createDb({ mode: "memory" });

    db.insert(deadLetterMessages).values({
      id: "dlq-1",
      originalMessageId: "msg-1",
      fromAgentId: "agent-1",
      toAgentId: "agent-2",
      projectId: "project-1",
      type: "task",
      payload: JSON.stringify({ text: "failed task" }),
      protocol: "a2a",
      failReason: "timeout",
      retryCount: 3,
    }).run();

    const result = db.select().from(deadLetterMessages).all();
    expect(result).toHaveLength(1);
    expect(result[0]!.failReason).toBe("timeout");
    expect(result[0]!.retryCount).toBe(3);
    expect(result[0]!.originalMessageId).toBe("msg-1");
  });

  it("should be able to insert and query seen_message_ids", () => {
    const db = createDb({ mode: "memory" });

    db.insert(seenMessageIds).values({
      messageId: "msg-abc",
      firstSeenAt: "2026-04-04T00:00:00.000Z",
    }).run();

    const result = db.select().from(seenMessageIds).all();
    expect(result).toHaveLength(1);
    expect(result[0]!.messageId).toBe("msg-abc");
    expect(result[0]!.firstSeenAt).toBe("2026-04-04T00:00:00.000Z");
  });
});
