import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type DbInstance = BetterSQLite3Database<any>;

export interface CreateDbOptions {
  /** "memory" for in-memory DB (tests), "file" for file-backed DB */
  mode: "memory" | "file";
  /** File path — required when mode is "file" */
  filePath?: string;
}

let db: DbInstance | null = null;
let sqlite: Database.Database | null = null;
let currentMode: "memory" | "file" | null = null;

/**
 * Creates (or returns the existing) Drizzle ORM database instance.
 *
 * Uses SQLite via better-sqlite3. In-memory mode for tests, file-backed for production.
 * The database tables are automatically created from the schema on first connection.
 *
 * @param options - Database configuration
 * @returns Drizzle ORM database instance
 */
export function createDb(options: CreateDbOptions): DbInstance {
  if (db) {
    if (currentMode !== options.mode) {
      console.warn(
        `[createDb] Singleton already initialized with mode="${currentMode}", ` +
          `but called again with mode="${options.mode}". Returning existing instance.`,
      );
    }
    return db;
  }

  const dbPath = options.mode === "memory" ? ":memory:" : (options.filePath ?? "a-team.db");

  sqlite = new Database(dbPath);

  // Enable WAL mode for better concurrent read performance (file mode only)
  if (options.mode === "file") {
    sqlite.pragma("journal_mode = WAL");
  }

  // Enable foreign keys
  sqlite.pragma("foreign_keys = ON");

  db = drizzle(sqlite, { schema });
  currentMode = options.mode;

  // Auto-create tables from schema (push style — for development/Hub auto-migration)
  createTables(sqlite);
  // Apply incremental migrations for columns added after initial schema
  migrateSchema(sqlite);

  return db;
}

/**
 * Closes the database connection and resets the singleton.
 */
export function closeDb(): void {
  if (sqlite) {
    sqlite.close();
    sqlite = null;
    db = null;
    currentMode = null;
  }
}

/**
 * Adds columns that were introduced after the initial schema.
 * ALTER TABLE IF NOT EXISTS is not supported in older SQLite — use try/catch per column.
 */
function migrateSchema(connection: Database.Database): void {
  const migrations = [
    `ALTER TABLE messages ADD COLUMN token_count INTEGER`,
    `ALTER TABLE messages ADD COLUMN workspace_id TEXT`,
    `ALTER TABLE messages ADD COLUMN thread_id TEXT`,
    `ALTER TABLE messages ADD COLUMN cost_usd REAL`,
    `ALTER TABLE messages ADD COLUMN input_tokens INTEGER`,
    `ALTER TABLE messages ADD COLUMN output_tokens INTEGER`,
    `ALTER TABLE messages ADD COLUMN cache_read_tokens INTEGER`,
    `ALTER TABLE messages ADD COLUMN cache_creation_tokens INTEGER`,
  ]
  for (const sql of migrations) {
    try { connection.exec(sql) } catch { /* column already exists — ignore */ }
  }
}

/**
 * Creates all tables from the schema using raw SQL.
 * WARNING: This DDL must stay in sync with schema.ts.
 * Any column added/modified in schema.ts MUST be reflected here.
 * TODO: Replace with drizzle-kit push in Phase 2.
 */
function createTables(connection: Database.Database): void {
  connection.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('owner', 'admin', 'member', 'viewer')),
      api_key TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      owner_id TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id),
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      machine_id TEXT NOT NULL,
      name TEXT NOT NULL,
      folder_path TEXT,
      role TEXT NOT NULL,
      adapter_type TEXT NOT NULL CHECK(adapter_type IN ('api-claude', 'api-openai', 'terminal-gemini', 'terminal-codex', 'terminal-custom')),
      adapter_config TEXT,
      a2a_endpoint TEXT,
      mcp_endpoint TEXT,
      agent_secret_hash TEXT,
      status TEXT NOT NULL DEFAULT 'offline' CHECK(status IN ('online', 'offline', 'busy')),
      last_seen TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      from_agent_id TEXT NOT NULL,
      to_agent_id TEXT,
      project_id TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('chat', 'task', 'command', 'result', 'system')),
      payload TEXT NOT NULL,
      protocol TEXT NOT NULL CHECK(protocol IN ('a2a', 'mcp', 'internal')),
      status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued', 'sent', 'delivered', 'failed')),
      delivered_at TEXT,
      token_count INTEGER,
      workspace_id TEXT,
      thread_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      assigned_agent_id TEXT,
      created_by_agent_id TEXT,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('low', 'normal', 'high', 'critical')),
      status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued', 'assigned', 'running', 'done', 'failed', 'cancelled')),
      fail_reason TEXT,
      retry_count INTEGER NOT NULL DEFAULT 0,
      timeout_ms INTEGER NOT NULL DEFAULT 300000,
      version INTEGER NOT NULL DEFAULT 1,
      result TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS dead_letter_messages (
      id TEXT PRIMARY KEY,
      original_message_id TEXT NOT NULL,
      from_agent_id TEXT NOT NULL,
      to_agent_id TEXT,
      project_id TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('chat', 'task', 'command', 'result', 'system')),
      payload TEXT NOT NULL,
      protocol TEXT NOT NULL CHECK(protocol IN ('a2a', 'mcp', 'internal')),
      fail_reason TEXT NOT NULL,
      retry_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS seen_message_ids (
      message_id TEXT PRIMARY KEY,
      first_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      machine_id TEXT NOT NULL,
      agent_id TEXT,
      user_id TEXT,
      action TEXT NOT NULL,
      detail TEXT,
      source TEXT NOT NULL CHECK(source IN ('cli', 'web', 'telegram', 'system')),
      synced INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS workspace_members (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id),
      user_id TEXT NOT NULL REFERENCES users(id),
      role TEXT NOT NULL CHECK(role IN ('owner', 'admin', 'member', 'viewer')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}
