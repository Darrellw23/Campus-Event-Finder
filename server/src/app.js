// Builds the Express application. Kept separate from index.js so tests can
// create an app against an in-memory database.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createTokenService, createLoginThrottle } from './auth.js';
import { createBackupService } from './backup.js';
import { HttpError } from './http.js';
import { createMaintenance } from './maintenance.js';
import { createMonitor } from './monitor.js';
import authRoutes from './routes/auth.js';
import eventRoutes from './routes/events.js';
import meRoutes from './routes/me.js';
import adminRoutes from './routes/admin.js';

const SLOW_MS = 5000; // N-FR-01: respond within 5 seconds

export function createApp({
  db, secret, staticDir, log = console, backupDir = null, backupIntervalMs, backupKeep, slowMs = SLOW_MS,
} = {}) {
  const app = express();
  const tokens = createTokenService(secret);
  const throttle = createLoginThrottle();
  const monitor = createMonitor(db, { log });
  const maintenance = createMaintenance(db);
  const backups = createBackupService({
    db, dir: backupDir, monitor, log, ...(backupIntervalMs ? { intervalMs: backupIntervalMs } : {}),
    ...(backupKeep ? { keep: backupKeep } : {}),
  });

  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  // R3 / N-FR-01: record requests that miss the 5-second target.
  app.use('/api', (req, res, next) => {
    const started = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      if (ms > slowMs) monitor.record('slow_request', { ip: req.ip, detail: `${req.method} ${req.path} ${Math.round(ms)} ms` });
    });
    next();
  });

  // Who is calling? A token is only valid while its version matches the
  // user's (password change / "sign out everywhere" bump it) and the account
  // is active (R1: deactivate hacked accounts).
  const loadUser = (req) => {
    const header = req.get('authorization') || '';
    const payload = tokens.verify(header.startsWith('Bearer ') ? header.slice(7) : '');
    if (!payload) return null;
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
    if (!user || user.status !== 'active' || (payload.ver ?? 0) !== user.token_version) return null;
    return user;
  };
  app.use('/api', (req, res, next) => { req.user = loadUser(req); next(); });

  const requireAuth = (req, res, next) =>
    (req.user ? next() : next(new HttpError(401, 'Please log in to continue')));
  const optionalAuth = (req, res, next) => next();
  const requireRole = (...roles) => (req, res, next) =>
    roles.includes(req.user?.role) ? next() : next(new HttpError(403, 'You do not have permission to do that'));

  const ctx = { db, tokens, throttle, monitor, maintenance, backups, requireAuth, optionalAuth, requireRole };

  // R3: health check used by the client's "server unreachable" banner and by ops.
  app.get('/api/health', (req, res) => {
    let database = 'ok';
    try { db.prepare('SELECT 1').get(); } catch (err) { database = err.message; }
    const backup = backups.status();
    res.status(database === 'ok' ? 200 : 503).json({
      status: database === 'ok' ? 'ok' : 'degraded',
      database,
      maintenance: { on: maintenance.isOn(), message: maintenance.state().message },
      backup: { enabled: backup.enabled, overdue: backup.overdue, latestAgeHours: backup.latest?.ageHours ?? null },
    });
  });

  app.use('/api', maintenance.middleware);
  app.use('/api/auth', authRoutes(ctx));
  app.use('/api/events', eventRoutes(ctx));
  app.use('/api/me', meRoutes(ctx));
  app.use('/api/admin', adminRoutes(ctx));
  app.use('/api', (req, res, next) => next(new HttpError(404, 'Not found')));

  // Serve the built React app in production (npm run build in /client).
  if (staticDir && fs.existsSync(path.join(staticDir, 'index.html'))) {
    app.use(express.static(staticDir));
    app.get('*', (req, res) => res.sendFile(path.join(staticDir, 'index.html')));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') err = new HttpError(400, 'Request body is not valid JSON');
    const status = err.status || 500;
    const known = err instanceof HttpError || status < 500;
    if (!known) {
      log.error(`[${req.method} ${req.originalUrl}]`, err);
      const meta = { userId: req.user?.id ?? null, ip: req.ip, detail: `${req.method} ${req.originalUrl}: ${err.message}` };
      monitor.record(String(err.code || '').startsWith('ERR_SQLITE') ? 'db_error' : 'server_error', meta);
      if (req.originalUrl.startsWith('/api/me/saved')) monitor.record('save_error', meta);
    }
    res.status(status).json({
      error: known ? err.message : 'Something went wrong on our side. Please try again.',
      ...(known && err.details ? { details: err.details } : {}),
    });
  });

  app.locals.services = { monitor, maintenance, backups };
  return app;
}
