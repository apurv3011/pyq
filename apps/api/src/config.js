import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const config = {
  port: Number(process.env.PORT || 3000),
  // DATABASE_URL (a Neon / any PostgreSQL 16+ connection string) wins; otherwise a local SQLite file
  databaseUrl: process.env.DATABASE_URL || '',
  dbPath: process.env.DB_PATH || path.join(root, 'data', 'pyq.db'),
  webDist: path.join(root, '..', 'web', 'dist'),
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',      // OAuth client ID from Google Cloud Console
  smtpUrl: process.env.SMTP_URL || '',                      // e.g. smtps://user:pass@smtp.example.com
  exposeDevCodes: process.env.DEV_CODES === '1' ? true : process.env.DEV_CODES === '0' ? false : undefined,   // default: on in development without SMTP, off in production
  mailFrom: process.env.MAIL_FROM || 'QuestionHour <no-reply@localhost>',
};

export const dbTarget = () => config.databaseUrl || config.dbPath;
