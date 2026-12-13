import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, toPg } from '../src/db.js';

test('PostgreSQL SQL converts placeholders, ignored inserts, timestamps and LIKE', () => {
  assert.equal(
    toPg('INSERT OR IGNORE INTO bookmarks (user_id, question_id) VALUES (?,?)'),
    'INSERT INTO bookmarks (user_id, question_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',
  );
  assert.equal(
    toPg('UPDATE notes SET updated_at = CURRENT_TIMESTAMP WHERE id = ?'),
    "UPDATE notes SET updated_at = to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS') WHERE id = $1",
  );
  // a ? inside a string literal is not a placeholder
  assert.equal(toPg("SELECT * FROM q WHERE stem LIKE ? AND x = 'a?b'"), "SELECT * FROM q WHERE stem ILIKE $1 AND x = 'a?b'");
});

test('a non-PostgreSQL target opens SQLite', async () => {
  const db = await openDb(':memory:');
  try {
    assert.notEqual(db.dialect, 'pg');
    assert.equal((await db.prepare('SELECT 1 AS one').get()).one, 1);
  } finally {
    await db.close();
  }
});
