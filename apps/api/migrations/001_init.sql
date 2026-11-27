-- Portable SQL (SQLite now; the same shapes map 1:1 to PostgreSQL: INTEGER PRIMARY KEY -> BIGSERIAL, TEXT json -> JSONB)
CREATE TABLE IF NOT EXISTS subjects (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE topics (
  id INTEGER PRIMARY KEY,
  subject_id INTEGER NOT NULL REFERENCES subjects(id),
  group_name TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  origin TEXT NOT NULL,
  UNIQUE (subject_id, group_name, name, origin)
);
CREATE TABLE questions (
  id INTEGER PRIMARY KEY,
  subject_id INTEGER NOT NULL REFERENCES subjects(id),
  topic_id INTEGER REFERENCES topics(id),
  stem TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'plain',          -- plain|match|statements|order|pairs|pairopts|assertion
  payload TEXT,                                -- JSON: m, s, ar, hd, tl, pc, op
  options TEXT NOT NULL,                       -- JSON array
  answer INTEGER,                              -- index into options
  accepted TEXT,                               -- JSON array of accepted indexes (board-accepted alternatives)
  explanation TEXT,
  notes TEXT,                                  -- JSON array (board notes / remarks)
  source_page INTEGER,
  quality TEXT NOT NULL DEFAULT 'ok',          -- ok|corrupt|needs_review
  source_hash TEXT NOT NULL UNIQUE,
  origin TEXT NOT NULL
);
CREATE INDEX idx_q_subject ON questions(subject_id);
CREATE INDEX idx_q_topic ON questions(topic_id);
CREATE INDEX idx_q_kind ON questions(kind);
CREATE TABLE question_sources (
  question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  board TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT '',
  year INTEGER,
  label TEXT NOT NULL DEFAULT '',
  UNIQUE (question_id, board, stage, year, label)
);
CREATE INDEX idx_qs_year ON question_sources(year);
CREATE INDEX idx_qs_board ON question_sources(board);
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO users (id, name) VALUES (1, 'me');
CREATE TABLE attempts (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  question_id INTEGER NOT NULL REFERENCES questions(id),
  selected INTEGER NOT NULL,
  is_correct INTEGER NOT NULL,
  time_ms INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_att_user ON attempts(user_id, created_at);
CREATE INDEX idx_att_q ON attempts(user_id, question_id);
CREATE TABLE notes (
  user_id INTEGER NOT NULL REFERENCES users(id),
  question_id INTEGER NOT NULL REFERENCES questions(id),
  body TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, question_id)
);
CREATE TABLE bookmarks (
  user_id INTEGER NOT NULL REFERENCES users(id),
  question_id INTEGER NOT NULL REFERENCES questions(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, question_id)
);
