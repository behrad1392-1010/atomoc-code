// db.js — دیتابیس محلی SQLite یا Postgres رایگان (Neon)
// اگر DATABASE_URL ست شود از Postgres استفاده میشود، وگرنه همان SQLite محلی.
require("dotenv").config();
const fs = require("fs");
const path = require("path");

const driver = process.env.DATABASE_URL ? "postgres" : "sqlite";
let sqliteDb = null;
let pool = null;

const SQLITE_SCHEMA = `
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS contests (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    title       TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    code_block  TEXT NOT NULL DEFAULT '',
    difficulty  TEXT NOT NULL DEFAULT 'متوسط',
    tags        TEXT NOT NULL DEFAULT '',
    deadline    TEXT,
    active      INTEGER NOT NULL DEFAULT 1,
    created_at  TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS contest_files (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    contest_id    INTEGER NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
    original_name TEXT NOT NULL,
    stored_name   TEXT NOT NULL,
    size          INTEGER NOT NULL,
    mime          TEXT,
    created_at    TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS submissions (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    contest_id      INTEGER NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
    participant_name TEXT NOT NULL,
    school_name    TEXT NOT NULL DEFAULT '',
    grade          TEXT NOT NULL DEFAULT '',
    explanation     TEXT NOT NULL DEFAULT '',
    original_name   TEXT,
    stored_name     TEXT,
    mime            TEXT,
    size            INTEGER,
    reviewed        INTEGER NOT NULL DEFAULT 0,
    ai_used         INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL,
    viewer_hash     TEXT,
    user_id         INTEGER,
    score           INTEGER,
    feedback        TEXT,
    graded_by       TEXT,
    code            TEXT
  );

  CREATE TABLE IF NOT EXISTS weekly_rankings (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    week_start TEXT NOT NULL,
    rank       INTEGER NOT NULL CHECK(rank >= 1 AND rank <= 3),
    name       TEXT NOT NULL,
    note       TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    UNIQUE(week_start, rank)
  );

  CREATE TABLE IF NOT EXISTS weekly_ranking_meta (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    week_start    TEXT NOT NULL UNIQUE,
    contest_id    INTEGER,
    contest_title TEXT NOT NULL DEFAULT '',
    updated_at    TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name   TEXT NOT NULL,
    school      TEXT NOT NULL,
    grade       TEXT NOT NULL,
    mobile      TEXT,
    password_hash TEXT NOT NULL,
    created_at  TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS announcements (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    title      TEXT NOT NULL DEFAULT '',
    body       TEXT NOT NULL,
    active     INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS courses (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    title       TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    category    TEXT NOT NULL DEFAULT 'general',
    emoji       TEXT NOT NULL DEFAULT '📚',
    image       TEXT,
    active      INTEGER NOT NULL DEFAULT 1,
    created_at  TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS lessons (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    course_id  INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    title      TEXT NOT NULL,
    content    TEXT NOT NULL DEFAULT '',
    poster     TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    active     INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS contact_messages (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    contact    TEXT NOT NULL DEFAULT '',
    subject    TEXT NOT NULL DEFAULT '',
    body       TEXT NOT NULL,
    is_read    INTEGER NOT NULL DEFAULT 0,
    user_id    INTEGER,
    reply      TEXT NOT NULL DEFAULT '',
    replied_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_contests_active ON contests(active);
  CREATE INDEX IF NOT EXISTS idx_submissions_contest ON submissions(contest_id);
  CREATE INDEX IF NOT EXISTS idx_submissions_viewer ON submissions(viewer_hash);
  CREATE INDEX IF NOT EXISTS idx_submissions_user ON submissions(user_id);
  CREATE INDEX IF NOT EXISTS idx_weekly_rankings_week ON weekly_rankings(week_start);
  CREATE INDEX IF NOT EXISTS idx_announcements_active ON announcements(active);
`;

const POSTGRES_SCHEMA = `
  CREATE TABLE IF NOT EXISTS contests (
    id          BIGSERIAL PRIMARY KEY,
    title       TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    code_block  TEXT NOT NULL DEFAULT '',
    difficulty  TEXT NOT NULL DEFAULT 'متوسط',
    tags        TEXT NOT NULL DEFAULT '',
    deadline    TEXT,
    active      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS contest_files (
    id            BIGSERIAL PRIMARY KEY,
    contest_id    BIGINT NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
    original_name TEXT NOT NULL,
    stored_name   TEXT NOT NULL,
    size          BIGINT NOT NULL,
    mime          TEXT,
    created_at    TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS submissions (
    id              BIGSERIAL PRIMARY KEY,
    contest_id      BIGINT NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
    participant_name TEXT NOT NULL,
    explanation     TEXT NOT NULL DEFAULT '',
    original_name   TEXT,
    stored_name     TEXT,
    mime            TEXT,
    size            BIGINT,
    reviewed        BOOLEAN NOT NULL DEFAULT FALSE,
    ai_used         BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TEXT NOT NULL,
    viewer_hash     TEXT,
    user_id         BIGINT,
    score           INTEGER,
    feedback        TEXT,
    graded_by       TEXT,
    code            TEXT
  );

  -- وقتی Cloudflare R2 استفاده نشود، فایلهای آپلودی مستقیم داخل همان دیتابیس ذخیره میشوند
  CREATE TABLE IF NOT EXISTS stored_files (
    id          BIGSERIAL PRIMARY KEY,
    key         TEXT NOT NULL UNIQUE,
    data        BYTEA NOT NULL,
    mime        TEXT,
    created_at  TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS weekly_rankings (
    id         BIGSERIAL PRIMARY KEY,
    week_start TEXT NOT NULL,
    rank       INTEGER NOT NULL CHECK(rank >= 1 AND rank <= 3),
    name       TEXT NOT NULL,
    note       TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    UNIQUE(week_start, rank)
  );

  CREATE TABLE IF NOT EXISTS weekly_ranking_meta (
    id            BIGSERIAL PRIMARY KEY,
    week_start    TEXT NOT NULL UNIQUE,
    contest_id    BIGINT,
    contest_title TEXT NOT NULL DEFAULT '',
    updated_at    TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    id          BIGSERIAL PRIMARY KEY,
    full_name   TEXT NOT NULL,
    school      TEXT NOT NULL,
    grade       TEXT NOT NULL,
    mobile      TEXT,
    password_hash TEXT NOT NULL,
    created_at  TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS announcements (
    id         BIGSERIAL PRIMARY KEY,
    title      TEXT NOT NULL DEFAULT '',
    body       TEXT NOT NULL,
    active     BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS courses (
    id          BIGSERIAL PRIMARY KEY,
    title       TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    category    TEXT NOT NULL DEFAULT 'general',
    emoji       TEXT NOT NULL DEFAULT '📚',
    image       TEXT,
    active      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS lessons (
    id         BIGSERIAL PRIMARY KEY,
    course_id  BIGINT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    title      TEXT NOT NULL,
    content    TEXT NOT NULL DEFAULT '',
    poster     TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    active     BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS contact_messages (
    id         BIGSERIAL PRIMARY KEY,
    name       TEXT NOT NULL,
    contact    TEXT NOT NULL DEFAULT '',
    subject    TEXT NOT NULL DEFAULT '',
    body       TEXT NOT NULL,
    is_read    BOOLEAN NOT NULL DEFAULT FALSE,
    user_id    BIGINT,
    reply      TEXT NOT NULL DEFAULT '',
    replied_at TEXT,
    created_at TEXT NOT NULL
  );

  ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS user_id BIGINT;
  ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS reply TEXT NOT NULL DEFAULT '';
  ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS replied_at TEXT;

  ALTER TABLE submissions ADD COLUMN IF NOT EXISTS viewer_hash TEXT;
  ALTER TABLE submissions ADD COLUMN IF NOT EXISTS ai_used BOOLEAN NOT NULL DEFAULT FALSE;
  ALTER TABLE submissions ADD COLUMN IF NOT EXISTS school_name TEXT NOT NULL DEFAULT '';
  ALTER TABLE submissions ADD COLUMN IF NOT EXISTS grade TEXT NOT NULL DEFAULT '';
  ALTER TABLE submissions ADD COLUMN IF NOT EXISTS user_id BIGINT;
  ALTER TABLE submissions ADD COLUMN IF NOT EXISTS score INTEGER;
  ALTER TABLE submissions ADD COLUMN IF NOT EXISTS feedback TEXT;
  ALTER TABLE submissions ADD COLUMN IF NOT EXISTS graded_by TEXT;
  ALTER TABLE submissions ADD COLUMN IF NOT EXISTS code TEXT;
  ALTER TABLE contests ADD COLUMN IF NOT EXISTS code_block TEXT NOT NULL DEFAULT '';
  CREATE INDEX IF NOT EXISTS idx_contests_active ON contests(active);
  CREATE INDEX IF NOT EXISTS idx_submissions_contest ON submissions(contest_id);
  CREATE INDEX IF NOT EXISTS idx_submissions_viewer ON submissions(viewer_hash);
  CREATE INDEX IF NOT EXISTS idx_submissions_user ON submissions(user_id);
  CREATE INDEX IF NOT EXISTS idx_weekly_rankings_week ON weekly_rankings(week_start);
  CREATE INDEX IF NOT EXISTS idx_announcements_active ON announcements(active);
`;

function toPg(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

function createHelpers(executor = null) {
  const getExecutor = () => executor || pool;

  const helpers = {
    get: async (sql, params = []) => {
      if (driver === "sqlite") return sqliteDb.prepare(sql).get(...params);
      const result = await getExecutor().query(toPg(sql), params);
      return result.rows[0] || null;
    },

    all: async (sql, params = []) => {
      if (driver === "sqlite") return sqliteDb.prepare(sql).all(...params);
      const result = await getExecutor().query(toPg(sql), params);
      return result.rows;
    },

    run: async (sql, params = []) => {
      if (driver === "sqlite") {
        const result = sqliteDb.prepare(sql).run(...params);
        return { lastInsertRowid: Number(result.lastInsertRowid), changes: result.changes };
      }
      let text = toPg(sql);
      if (/^\s*INSERT/i.test(text) && !/RETURNING/i.test(text)) text += " RETURNING id";
      const result = await getExecutor().query(text, params);
      return {
        lastInsertRowid: result.rows[0] ? Number(result.rows[0].id) : null,
        changes: result.rowCount,
      };
    },

    exec: async (sql) => {
      if (driver === "sqlite") return sqliteDb.exec(sql);
      return getExecutor().query(sql);
    },
  };

  // سازگاری با کد قدیمی: db.prepare(sql).get(...) حالا async است و باید await شود
  helpers.prepare = (sql) => ({
    get: (...params) => helpers.get(sql, params),
    all: (...params) => helpers.all(sql, params),
    run: (...params) => helpers.run(sql, params),
  });

  return helpers;
}

const db = createHelpers();

async function initDb() {
  if (driver === "sqlite") {
    const dataDir = path.join(__dirname, "data");
    fs.mkdirSync(dataDir, { recursive: true });
    sqliteDb = new (require("node:sqlite").DatabaseSync)(path.join(dataDir, "contests.sqlite"));
    // مهاجرت دیتابیس‌های قدیمی: اول ستون‌های جدید اضافه می‌شوند
    // تا ایندکس‌های اسکیما (مثل idx_submissions_user) روی دیتابیس قدیمی شکست نخورند
    const legacyMigrations = [
      "ALTER TABLE submissions ADD COLUMN ai_used INTEGER NOT NULL DEFAULT 0",
      "ALTER TABLE submissions ADD COLUMN school_name TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE submissions ADD COLUMN grade TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE submissions ADD COLUMN user_id INTEGER",
      "ALTER TABLE submissions ADD COLUMN score INTEGER",
      "ALTER TABLE submissions ADD COLUMN feedback TEXT",
      "ALTER TABLE submissions ADD COLUMN graded_by TEXT",
      "ALTER TABLE submissions ADD COLUMN code TEXT",
      "ALTER TABLE contests ADD COLUMN code_block TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE contact_messages ADD COLUMN user_id INTEGER",
      "ALTER TABLE contact_messages ADD COLUMN reply TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE contact_messages ADD COLUMN replied_at TEXT",
    ];
    for (const sql of legacyMigrations) {
      try {
        sqliteDb.exec(sql);
      } catch (err) {
        const msg = String(err.message);
        // دیتابیس تازه (جدول هنوز ساخته نشده) یا ستون تکراری = شرایط طبیعی
        if (!/duplicate column|no such table/i.test(msg)) throw err;
      }
    }
    sqliteDb.exec(SQLITE_SCHEMA);
    return;
  }

  const { Pool } = require("pg");
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.PGSSLMODE === "disable" ? false : { rejectUnauthorized: false },
    max: 5,
  });
  await pool.query(POSTGRES_SCHEMA);
}

async function transaction(fn) {
  if (driver === "sqlite") {
    sqliteDb.exec("BEGIN");
    try {
      const result = await fn(createHelpers());
      sqliteDb.exec("COMMIT");
      return result;
    } catch (err) {
      sqliteDb.exec("ROLLBACK");
      throw err;
    }
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(createHelpers(client));
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { db, transaction, initDb, driver };
