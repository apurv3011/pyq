import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, tx } from './db.js';
import { migrationDbTarget } from './config.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

export async function migrate(db) {
  await db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT DEFAULT CURRENT_TIMESTAMP)');
  const done = new Set((await db.prepare('SELECT name FROM schema_migrations').all()).map(r => r.name));
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
  // the usual case on a server start: everything is applied, so one query is enough
  if (files.every(f => done.has(f))) return [];

  const tableExists = async (name) => {
    if (db.dialect === 'pg') {
      return !!(await db.prepare('SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = ?').get(name));
    }
    return !!(await db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));
  };

  const columnExists = async (table, name) => {
    if (db.dialect === 'pg') {
      return !!(await db.prepare('SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = ? AND column_name = ?').get(table, name));
    }
    return !!(await db.prepare(`SELECT 1 FROM pragma_table_info(?) WHERE name = ?`).get(table, name));
  };

  const initialTablesExist = (await Promise.all([
    tableExists('subjects'),
    tableExists('topics'),
    tableExists('questions'),
    tableExists('users'),
  ])).every(Boolean);

  const inferred = new Map([
    ['001_init.sql', initialTablesExist],
    ['002_profile.sql', await columnExists('users', 'username')],
    ['003_quiz.sql', await tableExists('skips')],
    ['004_exam.sql', await columnExists('quiz_sessions', 'mode')],
    ['005_target_date.sql', await columnExists('users', 'target_date')],
    ['006_auth.sql', await columnExists('users', 'email')],
  ]);

  for (const [name, applied] of inferred) {
    if (applied && !done.has(name)) {
      await db.prepare('INSERT INTO schema_migrations (name) VALUES (?) ON CONFLICT DO NOTHING').run(name);
      done.add(name);
    }
  }

  const applied = [];
  for (const f of files) {
    if (done.has(f)) continue;
    await tx(db, async () => {
      await db.exec(fs.readFileSync(path.join(dir, f), 'utf8'));
      await db.prepare('INSERT INTO schema_migrations (name) VALUES (?) ON CONFLICT DO NOTHING').run(f);
    });
    applied.push(f);
  }
  // Postgres identity columns do not notice the explicit id=1 inserted by the first migration
  if (db.dialect === 'pg') await db.exec("SELECT setval(pg_get_serial_sequence('users', 'id'), GREATEST((SELECT MAX(id) FROM users), 1))");
  return applied;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const db = await openDb(migrationDbTarget());
  try {
    const a = await migrate(db);
    console.log(a.length ? `applied: ${a.join(', ')}` : 'database up to date');
  } finally {
    await db.close();
  }
}
