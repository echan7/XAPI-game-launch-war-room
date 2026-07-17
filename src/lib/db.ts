import Database from "better-sqlite3";
import fs from "fs";
import path from "path";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "war-room.db");

let db: Database.Database | null = null;

function migrate(database: Database.Database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      tweet_id TEXT NOT NULL UNIQUE,
      text TEXT NOT NULL,
      author_id TEXT NOT NULL,
      author_username TEXT NOT NULL,
      author_name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      source TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      category TEXT,
      confidence REAL,
      summary TEXT,
      platform TEXT,
      severity TEXT,
      classifier TEXT,
      classify_attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      metrics_json TEXT,
      content_hash TEXT,
      ingested_at TEXT NOT NULL,
      classified_at TEXT
    );

    CREATE TABLE IF NOT EXISTS incidents (
      id TEXT PRIMARY KEY,
      post_id TEXT NOT NULL,
      tweet_id TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      platform TEXT NOT NULL,
      severity TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      author_username TEXT NOT NULL,
      source TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (post_id) REFERENCES posts(id)
    );

    CREATE TABLE IF NOT EXISTS dlq (
      id TEXT PRIMARY KEY,
      post_id TEXT NOT NULL,
      tweet_id TEXT NOT NULL,
      text TEXT NOT NULL,
      error TEXT NOT NULL,
      attempts INTEGER NOT NULL,
      source TEXT NOT NULL,
      created_at TEXT NOT NULL,
      resolved_at TEXT,
      FOREIGN KEY (post_id) REFERENCES posts(id)
    );

    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS authors (
      author_id TEXT PRIMARY KEY,
      username TEXT,
      name TEXT,
      followers_count INTEGER DEFAULT 0,
      verified INTEGER DEFAULT 0,
      description TEXT,
      is_creator INTEGER DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sentiment_snapshots (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS feedback (
      id TEXT PRIMARY KEY,
      group_id TEXT,
      tweet_id TEXT,
      kind TEXT NOT NULL,
      note TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS accepted_repros (
      fingerprint TEXT PRIMARY KEY,
      group_id TEXT,
      guide_json TEXT NOT NULL,
      accepted_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_posts_status ON posts(status);
    CREATE INDEX IF NOT EXISTS idx_posts_category ON posts(category);
    CREATE INDEX IF NOT EXISTS idx_incidents_severity ON incidents(severity);
    CREATE INDEX IF NOT EXISTS idx_dlq_resolved ON dlq(resolved_at);
    CREATE INDEX IF NOT EXISTS idx_posts_content_hash ON posts(content_hash);
  `);

  // Lightweight migration for DBs created before content_hash
  try {
    const cols = database.prepare("PRAGMA table_info(posts)").all() as {
      name: string;
    }[];
    if (!cols.some((c) => c.name === "content_hash")) {
      database.exec("ALTER TABLE posts ADD COLUMN content_hash TEXT");
      database.exec(
        "CREATE INDEX IF NOT EXISTS idx_posts_content_hash ON posts(content_hash)",
      );
    }
  } catch {
    /* ignore */
  }
}

function ensureContentHashColumn(database: Database.Database) {
  try {
    const cols = database.prepare("PRAGMA table_info(posts)").all() as {
      name: string;
    }[];
    if (!cols.some((c) => c.name === "content_hash")) {
      database.exec("ALTER TABLE posts ADD COLUMN content_hash TEXT");
      database.exec(
        "CREATE INDEX IF NOT EXISTS idx_posts_content_hash ON posts(content_hash)",
      );
    }
  } catch {
    /* ignore */
  }
}

export function getDb(): Database.Database {
  if (db) {
    ensureContentHashColumn(db);
    return db;
  }

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  ensureContentHashColumn(db);
  return db;
}

export function resetDb() {
  const database = getDb();
  database.exec(`
    DELETE FROM dlq;
    DELETE FROM incidents;
    DELETE FROM posts;
    DELETE FROM meta;
    DELETE FROM feedback;
    DELETE FROM sentiment_snapshots;
  `);
}

export function getMeta(key: string): string | null {
  const row = getDb()
    .prepare("SELECT value FROM meta WHERE key = ?")
    .get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

export function setMeta(key: string, value: string) {
  getDb()
    .prepare(
      `INSERT INTO meta (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    )
    .run(key, value);
}
