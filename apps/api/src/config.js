import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const config = {
  port: Number(process.env.PORT || 3000),
  // Use the pooled URL for application traffic and the direct URL for migrations.
  databaseUrl: process.env.DATABASE_URL || process.env.DATABASE_URL_UNPOOLED || '',
  databaseUrlUnpooled: process.env.DATABASE_URL_UNPOOLED || '',
  dbPath: process.env.DB_PATH || path.join(root, 'data', 'pyq.db'),
  webDist: path.join(root, '..', 'web', 'dist'),
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',      // OAuth client ID from Google Cloud Console
  smtpUrl: process.env.SMTP_URL || '',                      // e.g. smtps://user:pass@smtp.example.com
  smtpHost: process.env.SMTP_HOST || '',                    // or the split form, e.g. smtp.gmail.com
  smtpPort: process.env.SMTP_PORT || '',                    // 465 (TLS) or 587 (STARTTLS)
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',                    // for Gmail, a 16-character app password
  exposeDevCodes: process.env.DEV_CODES === '1' ? true : process.env.DEV_CODES === '0' ? false : undefined,   // default: on in development without SMTP, off in production
  mailFrom: process.env.SMTP_USER || '',                    // defaults to SMTP_USER
  forumAdmins: process.env.FORUM_ADMINS || '',
  // Play Store app (Trusted Web Activity): its package name and the SHA-256 fingerprints of its signing keys
  // (Play Console → Test and release → App integrity → App signing key certificate), comma-separated
  androidPackage: process.env.ANDROID_PACKAGE || 'com.questionhour.app',
  androidCertSha256: process.env.ANDROID_CERT_SHA256 || '',              // comma-separated emails of forum admins (the email must be verified)
};

export const dbTarget = () => config.databaseUrl || config.dbPath;
export const migrationDbTarget = () => config.databaseUrlUnpooled || dbTarget();
