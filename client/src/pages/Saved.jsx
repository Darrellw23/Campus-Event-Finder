import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { sameDay, timeOnly } from '../format.js';
import { EventCard, Loading, Modal, Notice, Empty } from '../components/ui.jsx';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// Calendar View requirement: saved events shown on a month grid.
function MonthCalendar({ events }) {
  const [cursor, setCursor] = useState(() => {
    const first = events.find((e) => new Date(e.end) >= new Date());
    const d = first ? new Date(first.start) : new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const days = useMemo(() => {
    const start = new Date(cursor); start.setDate(1 - cursor.getDay());
    return Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  }, [cursor]);
  const move = (n) => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + n, 1));
  const label = cursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const today = new Date();

  return (
    <div className="calendar">
      <div className="calendar__head">
        <button className="btn btn--secondary btn--sm" onClick={() => move(-1)} aria-label="Previous month">‹</button>
        <h2 aria-live="polite">{label}</h2>
        <button className="btn btn--secondary btn--sm" onClick={() => move(1)} aria-label="Next month">›</button>
      </div>
      <div className="calendar__grid" role="grid" aria-label={`Saved events, ${label}`}>
        {WEEKDAYS.map((d) => <div key={d} className="calendar__dow" role="columnheader">{d}</div>)}
        {days.map((d) => {
          const dayEvents = events.filter((e) => sameDay(new Date(e.start), d));
          const outside = d.getMonth() !== cursor.getMonth();
          return (
            <div key={d.toISOString()} role="gridcell"
              className={`calendar__cell${outside ? ' is-outside' : ''}${sameDay(d, today) ? ' is-today' : ''}`}>
              <span className="calendar__date">{d.getDate()}</span>
              {dayEvents.map((e) => (
                <Link key={e.id} to={`/events/${e.id}`} className={`calendar__event${e.status === 'cancelled' ? ' is-cancelled' : ''}`}>
                  <span>{timeOnly(e.start)}</span> {e.title}
                </Link>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Screen 06 — Saved Events (FR6, Personal Event List, Calendar View)
export default function Saved() {
  const [events, setEvents] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(new Set());
  const [confirm, setConfirm] = useState(false);
  const [view, setView] = useState('list');
  const [status, setStatus] = useState('');

  const load = () => api('/me/saved').then((d) => setEvents(d.events)).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const toggle = (id, on) => {
    const next = new Set(selected);
    if (on) next.add(id); else next.delete(id);
    setSelected(next);
  };

  async function removeSelected() {
    setConfirm(false);
    try {
      const { removed } = await api('/me/saved/remove', { method: 'POST', body: { eventIds: [...selected] }, retries: 2 });
      setStatus(`Removed ${removed} ${removed === 1 ? 'event' : 'events'}.`);
      setSelected(new Set());
      load();
    } catch (e) {
      setError(e.message);
    }
  }

  const now = new Date();
  const upcoming = events?.filter((e) => new Date(e.end) >= now) || [];
  const past = events?.filter((e) => new Date(e.end) < now) || [];

  return (
    <>
      <div className="section-head">
        <div>
          <h1>Saved Events</h1>
          <p className="muted">Events you've bookmarked for later.</p>
        </div>
        <div className="segmented" role="tablist" aria-label="View">
          <button role="tab" aria-selected={view === 'list'} onClick={() => setView('list')}>List</button>
          <button role="tab" aria-selected={view === 'calendar'} onClick={() => setView('calendar')}>Calendar</button>
        </div>
      </div>

      {error && <Notice kind="error">{error}</Notice>}
      {status && <Notice kind="success">{status}</Notice>}
      {!events && !error && <Loading />}

      {events && events.length === 0 && (
        <Empty title="No saved events yet"><Link to="/explore">Explore events</Link> and tap “Save Event” to keep them here.</Empty>
      )}

      {events && events.length > 0 && view === 'calendar' && <MonthCalendar events={events} />}

      {events && events.length > 0 && view === 'list' && (
        <>
          <div className="stack">
            {upcoming.map((e) => (
              <EventCard key={e.id} event={e} selectable selected={selected.has(e.id)} onSelect={(on) => toggle(e.id, on)} />
            ))}
          </div>
          {past.length > 0 && (
            <>
              <h2>Past events</h2>
              <div className="stack">
                {past.map((e) => (
                  <EventCard key={e.id} event={e} selectable selected={selected.has(e.id)} onSelect={(on) => toggle(e.id, on)} />
                ))}
              </div>
            </>
          )}
          <div className="row">
            <button className="btn btn--secondary" disabled={selected.size === 0} onClick={() => setConfirm(true)}>
              Remove Selected{selected.size > 0 ? ` (${selected.size})` : ''}
            </button>
          </div>
          <p className="hint">Removing an event asks for confirmation to prevent mistakes.</p>
        </>
      )}

      {confirm && (
        <Modal labelledBy="rm-title" title={`Remove ${selected.size} saved ${selected.size === 1 ? 'event' : 'events'}?`} onClose={() => setConfirm(false)}>
          <p>You can save them again later from Explore.</p>
          <div className="row">
            <button className="btn btn--danger" onClick={removeSelected}>Remove</button>
            <button className="btn btn--secondary" onClick={() => setConfirm(false)}>Keep</button>
          </div>
        </Modal>
      )}
    </>
  );
}
