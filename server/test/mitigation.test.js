// Tests for the Risk Management mitigations (R1–R6, §8 thresholds, §9 triggers).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db.js';
import { seed } from '../src/seed.js';

let server, base, db, ids, tmp, app;
const silent = { error() {} };

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cef-test-'));
  db = openDatabase(path.join(tmp, 'test.db'));
  ids = seed(db).eventIds;
  app = createApp({ db, secret: 'y'.repeat(40), log: silent, backupDir: path.join(tmp, 'backups') });
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => { server.close(); db.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

async function call(method, p, { body, token } = {}) {
  const res = await fetch(base + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = text;
  try { data = text ? JSON.parse(text) : null; } catch { /* binary */ }
  return { status: res.status, data };
}
const login = async (identifier, password) => (await call('POST', '/auth/login', { body: { identifier, password } })).data;
const admin = async () => (await login('admin@unt.edu', 'Admin123!')).token;
const risk = (risks, id) => risks.risks.find((r) => r.id === id);

test('R1: failed logins are logged, lockout trips the R1 indicator, user is warned at next login', async () => {
  for (let i = 0; i < 5; i++) await call('POST', '/auth/login', { body: { identifier: 'careers@unt.edu', password: 'wrong' } });
  const token = await admin();
  const risks = (await call('GET', '/admin/risks', { token })).data;
  const lockouts = risk(risks, 'R1').indicators.find((x) => /lockout/i.test(x.label));
  assert.equal(lockouts.value, 1);
  assert.equal(lockouts.status, 'watch');
  assert.equal(risk(risks, 'R4').indicators[0].value, 5, 'failed logins counted for R4');

  const log = (await call('GET', '/admin/security-log', { token })).data.events;
  assert.ok(log.some((e) => e.type === 'login_locked' && e.identifier === 'careers@unt.edu'));
});

test('R1: users see failed attempts since their last login and their own activity', async () => {
  // Locked above; use the student account instead.
  for (let i = 0; i < 2; i++) await call('POST', '/auth/login', { body: { identifier: 'student@my.unt.edu', password: 'bad' } });
  const ok = await login('student@my.unt.edu', 'Student123!');
  assert.equal(ok.security.failedAttemptsSinceLastLogin, 2);
  const again = await login('student@my.unt.edu', 'Student123!');
  assert.equal(again.security.failedAttemptsSinceLastLogin, 0, 'counter resets after a good login');
  const activity = (await call('GET', '/me/activity', { token: again.token })).data.events;
  assert.ok(activity.some((e) => e.type === 'login_success'));
  assert.ok(activity.every((e) => e.userId === again.user.id), 'only your own activity');
});

test('R1: changing password signs out other sessions', async () => {
  const reg = await call('POST', '/auth/register', { body: { name: 'Pat', email: 'pat@my.unt.edu', password: 'Password1' } });
  const oldToken = reg.data.token;
  const wrong = await call('POST', '/me/password', { token: oldToken, body: { currentPassword: 'nope', newPassword: 'Password2' } });
  assert.equal(wrong.status, 400);
  const changed = await call('POST', '/me/password', { token: oldToken, body: { currentPassword: 'Password1', newPassword: 'Password2' } });
  assert.equal(changed.status, 200);
  assert.equal((await call('GET', '/me/saved', { token: oldToken })).status, 401, 'old token revoked');
  assert.equal((await call('GET', '/me/saved', { token: changed.data.token })).status, 200, 'new token works');
});

test('R1 emergency: deactivate, sign out, reset password, reactivate', async () => {
  const token = await admin();
  const pat = await login('pat@my.unt.edu', 'Password2');
  const users = (await call('GET', '/admin/users', { token })).data.users;
  const id = users.find((u) => u.email === 'pat@my.unt.edu').id;

  const s = await call('POST', `/admin/users/${id}/suspend`, { token, body: { reason: 'Suspicious logins' } });
  assert.equal(s.data.status, 'suspended');
  assert.equal((await call('GET', '/me/saved', { token: pat.token })).status, 401, 'deactivation ends the session');
  const refused = await call('POST', '/auth/login', { body: { identifier: 'pat@my.unt.edu', password: 'Password2' } });
  assert.equal(refused.status, 403);
  assert.match(refused.data.error, /deactivated/);

  const reset = await call('POST', `/admin/users/${id}/reset-password`, { token });
  assert.ok(reset.data.temporaryPassword);
  assert.equal(reset.data.user.mustChangePassword, true);
  await call('POST', `/admin/users/${id}/reactivate`, { token });

  const back = await login('pat@my.unt.edu', reset.data.temporaryPassword);
  assert.equal(back.user.mustChangePassword, true);
  const fixed = await call('POST', '/me/password', { token: back.token, body: { currentPassword: reset.data.temporaryPassword, newPassword: 'Password9' } });
  assert.equal(fixed.data.user.mustChangePassword, false);

  const self = await call('POST', `/admin/users/${users.find((u) => u.role === 'admin').id}/suspend`, { token });
  assert.equal(self.status, 400, 'admins cannot lock themselves out');
  assert.equal((await call("POST", `/admin/users/${id}/suspend`, { token: fixed.data.token })).status, 403, "students cannot use admin tools");
});

test('R2: backups are created, verified, listed and restored', async () => {
  const token = await admin();
  const created = await call('POST', '/admin/backups', { token });
  assert.equal(created.status, 201);
  assert.equal(created.data.verified, true);
  const name = created.data.name;

  // Simulate data loss after the backup.
  const student = await login('student@my.unt.edu', 'Student123!');
  db.prepare('DELETE FROM saved_events').run();
  db.prepare("DELETE FROM events WHERE title = 'Open Mic Night'").run();
  assert.equal((await call('GET', '/me/saved', { token: student.token })).data.events.length, 0);

  const noConfirm = await call('POST', `/admin/backups/${name}/restore`, { token, body: {} });
  assert.equal(noConfirm.status, 400, 'restore needs explicit confirmation');
  const restored = await call('POST', `/admin/backups/${name}/restore`, { token, body: { confirm: name } });
  assert.equal(restored.status, 200);
  assert.match(restored.data.safetyBackup, /pre-restore/);

  assert.equal((await call('GET', '/me/saved', { token: student.token })).data.events.length, 2, 'saved events are back');
  assert.ok((await call('GET', '/events?q=open%20mic')).data.count === 1, 'deleted event is back');

  const list = (await call('GET', '/admin/backups', { token })).data;
  assert.ok(list.backups.length >= 2);
  assert.equal(list.status.integrity, 'ok');
  assert.equal((await call('GET', '/admin/backups/..%2Ftest.db/verify', { token })).status, 404, 'no path traversal');
  const log = (await call('GET', '/admin/security-log?limit=500', { token })).data.events;
  assert.ok(log.some((e) => e.type === 'backup_restored'), 'restore is on record');
});

test('R2/R3: maintenance mode pauses changes but keeps browsing, login and reporting', async () => {
  const token = await admin();
  const student = await login('student@my.unt.edu', 'Student123!');
  await call('PUT', '/admin/maintenance', { token, body: { on: true, message: 'Restoring data' } });

  const health = (await call('GET', '/health')).data;
  assert.equal(health.maintenance.on, true);
  assert.equal(health.maintenance.message, 'Restoring data');

  assert.equal((await call('GET', '/events')).status, 200, 'browsing still works');
  const save = await call('POST', `/me/saved/${ids['Open Mic Night']}`, { token: student.token });
  assert.equal(save.status, 503);
  assert.equal(save.data.details.maintenance, true);
  assert.equal((await call('POST', '/auth/login', { body: { identifier: 'abc1234', password: 'Student123!' } })).status, 200);
  const report = await call('POST', '/me/reports', { token: student.token, body: { category: 'saving', message: 'Cannot save events right now' } });
  assert.equal(report.status, 201, 'reporting still works');
  assert.equal((await call('POST', '/admin/backups', { token })).status, 201, 'admins can still recover');

  await call('PUT', '/admin/maintenance', { token, body: { on: false } });
  assert.equal((await call('POST', `/me/saved/${ids['Open Mic Night']}`, { token: student.token })).status, 201);
});

test('R5/R6: zero-result searches and user reports feed the risk monitor', async () => {
  const token = await admin();
  const student = await login('student@my.unt.edu', 'Student123!');
  await call('GET', '/events?q=quidditch');
  await call('GET', '/events?q=Quidditch');
  const rep = await call('POST', '/me/reports', {
    token: student.token, body: { category: 'event-info', eventId: ids['Yoga on the Lawn'], message: 'Wrong location listed' },
  });
  assert.equal(rep.status, 201);
  assert.equal((await call('POST', '/me/reports', { token: student.token, body: { category: 'nope', message: 'hello there' } })).status, 400);

  const risks = (await call('GET', '/admin/risks', { token })).data;
  assert.ok(risks.zeroResultSearches.some((s) => s.query === 'quidditch' && s.n === 2));
  assert.equal(risk(risks, 'R5').indicators[1].value, 1, 'event-info report counted under R5');
  assert.ok(risk(risks, 'R6').indicators[1].value >= 1, 'saving report counted under R6');
  assert.equal(risk(risks, 'R7').health, 'manual');
  assert.ok(risk(risks, 'R2').playbook.emergency.some((s) => /backup/i.test(s)));

  const reports = (await call('GET', '/admin/reports', { token })).data.reports;
  const yoga = reports.find((r) => r.event?.title === 'Yoga on the Lawn');
  await call('POST', `/admin/reports/${yoga.id}/resolve`, { token });
  const after = (await call('GET', '/admin/risks', { token })).data;
  assert.equal(risk(after, 'R5').indicators[1].value, 0, 'resolved reports clear the indicator');
});

test('§10: the risk register can be updated', async () => {
  const token = await admin();
  const r = await call('PUT', '/admin/risks/R7', { token, body: { probability: 'H', impact: 'H', status: 'monitoring', notes: 'Sprint 2 behind by 3 days' } });
  assert.equal(r.status, 200);
  assert.equal(r.data.priority, 'High');
  assert.equal(r.data.notes, 'Sprint 2 behind by 3 days');
  assert.equal((await call('PUT', '/admin/risks/R7', { token, body: { probability: 'X', impact: 'H', status: 'active' } })).status, 400);
  assert.equal((await call('PUT', '/admin/risks/R99', { token, body: { probability: 'H', impact: 'H', status: 'active' } })).status, 404);
});

test('R3/R2: unexpected errors are hidden from users but counted', async () => {
  const token = await admin();
  // Break a table on purpose to simulate a database fault.
  db.exec('ALTER TABLE preferences RENAME TO preferences_broken');
  const student = await login('student@my.unt.edu', 'Student123!').catch(() => null);
  db.exec('ALTER TABLE preferences_broken RENAME TO preferences');
  assert.equal(student?.token, undefined);
  const risks = (await call('GET', '/admin/risks', { token })).data;
  assert.ok(risk(risks, 'R2').indicators[0].value >= 1, 'db error counted under R2');
});
