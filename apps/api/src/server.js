import { openDb } from './db.js';
import { migrate } from './migrate.js';
import { createApp } from './app.js';
import { config, dbTarget, migrationDbTarget } from './config.js';

const migrationDb = await openDb(migrationDbTarget());
try {
  await migrate(migrationDb);
} finally {
  await migrationDb.close();
}
const db = await openDb(dbTarget());
createApp(db, { webDist: config.webDist, config }).listen(config.port, () => {
  console.log(`QuestionHour listening on http://localhost:${config.port} (${config.databaseUrl ? 'PostgreSQL' : 'SQLite'})`);
});
