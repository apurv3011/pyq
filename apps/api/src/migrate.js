import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, tx } from './db.js';
import { dbTarget } from './config.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

export async function migrate(db) {
  await db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT DEFAULT CURRENT_TIMESTAMP)');
  const done = new Set((await db.prepare('SELECT name FROM schema_migrations').all()).map(r => r.name));
  const applied = [];
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    await tx(db, async () => {
      await db.exec(fs.readFileSync(path.join(dir, f), 'utf8'));
      await db.prepare('INSERT INTO schema_migrations (name) VALUES (?)').run(f);
    });
    applied.push(f);
  }
  // Postgres identity columns do not notice the explicit id=1 inserted by the first migration
  if (db.dialect === 'pg') await db.exec("SELECT setval(pg_get_serial_sequence('users', 'id'), GREATEST((SELECT MAX(id) FROM users), 1))");
  return applied;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const db = await openDb(dbTarget());
  const a = await migrate(db);
  console.log(a.length ? `applied: ${a.join(', ')}` : 'database up to date');
}
