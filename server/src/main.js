import { createApp } from './app.js';
import { config } from './config.js';
import { openDatabase } from './db.js';
import { seed } from './seed.js';

const db = openDatabase(config.dbFile);
if (db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0) {
  seed(db);
  console.log('Empty database: loaded sample events and demo accounts (see README).');
}

const app = createApp({
  db, secret: config.secret, staticDir: config.staticDir,
  backupDir: config.backupDir, backupIntervalMs: config.backupIntervalMs, backupKeep: config.backupKeep,
});
const { backups } = app.locals.services;
backups.schedule(); // R2: automatic backups (first one right away if none is recent)

// R3: log crashes so the cause of downtime can be found, then exit so a
// process manager (or the developer) restarts a clean server.
process.on('uncaughtException', (err) => {
  console.error('[fatal] uncaught exception:', err);
  process.exit(1);
});
const server = app.listen(config.port, () => {
  console.log(`Campus Event Finder is running at http://localhost:${config.port}`);
});
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${config.port} is already in use. Stop the other copy of the app, or start this one on another port:`);
    console.error('  PowerShell:  $env:PORT=4001; npm start');
    process.exit(1);
  }
  throw err;
});

const shutdown = () => server.close(() => { backups.stop(); db.close(); process.exit(0); });
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
