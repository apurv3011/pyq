import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, postgresSql } from '../src/db.js';

test('PostgreSQL SQL converts placeholders, ignored inserts and timestamps', () => {
  assert.equal(
    postgresSql('INSERT OR IGNORE INTO bookmarks (user_id, question_id) VALUES (?,?)'),
    'INSERT INTO bookmarks (user_id, question_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',
  );
  assert.equal(
    postgresSql('UPDATE notes SET updated_at = CURRENT_TIMESTAMP WHERE id = ?'),
    `UPDATE notes SET updated_at = to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') WHERE id = $1`,
  );
});

test('database URLs must use PostgreSQL', () => {
  assert.throws(() => openDb('mysql://example.invalid/database'), /DATABASE_URL must use PostgreSQL/);
});
