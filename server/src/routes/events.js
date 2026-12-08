// FR-01 Event Search, UC-03 Filter Events, FR-04 Event Details, FR-05 Schedule
// Conflicts, UC-04 Create Event, UC-05 Manage Event.
import { Router } from 'express';
import { CATEGORIES, EVENT_TYPES } from '../db.js';
import {
  HttpError, badRequest, notFound, handle, parseId, toEvent,
  requireString, optionalString, requireOneOf, requireDate,
} from '../http.js';

const MAX_RESULTS = 200;

function readEventBody(body) {
  const ev = {
    title: requireString(body, 'title', { max: 120, label: 'Title' }),
    description: requireString(body, 'description', { max: 2000, label: 'Description' }),
    category: requireOneOf(body, 'category', CATEGORIES, 'Category'),
    eventType: requireOneOf(body, 'eventType', EVENT_TYPES, 'Event type'),
    location: requireString(body, 'location', { max: 120, label: 'Location' }),
    start: requireDate(body, 'start', 'Start time'),
    end: requireDate(body, 'end', 'End time'),
    accessibility: optionalString(body, 'accessibility', { max: 300 }),
  };
  if (ev.end <= ev.start) throw badRequest('End time must be after the start time', { field: 'end' });
  return ev;
}

function icsEscape(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}
const icsDate = (iso) => iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export default function eventRoutes({ db, monitor, requireAuth, optionalAuth, requireRole }) {
  const r = Router();
  const getEvent = (id) => db.prepare('SELECT * FROM events WHERE id = ?').get(id);

  r.get('/meta', handle((req, res) => {
    const locations = db.prepare(
      "SELECT DISTINCT location FROM events WHERE status = 'active' ORDER BY location",
    ).all().map((x) => x.location);
    res.json({ categories: CATEGORIES, eventTypes: EVENT_TYPES, locations });
  }));

  // Search + filter. Every condition is a bound parameter (no SQL built from user text).
  r.get('/', handle((req, res) => {
    const where = ["status = 'active'"];
    const params = [];
    const { q, category, location, type, from, to, includePast } = req.query;

    if (includePast !== 'true') {
      where.push('end_time >= ?');
      params.push(new Date().toISOString());
    }
    if (typeof q === 'string' && q.trim()) {
      const terms = q.trim().toLowerCase().split(/\s+/).slice(0, 8);
      for (const t of terms) {
        // Search name, organization (group), subject/category, location and description.
        where.push("(lower(title) LIKE ? ESCAPE '\\' OR lower(organizer_name) LIKE ? ESCAPE '\\' OR lower(category) LIKE ? ESCAPE '\\' OR lower(location) LIKE ? ESCAPE '\\' OR lower(description) LIKE ? ESCAPE '\\')");
        const like = `%${t.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
        params.push(like, like, like, like, like);
      }
    }
    if (category) {
      if (!CATEGORIES.includes(category)) throw badRequest('Unknown category');
      where.push('category = ?'); params.push(category);
    }
    if (type) {
      if (!EVENT_TYPES.includes(type)) throw badRequest('Unknown event type');
      where.push('event_type = ?'); params.push(type);
    }
    if (typeof location === 'string' && location) { where.push('location = ?'); params.push(location); }
    if (from) {
      const d = new Date(from); if (Number.isNaN(d.getTime())) throw badRequest('Invalid from date');
      where.push('end_time >= ?'); params.push(d.toISOString());
    }
    if (to) {
      const d = new Date(to); if (Number.isNaN(d.getTime())) throw badRequest('Invalid to date');
      where.push('start_time < ?'); params.push(d.toISOString());
    }
    const rows = db.prepare(
      `SELECT * FROM events WHERE ${where.join(' AND ')} ORDER BY start_time LIMIT ${MAX_RESULTS}`,
    ).all(...params);
    // R5 trigger "inaccurate search results": keep track of keyword searches that find nothing.
    if (rows.length === 0 && typeof q === 'string' && q.trim()) {
      monitor.record('search_zero_results', { userId: req.user?.id ?? null, detail: q.trim().slice(0, 100) });
    }
    res.json({ count: rows.length, events: rows.map(toEvent) });
  }));

  r.get('/:id', optionalAuth, handle((req, res) => {
    const row = getEvent(parseId(req.params.id, 'event id'));
    if (!row) throw notFound('Event');
    const event = toEvent(row);
    if (req.user) {
      event.saved = !!db.prepare('SELECT 1 FROM saved_events WHERE user_id = ? AND event_id = ?').get(req.user.id, row.id);
      // FR-05: identify saved events whose times overlap this one.
      event.conflicts = db.prepare(`
        SELECT e.* FROM events e JOIN saved_events s ON s.event_id = e.id
        WHERE s.user_id = ? AND e.id <> ? AND e.status = 'active'
          AND e.start_time < ? AND e.end_time > ?
        ORDER BY e.start_time`).all(req.user.id, row.id, row.end_time, row.start_time).map(toEvent);
    }
    res.json(event);
  }));

  // "Add to Calendar": standard iCalendar file any calendar app can import.
  r.get('/:id/ics', handle((req, res) => {
    const row = getEvent(parseId(req.params.id, 'event id'));
    if (!row) throw notFound('Event');
    const ics = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//UNT Campus Event Finder//EN', 'BEGIN:VEVENT',
      `UID:event-${row.id}@campus-event-finder`,
      `DTSTAMP:${icsDate(new Date().toISOString())}`,
      `DTSTART:${icsDate(row.start_time)}`, `DTEND:${icsDate(row.end_time)}`,
      `SUMMARY:${icsEscape(row.title)}`, `LOCATION:${icsEscape(row.location)}`,
      `DESCRIPTION:${icsEscape(`${row.description}\n\nOrganizer: ${row.organizer_name}`)}`,
      'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(row.title)}`, 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR',
    ].join('\r\n');
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="event-${row.id}.ics"`);
    res.send(ics);
  }));

  // ---- Organizer / admin management (UC-04, UC-05) ----
  const canManage = (user, row) => user.role === 'admin' || row.organizer_id === user.id;

  r.post('/', requireAuth, requireRole('organizer', 'admin'), handle((req, res) => {
    const ev = readEventBody(req.body);
    const info = db.prepare(`
      INSERT INTO events (title, description, category, event_type, location, start_time, end_time, organizer_name, organizer_id, accessibility)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      ev.title, ev.description, ev.category, ev.eventType, ev.location, ev.start, ev.end,
      req.user.name, req.user.id, ev.accessibility,
    );
    res.status(201).json(toEvent(getEvent(info.lastInsertRowid)));
  }));

  r.put('/:id', requireAuth, requireRole('organizer', 'admin'), handle((req, res) => {
    const id = parseId(req.params.id, 'event id');
    const row = getEvent(id);
    if (!row) throw notFound('Event');
    if (!canManage(req.user, row)) throw new HttpError(403, 'You can only edit events you manage');
    const ev = readEventBody(req.body);
    db.prepare(`
      UPDATE events SET title = ?, description = ?, category = ?, event_type = ?, location = ?,
        start_time = ?, end_time = ?, accessibility = ? WHERE id = ?`).run(
      ev.title, ev.description, ev.category, ev.eventType, ev.location, ev.start, ev.end, ev.accessibility, id,
    );
    res.json(toEvent(getEvent(id)));
  }));

  r.post('/:id/cancel', requireAuth, requireRole('organizer', 'admin'), handle((req, res) => {
    const id = parseId(req.params.id, 'event id');
    const row = getEvent(id);
    if (!row) throw notFound('Event');
    if (!canManage(req.user, row)) throw new HttpError(403, 'You can only cancel events you manage');
    db.prepare("UPDATE events SET status = 'cancelled' WHERE id = ?").run(id);
    res.json(toEvent(getEvent(id)));
  }));

  return r;
}
