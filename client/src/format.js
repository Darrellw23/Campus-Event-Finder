const dayFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const longDayFmt = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

/** "Sep 23 • 3:00 PM" — matches the wireframe event cards. */
export const shortWhen = (iso) => `${dayFmt.format(new Date(iso))} • ${timeFmt.format(new Date(iso))}`;
/** "Tuesday, September 23, 2026 • 3:00–5:00 PM" */
export const longWhen = (start, end) =>
  `${longDayFmt.format(new Date(start))} • ${timeFmt.format(new Date(start))}–${timeFmt.format(new Date(end))}`;
export const timeOnly = (iso) => timeFmt.format(new Date(iso));

export function greeting(d = new Date()) {
  const h = d.getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Turns a date-filter choice into a {from, to} range in the user's own time zone. */
export function dateRange(choice) {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const add = (days) => { const d = new Date(start); d.setDate(d.getDate() + days); return d; };
  switch (choice) {
    case 'today': return { from: new Date().toISOString(), to: add(1).toISOString() };
    case 'tomorrow': return { from: add(1).toISOString(), to: add(2).toISOString() };
    case 'week': return { from: new Date().toISOString(), to: add(7).toISOString() };
    case 'month': return { from: new Date().toISOString(), to: add(30).toISOString() };
    default: return {};
  }
}

/** Value for <input type="datetime-local"> from an ISO string (local time). */
export function toLocalInput(iso) {
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const sameDay = (a, b) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
