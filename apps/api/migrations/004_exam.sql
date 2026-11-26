ALTER TABLE quiz_sessions ADD COLUMN mode TEXT NOT NULL DEFAULT 'practice';   -- practice | exam
ALTER TABLE quiz_sessions ADD COLUMN negative INTEGER NOT NULL DEFAULT 0;     -- exam only: 1 = negative marking on
ALTER TABLE quiz_sessions ADD COLUMN ends_at TEXT;                            -- exam only: ISO deadline
