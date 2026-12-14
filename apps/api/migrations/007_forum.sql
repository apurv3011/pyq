-- Discussion forum: general threads by category, and one discussion thread per question
ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user';      -- user | moderator | admin

CREATE TABLE forum_threads (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,   -- who started it
  category TEXT NOT NULL,                                            -- strategy | resources | current | doubts | feedback | question
  question_id INTEGER REFERENCES questions(id) ON DELETE CASCADE,    -- set only for a question's discussion
  title TEXT NOT NULL,
  pinned INTEGER NOT NULL DEFAULT 0,
  locked INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  post_count INTEGER NOT NULL DEFAULT 0,
  score INTEGER NOT NULL DEFAULT 0,                                  -- upvotes on all its posts
  last_post_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX idx_ft_question ON forum_threads(question_id) WHERE question_id IS NOT NULL;
CREATE INDEX idx_ft_list ON forum_threads(category, last_post_at);
CREATE INDEX idx_ft_last ON forum_threads(last_post_at);

CREATE TABLE forum_posts (
  id INTEGER PRIMARY KEY,
  thread_id INTEGER NOT NULL REFERENCES forum_threads(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'post',                                 -- post | dispute (says the question's answer is wrong)
  score INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,                                 -- hidden by a moderator
  deleted INTEGER NOT NULL DEFAULT 0,                                -- deleted by its author
  resolved_at TEXT,                                                  -- dispute handled by a moderator
  edited_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_fp_thread ON forum_posts(thread_id, created_at);
CREATE INDEX idx_fp_user ON forum_posts(user_id, created_at);
CREATE INDEX idx_fp_dispute ON forum_posts(kind, resolved_at);

CREATE TABLE forum_votes (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id INTEGER NOT NULL REFERENCES forum_posts(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, post_id)
);
CREATE INDEX idx_fv_post ON forum_votes(post_id);

CREATE TABLE forum_reports (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id INTEGER NOT NULL REFERENCES forum_posts(id) ON DELETE CASCADE,
  reason TEXT NOT NULL DEFAULT '',
  resolved_at TEXT,
  resolved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX idx_fr_once ON forum_reports(user_id, post_id);
CREATE INDEX idx_fr_open ON forum_reports(resolved_at);
