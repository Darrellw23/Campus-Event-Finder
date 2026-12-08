// FR1-FR3 (UML doc) / FR-02 (SRS): create account, log in, log out.
// Risk mitigations: every login/registration outcome is recorded (R1/R4
// triggers), repeated failures lock the identifier, deactivated accounts are
// refused, and users are told about failed attempts since their last login.
import { Router } from 'express';
import { hashPassword, verifyPassword } from '../auth.js';
import { HttpError, badRequest, handle, requireString, optionalString, toUser, toPreferences } from '../http.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EUID_RE = /^[a-z]{2,4}\d{3,5}$/i;

export function validatePassword(pw, field = 'password') {
  if (typeof pw !== 'string' || pw.length < 8) throw badRequest('Password must be at least 8 characters', { field });
  if (pw.length > 128) throw badRequest('Password must be at most 128 characters', { field });
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) throw badRequest('Password must contain a letter and a number', { field });
}

export default function authRoutes({ db, tokens, throttle, monitor }) {
  const r = Router();

  r.post('/register', handle((req, res) => {
    try {
      const name = requireString(req.body, 'name', { max: 80, label: 'Name' });
      const email = requireString(req.body, 'email', { max: 120, label: 'Email' }).toLowerCase();
      if (!EMAIL_RE.test(email)) throw badRequest('Enter a valid email address', { field: 'email' });
      const euid = optionalString(req.body, 'euid', { max: 12 }).toLowerCase() || null;
      if (euid && !EUID_RE.test(euid)) throw badRequest('EUID should look like abc1234', { field: 'euid' });
      validatePassword(req.body.password);

      const taken = db.prepare('SELECT 1 FROM users WHERE email = ? OR (euid IS NOT NULL AND euid = ?)').get(email, euid);
      // UC-01 alternative flow: "If email already exists, the system prompts the user to log in."
      if (taken) throw new HttpError(409, 'An account with this email or EUID already exists. Please log in.', { field: 'email' });

      const info = db.prepare('INSERT INTO users (name, email, euid, password_hash, last_login_at) VALUES (?, ?, ?, ?, ?)')
        .run(name, email, euid, hashPassword(req.body.password), new Date().toISOString());
      db.prepare('INSERT INTO preferences (user_id) VALUES (?)').run(info.lastInsertRowid);
      const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
      monitor.record('register', { userId: user.id, identifier: email, ip: req.ip });
      res.status(201).json({ token: tokens.issue(user), user: toUser(user), preferences: toPreferences(null) });
    } catch (err) {
      if (err instanceof HttpError) {
        monitor.record('register_failed', { identifier: req.body?.email, ip: req.ip, detail: err.message });
      }
      throw err;
    }
  }));

  r.post('/login', handle((req, res) => {
    const identifier = requireString(req.body, 'identifier', { max: 120, label: 'UNT Email / EUID' }).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (!password) throw badRequest('Password is required', { field: 'password' });
    if (throttle.isLocked(identifier)) {
      throw new HttpError(429, 'Too many failed attempts. Please wait 15 minutes and try again.');
    }
    const user = db.prepare('SELECT * FROM users WHERE email = ? OR euid = ?').get(identifier, identifier);
    if (!user || !verifyPassword(password, user.password_hash)) {
      throttle.recordFailure(identifier);
      monitor.record('login_failed', { userId: user?.id ?? null, identifier, ip: req.ip });
      if (throttle.isLocked(identifier)) {
        monitor.record('login_locked', { userId: user?.id ?? null, identifier, ip: req.ip, detail: 'Locked for 15 minutes after 5 failed attempts' });
      }
      // Same message for unknown user and wrong password, so accounts can't be enumerated.
      throw new HttpError(401, 'Incorrect email/EUID or password. Please try again.', { field: 'password' });
    }
    if (user.status !== 'active') {
      monitor.record('login_suspended', { userId: user.id, identifier, ip: req.ip });
      throw new HttpError(403, 'This account is temporarily deactivated for security reasons. Please contact the Campus Event Finder team.');
    }
    throttle.reset(identifier);

    // Suspicious-activity notice: failed attempts on this account since the last good login.
    const since = user.last_login_at || user.created_at;
    const failedSince = db.prepare(
      "SELECT COUNT(*) AS n FROM audit_log WHERE user_id = ? AND type = 'login_failed' AND created_at > ?",
    ).get(user.id, since).n;

    db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(new Date().toISOString(), user.id);
    monitor.record('login_success', { userId: user.id, identifier, ip: req.ip });
    const prefs = db.prepare('SELECT * FROM preferences WHERE user_id = ?').get(user.id);
    res.json({
      token: tokens.issue(user),
      user: toUser(user),
      preferences: toPreferences(prefs),
      security: { failedAttemptsSinceLastLogin: failedSince, previousLoginAt: user.last_login_at },
    });
  }));

  r.get('/me', handle((req, res) => {
    if (!req.user) throw new HttpError(401, 'Please log in to continue');
    const prefs = db.prepare('SELECT * FROM preferences WHERE user_id = ?').get(req.user.id);
    res.json({ user: toUser(req.user), preferences: toPreferences(prefs) });
  }));

  // Tokens are stateless; logout is handled by the client discarding the token.
  r.post('/logout', (req, res) => res.status(204).end());

  return r;
}
