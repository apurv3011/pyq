import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { newDb } from './helpers.js';
import { importAll } from '../scripts/import.mjs';

const legacy = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'legacy');

test('importer loads legacy data, merges duplicates and is idempotent', { skip: !fs.existsSync(path.join(legacy, 'uppcs-data.js')) }, async () => {
  const db = await newDb();
  const a = await importAll(db, () => {});
  assert.ok(a.unique > 20000 && a.unique < a.seen);
  const n1 = (await db.prepare('SELECT COUNT(*) n FROM questions').get()).n;
  await importAll(db, () => {});
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM questions').get()).n, n1);
  assert.ok((await db.prepare("SELECT COUNT(*) n FROM questions WHERE answer IS NULL").get()).n < 400);
  assert.ok((await db.prepare("SELECT COUNT(*) n FROM questions WHERE kind='match'").get()).n > 1000);
});
