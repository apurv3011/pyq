-- Forum: topic tags on threads, comments under posts, emoji reactions on posts
ALTER TABLE forum_threads ADD COLUMN tags TEXT NOT NULL DEFAULT '';   -- ',polity,art-280,' (leading and trailing commas for exact matching)

CREATE TABLE forum_comments (
  id INTEGER PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES forum_posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_fc_post ON forum_comments(post_id, id);
CREATE INDEX idx_fc_user ON forum_comments(user_id, created_at);

CREATE TABLE forum_reactions (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id INTEGER NOT NULL REFERENCES forum_posts(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, post_id, emoji)
);
CREATE INDEX idx_frx_post ON forum_reactions(post_id);
