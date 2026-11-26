CREATE TABLE skips (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  question_id INTEGER NOT NULL REFERENCES questions(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_skips_user_q ON skips(user_id, question_id);
CREATE TABLE quiz_sessions (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL DEFAULT 'quiz',            -- quiz | smart
  title TEXT NOT NULL,
  question_ids TEXT NOT NULL,                   -- JSON array, in quiz order
  answers TEXT NOT NULL DEFAULT '{}',           -- JSON {questionId: [selected, isCorrect]}
  status TEXT NOT NULL DEFAULT 'active',        -- active | finished | discarded
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at TEXT
);
CREATE INDEX idx_quiz_user_status ON quiz_sessions(user_id, status);
