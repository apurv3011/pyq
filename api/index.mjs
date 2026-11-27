import { openDb } from '../apps/api/src/db.js';
import { migrate } from '../apps/api/src/migrate.js';
import { createApp } from '../apps/api/src/app.js';
import { config, dbTarget } from '../apps/api/src/config.js';

const db = await openDb(dbTarget());
await migrate(db);

export default createApp(db, { webDist: config.webDist, config });
