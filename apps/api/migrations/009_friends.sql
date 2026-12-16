-- Friends: one-way follows, and challenges (the same questions for several people, scores compared)
CREATE TABLE follows (
  follower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  followee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (follower_id, followee_id)
);
CREATE INDEX idx_follows_followee ON follows(followee_id);

CREATE TABLE challenges (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,   -- who sent it
  title TEXT NOT NULL,
  question_ids TEXT NOT NULL,                                        -- JSON array, in quiz order
  negative INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_challenges_user ON challenges(user_id, id);

CREATE TABLE challenge_invites (
  challenge_id INTEGER NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'open',                               -- open | declined
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (challenge_id, user_id)
);
CREATE INDEX idx_ci_user ON challenge_invites(user_id, challenge_id);

ALTER TABLE quiz_sessions ADD COLUMN challenge_id INTEGER;
CREATE INDEX idx_quiz_challenge ON quiz_sessions(challenge_id, user_id);
