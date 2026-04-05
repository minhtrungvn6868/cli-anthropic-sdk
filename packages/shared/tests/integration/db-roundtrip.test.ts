import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { eq, sql } from "drizzle-orm";
import { createDb, closeDb, type DbInstance } from "../../src/db/client.js";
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

let db: DbInstance;

beforeEach(() => {
  db = createDb({ mode: "memory" });
});

afterEach(() => {
  closeDb();
});

describe("Full data lifecycle", () => {
  it("creates user → workspace → project → 2 agents → message → task → audit log and reads all back", async () => {
    // User
    await db.insert(users).values({
      id: "u1",
      username: "alice",
      passwordHash: "hash1",
      role: "owner",
      apiKey: "key-alice",
    });

    const [user] = await db.select().from(users).where(eq(users.id, "u1"));
    expect(user.username).toBe("alice");
    expect(user.role).toBe("owner");

    // Workspace
    await db.insert(workspaces).values({
      id: "ws1",
      name: "Main Workspace",
      ownerId: "u1",
    });

    const [ws] = await db.select().from(workspaces).where(eq(workspaces.id, "ws1"));
    expect(ws.name).toBe("Main Workspace");

    // Project
    await db.insert(projects).values({
      id: "proj1",
      workspaceId: "ws1",
      name: "Project Alpha",
      description: "Test project",
    });

    const [proj] = await db.select().from(projects).where(eq(projects.id, "proj1"));
    expect(proj.name).toBe("Project Alpha");

    // Agent 1
    await db.insert(agents).values({
      id: "agent1",
      projectId: "proj1",
      machineId: "machine-1",
      name: "Orchestrator",
      role: "orchestrator",
      adapterType: "api-claude",
      status: "online",
    });

    // Agent 2
    await db.insert(agents).values({
      id: "agent2",
      projectId: "proj1",
      machineId: "machine-1",
      name: "Worker",
      role: "worker",
      adapterType: "api-openai",
      status: "offline",
    });

    const allAgents = await db.select().from(agents).where(eq(agents.projectId, "proj1"));
    expect(allAgents).toHaveLength(2);
    expect(allAgents.map((a) => a.name).sort()).toEqual(["Orchestrator", "Worker"]);

    // Message
    await db.insert(messages).values({
      id: "msg1",
      fromAgentId: "agent1",
      toAgentId: "agent2",
      projectId: "proj1",
      type: "task",
      payload: JSON.stringify({ text: "Do the work" }),
      protocol: "a2a",
      status: "delivered",
    });

    const [msg] = await db.select().from(messages).where(eq(messages.id, "msg1"));
    expect(msg.type).toBe("task");
    expect(JSON.parse(msg.payload)).toEqual({ text: "Do the work" });

    // Task
    await db.insert(tasks).values({
      id: "task1",
      projectId: "proj1",
      assignedAgentId: "agent2",
      createdByAgentId: "agent1",
      title: "Do the work",
      status: "queued",
      priority: "high",
      version: 1,
    });

    const [task] = await db.select().from(tasks).where(eq(tasks.id, "task1"));
    expect(task.title).toBe("Do the work");
    expect(task.version).toBe(1);

    // Audit log
    await db.insert(auditLogs).values({
      id: "log1",
      machineId: "machine-1",
      agentId: "agent1",
      action: "task.created",
      detail: JSON.stringify({ taskId: "task1" }),
      source: "system",
    });

    const [log] = await db.select().from(auditLogs).where(eq(auditLogs.id, "log1"));
    expect(log.action).toBe("task.created");
    expect(JSON.parse(log.detail!)).toEqual({ taskId: "task1" });
  });
});

describe("Optimistic locking", () => {
  it("updates task when version matches and increments version", async () => {
    await db.insert(tasks).values({
      id: "task-opt",
      projectId: "proj1",
      title: "Optimistic task",
      version: 1,
    });

    const result = await db
      .update(tasks)
      .set({ status: "running", version: 2 })
      .where(sql`${tasks.id} = ${"task-opt"} AND ${tasks.version} = ${1}`);

    // better-sqlite3 returns { changes: N }
    expect((result as unknown as { changes: number }).changes).toBe(1);

    const [updated] = await db.select().from(tasks).where(eq(tasks.id, "task-opt"));
    expect(updated.version).toBe(2);
    expect(updated.status).toBe("running");
  });

  it("stale update (wrong version) gets 0 changes", async () => {
    await db.insert(tasks).values({
      id: "task-stale",
      projectId: "proj1",
      title: "Stale task",
      version: 2,
    });

    const result = await db
      .update(tasks)
      .set({ status: "done", version: 3 })
      .where(sql`${tasks.id} = ${"task-stale"} AND ${tasks.version} = ${1}`);

    expect((result as unknown as { changes: number }).changes).toBe(0);

    const [unchanged] = await db.select().from(tasks).where(eq(tasks.id, "task-stale"));
    expect(unchanged.version).toBe(2);
    expect(unchanged.status).toBe("queued");
  });
});

describe("CHECK constraints", () => {
  it("rejects invalid user role", async () => {
    await expect(
      db.insert(users).values({
        id: "u-bad",
        username: "baduser",
        passwordHash: "hash",
        role: "superadmin" as "owner",
        apiKey: "key",
      })
    ).rejects.toThrow();
  });

  it("rejects invalid agent adapter_type", async () => {
    await expect(
      db.insert(agents).values({
        id: "agent-bad",
        projectId: "proj1",
        machineId: "m1",
        name: "Bad agent",
        role: "worker",
        adapterType: "api-unknown" as "api-claude",
      })
    ).rejects.toThrow();
  });

  it("rejects invalid message type", async () => {
    await expect(
      db.insert(messages).values({
        id: "msg-bad",
        fromAgentId: "a1",
        projectId: "proj1",
        type: "unknown" as "chat",
        payload: "{}",
        protocol: "a2a",
      })
    ).rejects.toThrow();
  });

  it("rejects invalid task priority", async () => {
    await expect(
      db.insert(tasks).values({
        id: "task-bad",
        projectId: "proj1",
        title: "Bad priority",
        priority: "urgent" as "low",
      })
    ).rejects.toThrow();
  });

  it("rejects invalid audit log source", async () => {
    await expect(
      db.insert(auditLogs).values({
        id: "log-bad",
        machineId: "m1",
        action: "test",
        source: "slack" as "cli",
      })
    ).rejects.toThrow();
  });
});

describe("JSON fields", () => {
  it("stores and retrieves complex JSON in message payload", async () => {
    const complexPayload = {
      taskId: "t1",
      metadata: { priority: "high", tags: ["a", "b"] },
      nested: { deep: { value: 42 } },
    };

    await db.insert(messages).values({
      id: "msg-json",
      fromAgentId: "agent1",
      projectId: "proj1",
      type: "command",
      payload: JSON.stringify(complexPayload),
      protocol: "internal",
    });

    const [msg] = await db.select().from(messages).where(eq(messages.id, "msg-json"));
    expect(JSON.parse(msg.payload)).toEqual(complexPayload);
  });

  it("stores and retrieves complex JSON in task result", async () => {
    const result = { output: "done", metrics: { duration: 1234, tokens: 500 } };

    await db.insert(tasks).values({
      id: "task-json",
      projectId: "proj1",
      title: "JSON task",
      result: JSON.stringify(result),
    });

    const [task] = await db.select().from(tasks).where(eq(tasks.id, "task-json"));
    expect(JSON.parse(task.result!)).toEqual(result);
  });

  it("stores and retrieves complex JSON in audit log detail", async () => {
    const detail = { before: { status: "queued" }, after: { status: "done" } };

    await db.insert(auditLogs).values({
      id: "log-json",
      machineId: "m1",
      action: "task.updated",
      detail: JSON.stringify(detail),
      source: "cli",
    });

    const [log] = await db.select().from(auditLogs).where(eq(auditLogs.id, "log-json"));
    expect(JSON.parse(log.detail!)).toEqual(detail);
  });
});

describe("Dead letter messages", () => {
  it("inserts and reads back a dead letter message", async () => {
    await db.insert(deadLetterMessages).values({
      id: "dlq-1",
      originalMessageId: "msg-orig-1",
      fromAgentId: "agent-1",
      toAgentId: "agent-2",
      projectId: "proj-1",
      type: "task",
      payload: JSON.stringify({ action: "do-work" }),
      protocol: "a2a",
      failReason: "timeout after 30s",
      retryCount: 5,
    });

    const [dlq] = await db.select().from(deadLetterMessages).where(eq(deadLetterMessages.id, "dlq-1"));
    expect(dlq.originalMessageId).toBe("msg-orig-1");
    expect(dlq.failReason).toBe("timeout after 30s");
    expect(dlq.retryCount).toBe(5);
    expect(JSON.parse(dlq.payload)).toEqual({ action: "do-work" });
  });

  it("allows null toAgentId in dead letter messages", async () => {
    await db.insert(deadLetterMessages).values({
      id: "dlq-2",
      originalMessageId: "msg-orig-2",
      fromAgentId: "agent-1",
      toAgentId: null,
      projectId: "proj-1",
      type: "system",
      payload: JSON.stringify({ broadcast: true }),
      protocol: "internal",
      failReason: "no recipients",
    });

    const [dlq] = await db.select().from(deadLetterMessages).where(eq(deadLetterMessages.id, "dlq-2"));
    expect(dlq.toAgentId).toBeNull();
  });

  it("rejects invalid type in dead letter messages", async () => {
    await expect(
      db.insert(deadLetterMessages).values({
        id: "dlq-bad",
        originalMessageId: "msg-x",
        fromAgentId: "a1",
        projectId: "proj-1",
        type: "invalid" as "chat",
        payload: "{}",
        protocol: "a2a",
        failReason: "error",
      })
    ).rejects.toThrow();
  });
});

describe("Seen message IDs", () => {
  it("inserts and reads back a seen message id", async () => {
    await db.insert(seenMessageIds).values({
      messageId: "msg-dedup-1",
      firstSeenAt: "2026-04-04T00:00:00.000Z",
    });

    const [seen] = await db.select().from(seenMessageIds).where(eq(seenMessageIds.messageId, "msg-dedup-1"));
    expect(seen.messageId).toBe("msg-dedup-1");
    expect(seen.firstSeenAt).toBe("2026-04-04T00:00:00.000Z");
  });

  it("rejects duplicate message IDs (primary key constraint)", async () => {
    await db.insert(seenMessageIds).values({
      messageId: "msg-dup",
      firstSeenAt: "2026-04-04T00:00:00.000Z",
    });

    await expect(
      db.insert(seenMessageIds).values({
        messageId: "msg-dup",
        firstSeenAt: "2026-04-04T01:00:00.000Z",
      })
    ).rejects.toThrow();
  });
});

describe("Nullable fields", () => {
  it("allows null toAgentId for broadcast messages", async () => {
    await db.insert(messages).values({
      id: "msg-broadcast",
      fromAgentId: "agent1",
      toAgentId: null,
      projectId: "proj1",
      type: "system",
      payload: JSON.stringify({ broadcast: true }),
      protocol: "internal",
    });

    const [msg] = await db.select().from(messages).where(eq(messages.id, "msg-broadcast"));
    expect(msg.toAgentId).toBeNull();
  });

  it("allows null assignedAgentId for unassigned tasks", async () => {
    await db.insert(tasks).values({
      id: "task-unassigned",
      projectId: "proj1",
      assignedAgentId: null,
      title: "Unassigned task",
    });

    const [task] = await db.select().from(tasks).where(eq(tasks.id, "task-unassigned"));
    expect(task.assignedAgentId).toBeNull();
  });

  it("allows null agentId and userId in audit logs", async () => {
    await db.insert(auditLogs).values({
      id: "log-system",
      machineId: "m1",
      agentId: null,
      userId: null,
      action: "system.startup",
      source: "system",
    });

    const [log] = await db.select().from(auditLogs).where(eq(auditLogs.id, "log-system"));
    expect(log.agentId).toBeNull();
    expect(log.userId).toBeNull();
  });
});
