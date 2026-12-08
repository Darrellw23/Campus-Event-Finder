// Administrator: manage users and organizers (Use Case diagram), plus the risk
// mitigation tools from the Risk Management plan:
//   R1  deactivate / reactivate accounts, sign out everywhere, reset password, security log
//   R2  backups (create, verify, restore, download) and maintenance mode
//   all risk register with live trigger indicators, user issue reports
import { Router } from 'express';
import { ROLES } from '../db.js';
import { hashPassword, temporaryPassword } from '../auth.js';
import { HttpError, notFound, handle, parseId, requireOneOf, optionalString, toUser } from '../http.js';
import { riskReport, ensureRiskRegister } from '../monitor.js';

export default function adminRoutes({ db, monitor, maintenance, backups, requireAuth, requireRole }) {
  const r = Router();
  r.use(requireAuth, requireRole('admin'));

  const getUser = (id) => {
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!row) throw notFound('User');
    return row;
  };
  const notSelf = (req, id, what) => {
    if (id === req.user.id) throw new HttpError(400, `You cannot ${what} your own account`);
  };

  // ---------- Users ----------
  r.get('/users', handle((req, res) => {
    const rows = db.prepare('SELECT * FROM users ORDER BY role, name').all();
    res.json({ users: rows.map(toUser) });
  }));

  r.put('/users/:id/role', handle((req, res) => {
    const id = parseId(req.params.id, 'user id');
    const role = requireOneOf(req.body, 'role', ROLES, 'Role');
    notSelf(req, id, 'change the role of');
    const before = getUser(id);
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id);
    monitor.record('role_changed', { userId: id, detail: `${before.role} → ${role} by admin #${req.user.id}` });
    res.json(toUser(getUser(id)));
  }));

  // R1: "Deactivate hacked accounts temporarily". Also signs the account out.
  r.post('/users/:id/suspend', handle((req, res) => {
    const id = parseId(req.params.id, 'user id');
    notSelf(req, id, 'deactivate');
    getUser(id);
    const reason = optionalString(req.body || {}, 'reason', { max: 200 });
    db.prepare("UPDATE users SET status = 'suspended', token_version = token_version + 1 WHERE id = ?").run(id);
    monitor.record('account_suspended', { userId: id, detail: reason || `by admin #${req.user.id}` });
    res.json(toUser(getUser(id)));
  }));

  r.post('/users/:id/reactivate', handle((req, res) => {
    const id = parseId(req.params.id, 'user id');
    getUser(id);
    db.prepare("UPDATE users SET status = 'active' WHERE id = ?").run(id);
    monitor.record('account_reactivated', { userId: id, detail: `by admin #${req.user.id}` });
    res.json(toUser(getUser(id)));
  }));

  r.post('/users/:id/revoke-sessions', handle((req, res) => {
    const id = parseId(req.params.id, 'user id');
    notSelf(req, id, 'sign out');
    getUser(id);
    db.prepare('UPDATE users SET token_version = token_version + 1 WHERE id = ?').run(id);
    monitor.record('sessions_revoked', { userId: id, detail: `by admin #${req.user.id}` });
    res.json(toUser(getUser(id)));
  }));

  // R1: "Change passwords". The temporary password is shown once to the admin;
  // the user must choose a new one at next login.
  r.post('/users/:id/reset-password', handle((req, res) => {
    const id = parseId(req.params.id, 'user id');
    notSelf(req, id, 'reset the password of');
    getUser(id);
    const temp = temporaryPassword();
    db.prepare('UPDATE users SET password_hash = ?, must_change_password = 1, token_version = token_version + 1 WHERE id = ?')
      .run(hashPassword(temp), id);
    monitor.record('password_reset_by_admin', { userId: id, detail: `by admin #${req.user.id}` });
    res.json({ user: toUser(getUser(id)), temporaryPassword: temp });
  }));

  r.get('/security-log', handle((req, res) => {
    const limit = Math.min(Number(req.query.limit) || 100, 500);
    res.json({ events: monitor.securityLog({ limit }) });
  }));

  // ---------- Risk register + monitor ----------
  r.get('/risks', handle((req, res) => {
    const risks = riskReport({ db, monitor, backups, maintenance });
    const summary = { ok: 0, watch: 0, triggered: 0, manual: 0 };
    for (const x of risks) summary[x.health] += 1;
    res.json({ generatedAt: new Date().toISOString(), summary, risks, zeroResultSearches: monitor.topZeroSearches() });
  }));

  // §10 Risk Communication: "update the risk register".
  r.put('/risks/:id', handle((req, res) => {
    const id = String(req.params.id);
    if (!db.prepare('SELECT 1 FROM risks WHERE id = ?').get(id)) throw notFound('Risk');
    const b = req.body || {};
    const probability = requireOneOf(b, 'probability', ['L', 'M', 'H'], 'Probability');
    const impact = requireOneOf(b, 'impact', ['L', 'M', 'H'], 'Impact');
    const status = requireOneOf(b, 'status', ['active', 'monitoring', 'closed'], 'Status');
    const owner = optionalString(b, 'owner', { max: 80 });
    const notes = optionalString(b, 'notes', { max: 1000 });
    db.prepare(`UPDATE risks SET probability = ?, impact = ?, status = ?, owner = COALESCE(NULLIF(?, ''), owner),
      notes = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`)
      .run(probability, impact, status, owner, notes, id);
    res.json(riskReport({ db, monitor, backups, maintenance }).find((x) => x.id === id));
  }));

  // ---------- Issue reports ----------
  r.get('/reports', handle((req, res) => {
    const status = req.query.status === 'resolved' ? 'resolved' : req.query.status === 'all' ? null : 'open';
    const rows = db.prepare(`
      SELECT r.*, u.name AS user_name, u.email AS user_email, e.title AS event_title
      FROM issue_reports r LEFT JOIN users u ON u.id = r.user_id LEFT JOIN events e ON e.id = r.event_id
      ${status ? 'WHERE r.status = ?' : ''} ORDER BY r.id DESC LIMIT 200`).all(...(status ? [status] : []));
    res.json({
      reports: rows.map((x) => ({
        id: x.id, category: x.category, message: x.message, status: x.status, createdAt: x.created_at,
        resolvedAt: x.resolved_at, user: x.user_id ? { id: x.user_id, name: x.user_name, email: x.user_email } : null,
        event: x.event_id ? { id: x.event_id, title: x.event_title } : null,
      })),
    });
  }));

  r.post('/reports/:id/resolve', handle((req, res) => {
    const id = parseId(req.params.id, 'report id');
    const info = db.prepare("UPDATE issue_reports SET status = 'resolved', resolved_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(id);
    if (!info.changes) throw notFound('Report');
    res.json({ id, status: 'resolved' });
  }));

  // ---------- Backups (R2) ----------
  r.get('/backups', handle((req, res) => {
    res.json({ status: backups.status(), backups: backups.list() });
  }));

  r.post('/backups', handle((req, res) => {
    res.status(201).json(backups.create('manual'));
  }));

  r.get('/backups/:name/verify', handle((req, res) => {
    res.json(backups.verify(req.params.name));
  }));

  r.get('/backups/:name/download', handle((req, res) => {
    res.download(backups.path(req.params.name), req.params.name);
  }));

  r.post('/backups/:name/restore', handle((req, res) => {
    if (req.body?.confirm !== req.params.name) {
      throw new HttpError(400, 'Confirm the restore by sending the backup name', { field: 'confirm' });
    }
    const result = backups.restore(req.params.name);
    ensureRiskRegister(db);
    maintenance.reload();
    res.json(result);
  }));

  // ---------- Maintenance mode (R2/R3) ----------
  r.get('/maintenance', (req, res) => res.json(maintenance.state()));

  r.put('/maintenance', handle((req, res) => {
    const on = !!req.body?.on;
    const message = optionalString(req.body || {}, 'message', { max: 300 });
    const state = maintenance.set(on, message, req.user.name);
    monitor.record(on ? 'maintenance_on' : 'maintenance_off', { userId: req.user.id, detail: state.message });
    res.json(state);
  }));

  return r;
}
