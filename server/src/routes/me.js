// Account features: saved events (FR6 / UC-02), personal event list, calendar
// data, recommendations from chosen genres (FR-03), reminders, preferences.
import { Router } from 'express';
import { CATEGORIES } from '../db.js';
import { transaction } from '../db.js';
import { HttpError, badRequest, notFound, handle, parseId, toEvent, toPreferences, toUser, requireString, requireOneOf } from '../http.js';
import { hashPassword, verifyPassword } from '../auth.js';
import { validatePassword } from './auth.js';

const REPORT_CATEGORIES = ['security', 'login', 'search', 'saving', 'event-info', 'other'];

export default function meRoutes({ db, tokens, monitor, requireAuth }) {
  const r = Router();
  r.use(requireAuth);

  // R1 emergency step "change passwords". Bumping token_version signs out
  // every other session that may be in the wrong hands.
  r.post('/password', handle((req, res) => {
    const current = typeof req.body.currentPassword === 'string' ? req.body.currentPassword : '';
    if (!verifyPassword(current, req.user.password_hash)) {
      throw new HttpError(400, 'Current password is incorrect', { field: 'currentPassword' });
    }
    validatePassword(req.body.newPassword, 'newPassword');
    if (req.body.newPassword === current) throw badRequest('Choose a password you have not used here', { field: 'newPassword' });
    db.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1, must_change_password = 0 WHERE id = ?')
      .run(hashPassword(req.body.newPassword), req.user.id);
    monitor.record('password_changed', { userId: req.user.id, ip: req.ip });
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    res.json({ token: tokens.issue(user), user: toUser(user) });
  }));

  // R1 trigger "suspicious behavior on your account": users can review their own activity.
  r.get('/activity', handle((req, res) => {
    res.json({ events: monitor.securityLog({ userId: req.user.id, limit: 20 }) });
  }));

  // Users report problems; reports feed the risk monitor (R1, R4, R5, R6).
  r.post('/reports', handle((req, res) => {
    const category = requireOneOf(req.body, 'category', REPORT_CATEGORIES, 'Category');
    const message = requireString(req.body, 'message', { min: 5, max: 1000, label: 'Description' });
    let eventId = null;
    if (req.body.eventId != null && req.body.eventId !== '') {
      eventId = parseId(req.body.eventId, 'event id');
      if (!db.prepare('SELECT 1 FROM events WHERE id = ?').get(eventId)) throw notFound('Event');
    }
    const info = db.prepare('INSERT INTO issue_reports (user_id, category, event_id, message) VALUES (?, ?, ?, ?)')
      .run(req.user.id, category, eventId, message);
    monitor.record('issue_reported', { userId: req.user.id, detail: `#${info.lastInsertRowid} ${category}` });
    res.status(201).json({ id: Number(info.lastInsertRowid), status: 'open' });
  }));

  r.get('/saved', handle((req, res) => {
    const rows = db.prepare(`
      SELECT e.*, s.saved_at FROM saved_events s JOIN events e ON e.id = s.event_id
      WHERE s.user_id = ? ORDER BY e.start_time`).all(req.user.id);
    res.json({ events: rows.map(toEvent) });
  }));

  // "Remove Selected" on the Saved Events screen. Registered before /saved/:eventId.
  r.post('/saved/remove', handle((req, res) => {
    const ids = Array.isArray(req.body.eventIds) ? req.body.eventIds : null;
    if (!ids || ids.length === 0 || ids.length > 200) throw badRequest('eventIds must be a non-empty list');
    const clean = ids.map((x) => parseId(x, 'event id'));
    const del = db.prepare('DELETE FROM saved_events WHERE user_id = ? AND event_id = ?');
    const removed = transaction(db, () => clean.reduce((n, id) => n + Number(del.run(req.user.id, id).changes), 0));
    res.json({ removed });
  }));

  r.post('/saved/:eventId', handle((req, res) => {
    const eventId = parseId(req.params.eventId, 'event id');
    const ev = db.prepare("SELECT id FROM events WHERE id = ? AND status = 'active'").get(eventId);
    if (!ev) throw notFound('Event');
    // Idempotent: saving twice is not an error.
    db.prepare('INSERT OR IGNORE INTO saved_events (user_id, event_id) VALUES (?, ?)').run(req.user.id, eventId);
    res.status(201).json({ saved: true, eventId });
  }));

  r.delete('/saved/:eventId', handle((req, res) => {
    const eventId = parseId(req.params.eventId, 'event id');
    db.prepare('DELETE FROM saved_events WHERE user_id = ? AND event_id = ?').run(req.user.id, eventId);
    res.status(204).end();
  }));

  // FR-03 "generate campus events based on the genres selected by the user".
  r.get('/recommendations', handle((req, res) => {
    const prefs = toPreferences(db.prepare('SELECT * FROM preferences WHERE user_id = ?').get(req.user.id));
    if (prefs.categories.length === 0) return res.json({ basedOn: [], events: [] });
    const marks = prefs.categories.map(() => '?').join(',');
    const rows = db.prepare(`
      SELECT * FROM events
      WHERE status = 'active' AND end_time >= ? AND category IN (${marks})
        AND id NOT IN (SELECT event_id FROM saved_events WHERE user_id = ?)
      ORDER BY start_time LIMIT 6`).all(new Date().toISOString(), ...prefs.categories, req.user.id);
    res.json({ basedOn: prefs.categories, events: rows.map(toEvent) });
  }));

  // Reminders for saved events starting within the next 24 hours.
  r.get('/reminders', handle((req, res) => {
    const prefs = toPreferences(db.prepare('SELECT * FROM preferences WHERE user_id = ?').get(req.user.id));
    if (!prefs.notifyReminders) return res.json({ events: [] });
    const now = new Date();
    const soon = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const rows = db.prepare(`
      SELECT e.* FROM saved_events s JOIN events e ON e.id = s.event_id
      WHERE s.user_id = ? AND e.status = 'active' AND e.start_time >= ? AND e.start_time < ?
      ORDER BY e.start_time`).all(req.user.id, now.toISOString(), soon.toISOString());
    // Cancelled saved events count as "saved event updates".
    const cancelled = prefs.notifyUpdates ? db.prepare(`
      SELECT e.* FROM saved_events s JOIN events e ON e.id = s.event_id
      WHERE s.user_id = ? AND e.status = 'cancelled' AND e.end_time >= ?`).all(req.user.id, now.toISOString()) : [];
    res.json({ events: rows.map(toEvent), cancelled: cancelled.map(toEvent) });
  }));

  r.get('/preferences', handle((req, res) => {
    res.json(toPreferences(db.prepare('SELECT * FROM preferences WHERE user_id = ?').get(req.user.id)));
  }));

  r.put('/preferences', handle((req, res) => {
    const b = req.body || {};
    const categories = Array.isArray(b.categories) ? [...new Set(b.categories)] : [];
    for (const c of categories) if (!CATEGORIES.includes(c)) throw badRequest(`Unknown category: ${c}`);
    const flag = (k) => (b[k] ? 1 : 0);
    db.prepare(`
      INSERT INTO preferences (user_id, categories, notify_reminders, notify_updates, notify_weekly, large_text, reduce_motion, high_contrast)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET categories = excluded.categories,
        notify_reminders = excluded.notify_reminders, notify_updates = excluded.notify_updates,
        notify_weekly = excluded.notify_weekly, large_text = excluded.large_text,
        reduce_motion = excluded.reduce_motion, high_contrast = excluded.high_contrast`).run(
      req.user.id, JSON.stringify(categories), flag('notifyReminders'), flag('notifyUpdates'),
      flag('notifyWeekly'), flag('largeText'), flag('reduceMotion'), flag('highContrast'),
    );
    res.json(toPreferences(db.prepare('SELECT * FROM preferences WHERE user_id = ?').get(req.user.id)));
  }));

  // Organizer's "View created events".
  r.get('/events', handle((req, res) => {
    const rows = req.user.role === 'admin'
      ? db.prepare('SELECT * FROM events ORDER BY start_time').all()
      : db.prepare('SELECT * FROM events WHERE organizer_id = ? ORDER BY start_time').all(req.user.id);
    res.json({ events: rows.map(toEvent) });
  }));

  return r;
}
