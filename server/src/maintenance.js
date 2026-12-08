// Maintenance mode (Risk R2 emergency: "Temporarily deactivate impacted
// functions till the recovery"). While on, students can still browse and read,
// but changes are paused. Admins keep full access so they can recover.
import { HttpError } from './http.js';

const KEY = 'maintenance';
// Writes still allowed during maintenance (log in, secure an account, report a problem).
const ALWAYS_ALLOWED = ['/api/auth/login', '/api/auth/logout', '/api/me/password', '/api/me/reports'];

export function createMaintenance(db) {
  const read = () => {
    const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(KEY);
    return row ? JSON.parse(row.value) : { on: false, message: '' };
  };
  let state = read();

  return {
    isOn: () => state.on,
    state: () => ({ ...state }),
    set(on, message = '', by = null) {
      state = {
        on: !!on,
        message: on ? (message || 'We are fixing a problem. You can browse events, but saving and changes are paused.') : '',
        since: on ? new Date().toISOString() : null,
        by,
      };
      db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
        .run(KEY, JSON.stringify(state));
      return { ...state };
    },
    /** Re-read after a backup restore replaced app_settings. */
    reload() { state = read(); },
    middleware: (req, res, next) => {
      if (!state.on || req.method === 'GET' || req.method === 'HEAD') return next();
      if (ALWAYS_ALLOWED.includes(req.originalUrl.split('?')[0])) return next();
      if (req.user?.role === 'admin') return next();
      next(new HttpError(503, state.message || 'The app is in maintenance mode. Please try again soon.', { maintenance: true }));
    },
  };
}
