import { openDb } from './db.js';
import { migrate } from './migrate.js';
import { createApp } from './app.js';
import { config, dbTarget } from './config.js';

const db = await openDb(dbTarget());
await migrate(db);
createApp(db, { webDist: config.webDist, config }).listen(config.port, () => {
  console.log(`QuestionHour listening on http://localhost:${config.port} (${config.databaseUrl ? 'PostgreSQL' : 'SQLite'})`);
});
