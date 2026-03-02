-- EduVex SQLite Schema
-- Run via db-client.ts on every app launch (idempotent CREATE IF NOT EXISTS)

-- ─── Student profiles ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS students (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  name         TEXT    NOT NULL,
  class_num    INTEGER NOT NULL CHECK(class_num BETWEEN 1 AND 12),
  language     TEXT    NOT NULL DEFAULT 'en',   -- 'en' | 'hi' | 'ta' | 'te'
  subjects     TEXT    NOT NULL DEFAULT '[]',   -- JSON array of subject ids
  created_at   TEXT    NOT NULL
);

-- ─── Chapter progress ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS chapter_progress (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id      INTEGER NOT NULL REFERENCES students(id),
  subject_id      TEXT    NOT NULL,   -- e.g. 'math', 'science'
  chapter_index   INTEGER NOT NULL,
  mastery_score   REAL    NOT NULL DEFAULT 0.0,   -- 0.0 – 1.0 (Bayesian)
  last_studied_at TEXT,
  UNIQUE(student_id, subject_id, chapter_index)
);

-- ─── Study sessions ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS sessions (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id      INTEGER NOT NULL REFERENCES students(id),
  subject_id      TEXT    NOT NULL,
  chapter_index   INTEGER NOT NULL,
  started_at      TEXT    NOT NULL,
  ended_at        TEXT,
  last_step_index INTEGER NOT NULL DEFAULT 0,
  transcript      TEXT                            -- JSON array of messages
);

-- ─── Quiz attempts ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS quiz_attempts (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id      INTEGER NOT NULL REFERENCES sessions(id),
  student_id      INTEGER NOT NULL REFERENCES students(id),
  question        TEXT    NOT NULL,
  student_answer  TEXT,
  correct_answer  TEXT    NOT NULL,
  is_correct      INTEGER NOT NULL DEFAULT 0,     -- 0 | 1
  hint_used       INTEGER NOT NULL DEFAULT 0,     -- 0 | 1
  time_taken_ms   INTEGER,
  difficulty      INTEGER NOT NULL DEFAULT 2,     -- 1 | 2 | 3
  attempted_at    TEXT    NOT NULL
);

-- ─── Doubt attempts ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS doubt_attempts (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id      INTEGER NOT NULL REFERENCES students(id),
  session_id      INTEGER NOT NULL REFERENCES sessions(id),
  doubt_text      TEXT    NOT NULL,
  doubt_type      TEXT    NOT NULL,               -- A | B | C | D | E | F
  strategy_num    INTEGER NOT NULL DEFAULT 1,     -- 1-4
  strategy_used   TEXT    NOT NULL,
  score_before    REAL,
  score_after     REAL,
  resolved        INTEGER NOT NULL DEFAULT 0,     -- 0 | 1
  attempted_at    TEXT    NOT NULL
);

-- ─── Student preferences ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS student_preferences (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id            INTEGER NOT NULL UNIQUE REFERENCES students(id),
  preferred_style       TEXT    DEFAULT 'visual',   -- 'visual' | 'story' | 'symbolic'
  analogy_domain        TEXT    DEFAULT 'cricket',  -- topic for Indian analogies
  complexity_level      INTEGER DEFAULT 2,          -- 1=simple | 3=advanced
  persistent_difficulty INTEGER NOT NULL DEFAULT 0, -- 1 = student flagged as needing extra help
  updated_at            TEXT    NOT NULL
);

-- ─── API config ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS api_config (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  provider    TEXT    NOT NULL UNIQUE,   -- 'gemini' | 'openai' | 'anthropic'
  api_key     TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL
);
