// API tests, one block per functional requirement. Each test file gets a fresh
// in-memory database seeded with the demo data.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db.js';
import { seed } from '../src/seed.js';

let server, base, db, ids;
const silent = { error() {} };

before(async () => {
  db = openDatabase(':memory:');
  ids = seed(db).eventIds;
  const app = createApp({ db, secret: 'x'.repeat(40), log: silent });
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => { server.close(); db.close(); });

async function call(method, path, { body, token } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = text;
  try { data = text ? JSON.parse(text) : null; } catch { /* non-JSON (ics) */ }
  return { status: res.status, data, headers: res.headers };
}
const login = async (identifier, password) => (await call('POST', '/auth/login', { body: { identifier, password } })).data.token;

// ---- FR1 / FR-02: accounts ----
test('FR1: create account, then duplicate email is rejected with a prompt to log in', async () => {
  const body = { name: 'New Student', email: 'new@my.unt.edu', euid: 'xyz9876', password: 'Password1' };
  const r1 = await call('POST', '/auth/register', { body });
  assert.equal(r1.status, 201);
  assert.ok(r1.data.token);
  assert.equal(r1.data.user.role, 'student');
  assert.equal(r1.data.user.password_hash, undefined, 'never leak the hash');

  const r2 = await call('POST', '/auth/register', { body });
  assert.equal(r2.status, 409);
  assert.match(r2.data.error, /log in/i);
});

test('FR1: weak passwords and bad emails are rejected', async () => {
  const weak = await call('POST', '/auth/register', { body: { name: 'A', email: 'a@unt.edu', password: 'short' } });
  assert.equal(weak.status, 400);
  assert.equal(weak.data.details.field, 'password');
  const bad = await call('POST', '/auth/register', { body: { name: 'A', email: 'not-an-email', password: 'Password1' } });
  assert.equal(bad.status, 400);
});

test('FR2: log in with email or EUID; wrong password gives a generic error', async () => {
  assert.ok(await login('student@my.unt.edu', 'Student123!'));
  assert.ok(await login('ABC1234', 'Student123!'), 'EUID is case-insensitive');
  const bad = await call('POST', '/auth/login', { body: { identifier: 'student@my.unt.edu', password: 'nope' } });
  assert.equal(bad.status, 401);
  const unknown = await call('POST', '/auth/login', { body: { identifier: 'ghost@unt.edu', password: 'nope' } });
  assert.equal(unknown.data.error, bad.data.error, 'no account enumeration');
});

test('FR2 / Risk R1: repeated failed logins lock the identifier', async () => {
  for (let i = 0; i < 5; i++) await call('POST', '/auth/login', { body: { identifier: 'lock@unt.edu', password: 'x' } });
  const r = await call('POST', '/auth/login', { body: { identifier: 'lock@unt.edu', password: 'x' } });
  assert.equal(r.status, 429);
});

test('FR3 / 6.2: account routes require a valid token', async () => {
  assert.equal((await call('GET', '/me/saved')).status, 401);
  assert.equal((await call('GET', '/me/saved', { token: 'forged.token' })).status, 401);
  assert.equal((await call('POST', '/auth/logout')).status, 204);
});

// ---- FR4 / FR5 / UC-03: search and filter ----
test('FR4: keyword search matches title, organization and category', async () => {
  const byTitle = await call('GET', '/events?q=volleyball');
  assert.ok(byTitle.data.events.some((e) => e.title.includes('Volleyball')));
  const byOrg = await call('GET', '/events?q=career%20center');
  assert.ok(byOrg.data.count >= 2);
  assert.ok(byOrg.data.events.every((e) => /career center/i.test(`${e.title} ${e.organizer} ${e.location} ${e.description}`)));
  const none = await call('GET', '/events?q=zzzz-nothing');
  assert.equal(none.data.count, 0);
});

test('FR4: search text is treated literally (no SQL/LIKE injection)', async () => {
  const r = await call('GET', `/events?q=${encodeURIComponent("%' OR 1=1 --")}`);
  assert.equal(r.status, 200);
  assert.equal(r.data.count, 0);
});

test('UC-03: filter by category, type, location and date range', async () => {
  const sports = await call('GET', '/events?category=Sports');
  assert.ok(sports.data.count > 0 && sports.data.events.every((e) => e.category === 'Sports'));
  const online = await call('GET', '/events?type=Online');
  assert.ok(online.data.events.every((e) => e.eventType === 'Online'));
  const mall = await call('GET', `/events?location=${encodeURIComponent('Library Mall')}`);
  assert.ok(mall.data.events.every((e) => e.location === 'Library Mall'));
  const from = new Date(); const to = new Date(Date.now() + 2 * 86400e3);
  const soon = await call('GET', `/events?from=${from.toISOString()}&to=${to.toISOString()}`);
  assert.ok(soon.data.events.every((e) => new Date(e.start) < to));
  assert.equal((await call('GET', '/events?category=Nope')).status, 400);
});

test('FR5 / FR-04: event details and calendar export', async () => {
  const r = await call('GET', `/events/${ids['Tech Career Workshop']}`);
  assert.equal(r.status, 200);
  assert.equal(r.data.organizer, 'UNT Career Center');
  assert.ok(r.data.accessibility.length > 0);
  const ics = await call('GET', `/events/${ids['Tech Career Workshop']}/ics`);
  assert.match(ics.headers.get('content-type'), /text\/calendar/);
  assert.match(ics.data, /BEGIN:VEVENT[\s\S]*SUMMARY:Tech Career Workshop/);
  assert.equal((await call('GET', '/events/99999')).status, 404);
  assert.equal((await call('GET', '/events/abc')).status, 400);
});

// ---- FR6 / UC-02: saved events ----
test('FR6: save, list, conflict detection and remove selected', async () => {
  const token = await login('student@my.unt.edu', 'Student123!');
  const start = await call('GET', '/me/saved', { token });
  assert.equal(start.data.events.length, 2);

  // Resume Review overlaps the already-saved Tech Career Workshop (FR-05).
  const details = await call('GET', `/events/${ids['Resume Review Drop-in']}`, { token });
  assert.equal(details.data.saved, false);
  assert.ok(details.data.conflicts.some((e) => e.title === 'Tech Career Workshop'));

  assert.equal((await call('POST', `/me/saved/${ids['Resume Review Drop-in']}`, { token })).status, 201);
  assert.equal((await call('POST', `/me/saved/${ids['Resume Review Drop-in']}`, { token })).status, 201, 'idempotent');
  assert.equal((await call('GET', '/me/saved', { token })).data.events.length, 3);

  const removed = await call('POST', '/me/saved/remove', { token, body: { eventIds: [ids['Resume Review Drop-in'], ids['Tech Career Workshop']] } });
  assert.equal(removed.data.removed, 2);
  assert.equal((await call('GET', '/me/saved', { token })).data.events.length, 1);
});

test('FR-03 / reminders / preferences', async () => {
  const token = await login('student@my.unt.edu', 'Student123!');
  const rec = await call('GET', '/me/recommendations', { token });
  assert.deepEqual(rec.data.basedOn, ['Academic', 'Career']);
  assert.ok(rec.data.events.every((e) => ['Academic', 'Career'].includes(e.category)));

  const rem = await call('GET', '/me/reminders', { token });
  assert.ok(rem.data.events.some((e) => e.title === 'Mean Green Welcome Night'));

  const put = await call('PUT', '/me/preferences', { token, body: { categories: ['Sports'], notifyReminders: false, largeText: true } });
  assert.deepEqual(put.data.categories, ['Sports']);
  assert.equal(put.data.largeText, true);
  assert.equal((await call('GET', '/me/reminders', { token })).data.events.length, 0);
  assert.equal((await call('PUT', '/me/preferences', { token, body: { categories: ['Bogus'] } })).status, 400);
});

// ---- UC-04 / UC-05: organizer and admin ----
test('UC-04/05: only organizers create events and only their own can be edited', async () => {
  const student = await login('student@my.unt.edu', 'Student123!');
  const organizer = await login('careers@unt.edu', 'Organizer123!');
  const start = new Date(Date.now() + 3 * 86400e3);
  const body = {
    title: 'Mock Interviews', description: 'Practice interviews', category: 'Career', eventType: 'In person',
    location: 'Union 333', start: start.toISOString(), end: new Date(start.getTime() + 3600e3).toISOString(),
  };
  assert.equal((await call('POST', '/events', { token: student, body })).status, 403);

  const created = await call('POST', '/events', { token: organizer, body });
  assert.equal(created.status, 201);
  assert.equal(created.data.organizer, 'UNT Career Center');

  const badTimes = await call('POST', '/events', { token: organizer, body: { ...body, end: body.start } });
  assert.equal(badTimes.status, 400);

  const notMine = await call('PUT', `/events/${ids['UNT Volleyball vs. Rice']}`, { token: organizer, body });
  assert.equal(notMine.status, 403);

  const edited = await call('PUT', `/events/${created.data.id}`, { token: organizer, body: { ...body, title: 'Mock Interviews (Tech)' } });
  assert.equal(edited.data.title, 'Mock Interviews (Tech)');

  const cancelled = await call('POST', `/events/${created.data.id}/cancel`, { token: organizer });
  assert.equal(cancelled.data.status, 'cancelled');
  const search = await call('GET', '/events?q=mock%20interviews');
  assert.equal(search.data.count, 0, 'cancelled events are hidden from search');
});

test('Admin: manage users; other roles are refused', async () => {
  const admin = await login('admin@unt.edu', 'Admin123!');
  const student = await login('student@my.unt.edu', 'Student123!');
  assert.equal((await call('GET', '/admin/users', { token: student })).status, 403);
  const users = await call('GET', '/admin/users', { token: admin });
  assert.ok(users.data.users.length >= 3);
  const target = users.data.users.find((u) => u.email === 'new@my.unt.edu');
  const promoted = await call('PUT', `/admin/users/${target.id}/role`, { token: admin, body: { role: 'organizer' } });
  assert.equal(promoted.data.role, 'organizer');
});

test('Malformed JSON gives a 400, unknown API routes a 404', async () => {
  const res = await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' });
  assert.equal(res.status, 400);
  assert.equal((await call('GET', '/nope')).status, 404);
});
