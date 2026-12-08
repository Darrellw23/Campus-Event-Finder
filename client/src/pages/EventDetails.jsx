import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { longWhen, shortWhen } from '../format.js';
import { Loading, Modal, Notice } from '../components/ui.jsx';
import { ReportProblem } from '../components/safety.jsx';

// Screen 05 — Event Details, Screen 08 — Save Confirmation
export default function EventDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [event, setEvent] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [status, setStatus] = useState('');
  const [reporting, setReporting] = useState(false);

  const load = useCallback(() => {
    api(`/events/${id}`).then(setEvent).catch((e) => setError(e.message));
  }, [id]);
  useEffect(load, [load]);

  async function toggleSave() {
    setBusy(true); setStatus('');
    try {
      if (event.saved) {
        await api(`/me/saved/${event.id}`, { method: 'DELETE', retries: 2 });
        setEvent({ ...event, saved: false });
        setStatus('Removed from your saved events.');
      } else {
        await api(`/me/saved/${event.id}`, { method: 'POST', retries: 2 }); // R6: safe to retry
        setEvent({ ...event, saved: true });
        setConfirmOpen(true);
      }
    } catch (e) {
      setStatus(e.maintenance ? e.message : `${e.message} Your other saved events are not affected.`);
    } finally {
      setBusy(false);
    }
  }

  if (error) {
    return (
      <>
        <Link to="/explore" className="back-link">← Back to Explore</Link>
        <Notice kind="error">{error}</Notice>
      </>
    );
  }
  if (!event) return <Loading />;
  const cancelled = event.status === 'cancelled';

  return (
    <>
      <button type="button" className="back-link link-btn" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/explore'))}>
        ← Back to Explore
      </button>

      <header className="detail-hero">
        <h1>{event.title}</h1>
        <p className="muted">{event.category} • {event.eventType} • {event.organizer}</p>
        <p className="detail-hero__when">{longWhen(event.start, event.end)}</p>
        <p>{event.location}</p>
        {cancelled && <span className="badge badge--error">This event has been cancelled</span>}
      </header>

      {event.conflicts?.length > 0 && !cancelled && (
        <Notice kind="warning">
          <strong>Schedule conflict:</strong> this overlaps with{' '}
          {event.conflicts.map((c, i) => (
            <span key={c.id}>{i > 0 && ', '}<Link to={`/events/${c.id}`}>{c.title}</Link> ({shortWhen(c.start)})</span>
          ))}
          , which you already saved.
        </Notice>
      )}

      <section aria-labelledby="about">
        <h2 id="about">About this event</h2>
        <p>{event.description}</p>
        <p className="muted small">Organizer: {event.organizer}</p>
      </section>

      {event.accessibility.length > 0 && (
        <section aria-labelledby="access">
          <h2 id="access">Accessibility</h2>
          <ul className="chips">{event.accessibility.map((a) => <li key={a} className="chip">✓ {a}</li>)}</ul>
        </section>
      )}

      <div className="row">
        {!cancelled && (
          <button className={`btn ${event.saved ? 'btn--secondary' : 'btn--primary'}`} onClick={toggleSave} disabled={busy}
            aria-pressed={event.saved}>
            {event.saved ? '✓ Saved — Remove' : 'Save Event'}
          </button>
        )}
        <a className="btn btn--secondary" href={`/api/events/${event.id}/ics`} download={`${event.title}.ics`}>
          Add to Calendar
        </a>
      </div>
      <p className="hint" role="status">{status || 'Saved feedback appears immediately after the action.'}</p>
      <p className="small">
        <button className="link-btn" onClick={() => setReporting(true)}>Report incorrect event information</button>
      </p>
      {reporting && <ReportProblem event={event} defaultCategory="event-info" onClose={() => setReporting(false)} />}

      {confirmOpen && (
        <Modal labelledBy="saved-title" onClose={() => setConfirmOpen(false)}>
          <h2 id="saved-title" className="modal__title success">✓ Event Saved</h2>
          <p>This event has been added to your Saved Events.</p>
          <div className="row">
            <Link className="btn btn--primary" to="/saved">View Saved Events</Link>
            <button className="btn btn--secondary" onClick={() => { setConfirmOpen(false); navigate('/explore'); }}>
              Continue Browsing
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
