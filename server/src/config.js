import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = process.env.DATA_DIR || path.join(root, 'data');

// Token signing secret: from TOKEN_SECRET, otherwise generated once and kept in
// data/.secret so logins survive restarts. Never committed (see .gitignore).
function loadSecret() {
  if (process.env.TOKEN_SECRET) return process.env.TOKEN_SECRET;
  const file = path.join(dataDir, '.secret');
  fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(48).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(file, 'utf8').trim();
}

export const config = {
  port: Number(process.env.PORT) || 4000,
  dbFile: process.env.DB_FILE || path.join(dataDir, 'campus-events.db'),
  backupDir: process.env.BACKUP_DIR || path.join(dataDir, 'backups'),
  // SRS 6.4: "The system shall back up data once a week."
  backupIntervalMs: (Number(process.env.BACKUP_INTERVAL_HOURS) || 168) * 60 * 60 * 1000,
  backupKeep: Number(process.env.BACKUP_KEEP) || 10,
  staticDir: path.resolve(root, '..', 'client', 'dist'),
  get secret() { return loadSecret(); },
};
