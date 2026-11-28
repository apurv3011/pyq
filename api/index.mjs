import { openDb } from '../apps/api/src/db.js';
import { migrate } from '../apps/api/src/migrate.js';
import { createApp } from '../apps/api/src/app.js';
import { config, dbTarget, migrationDbTarget } from '../apps/api/src/config.js';

const migrationDb = await openDb(migrationDbTarget());
try {
  await migrate(migrationDb);
} finally {
  await migrationDb.close();
}
const db = await openDb(dbTarget());

export default createApp(db, { webDist: config.webDist, config });
