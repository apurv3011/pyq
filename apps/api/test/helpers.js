import { openDb } from '../src/db.js';

/** TEST_DB=pglite runs the same tests against a real in-process PostgreSQL instead of SQLite */
export const newDb = () => openDb(process.env.TEST_DB === 'pglite' ? 'pglite://memory' : ':memory:');
