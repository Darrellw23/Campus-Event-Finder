// Shared HTTP helpers: typed errors, input validation and row mapping.
export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const badRequest = (msg, details) => new HttpError(400, msg, details);
export const notFound = (what = 'Resource') => new HttpError(404, `${what} not found`);

/** Wraps a sync/async handler so thrown errors reach the error middleware. */
export const handle = (fn) => (req, res, next) => {
  try {
    const out = fn(req, res, next);
    if (out && typeof out.catch === 'function') out.catch(next);
  } catch (err) {
    next(err);
  }
};

export function requireString(body, field, { min = 1, max = 200, label = field } = {}) {
  const value = typeof body[field] === 'string' ? body[field].trim() : '';
  if (value.length < min) throw badRequest(`${label} is required`, { field });
  if (value.length > max) throw badRequest(`${label} must be at most ${max} characters`, { field });
  return value;
}

export function optionalString(body, field, { max = 500 } = {}) {
  if (body[field] == null || body[field] === '') return '';
  if (typeof body[field] !== 'string') throw badRequest(`${field} must be text`, { field });
  const value = body[field].trim();
  if (value.length > max) throw badRequest(`${field} must be at most ${max} characters`, { field });
  return value;
}

export function requireOneOf(body, field, allowed, label = field) {
  const value = body[field];
  if (!allowed.includes(value)) throw badRequest(`${label} must be one of: ${allowed.join(', ')}`, { field });
  return value;
}

export function requireDate(body, field, label = field) {
  const d = new Date(body[field]);
  if (!body[field] || Number.isNaN(d.getTime())) throw badRequest(`${label} must be a valid date and time`, { field });
  return d.toISOString();
}

export function parseId(value, what = 'id') {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw badRequest(`Invalid ${what}`);
  return n;
}

export function toEvent(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    eventType: row.event_type,
    location: row.location,
    start: row.start_time,
    end: row.end_time,
    organizer: row.organizer_name,
    organizerId: row.organizer_id,
    accessibility: row.accessibility ? row.accessibility.split(';').map((s) => s.trim()).filter(Boolean) : [],
    status: row.status,
    ...(row.saved_at !== undefined ? { savedAt: row.saved_at } : {}),
  };
}

export function toUser(row) {
  return {
    id: row.id, name: row.name, email: row.email, euid: row.euid, role: row.role,
    status: row.status ?? 'active', mustChangePassword: !!row.must_change_password,
    lastLoginAt: row.last_login_at ?? null, createdAt: row.created_at,
  };
}

export function toPreferences(row) {
  return {
    categories: JSON.parse(row?.categories || '[]'),
    notifyReminders: !!(row?.notify_reminders ?? 1),
    notifyUpdates: !!(row?.notify_updates ?? 1),
    notifyWeekly: !!(row?.notify_weekly ?? 1),
    largeText: !!row?.large_text,
    reduceMotion: !!row?.reduce_motion,
    highContrast: !!row?.high_contrast,
  };
}
