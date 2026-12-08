import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { toLocalInput } from '../format.js';
import { EventCard, Field, Loading, Modal, Notice, Empty } from '../components/ui.jsx';

const CATEGORIES = ['Academic', 'Career', 'Sports', 'Arts & Culture', 'Social', 'Volunteer'];
const TYPES = ['In person', 'Online', 'Hybrid'];

function blank() {
  const start = new Date(Date.now() + 86400e3); start.setMinutes(0, 0, 0); start.setHours(15);
  const end = new Date(start.getTime() + 3600e3);
  return {
    title: '', description: '', category: 'Academic', eventType: 'In person', location: '',
    start: toLocalInput(start.toISOString()), end: toLocalInput(end.toISOString()), accessibility: '',
  };
}

function EventForm({ initial, onCancel, onSaved }) {
  const [form, setForm] = useState(initial.id ? {
    ...initial, start: toLocalInput(initial.start), end: toLocalInput(initial.end), accessibility: initial.accessibility.join('; '),
  } : blank());
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => { setForm({ ...form, [k]: e.target.value }); setErrors({ ...errors, [k]: '' }); };

  async function submit(e) {
    e.preventDefault();
    const errs = {};
    for (const k of ['title', 'description', 'location']) if (!form[k].trim()) errs[k] = 'Required';
    if (!form.start) errs.start = 'Required';
    if (!form.end) errs.end = 'Required';
    if (form.start && form.end && new Date(form.end) <= new Date(form.start)) errs.end = 'End must be after start';
    setErrors(errs); setFormError('');
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const body = { ...form, start: new Date(form.start).toISOString(), end: new Date(form.end).toISOString() };
      const saved = await api(initial.id ? `/events/${initial.id}` : '/events', { method: initial.id ? 'PUT' : 'POST', body });
      onSaved(saved, !initial.id);
    } catch (err) {
      if (err.field) setErrors({ [err.field]: err.message }); else setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const err = (k) => ({ 'aria-invalid': !!errors[k], 'aria-describedby': errors[k] ? `${k}-error` : undefined });
  return (
    <form onSubmit={submit} noValidate className="event-form">
      {formError && <Notice kind="error">{formError}</Notice>}
      <Field id="title" label="Event name" error={errors.title}><input id="title" value={form.title} onChange={set('title')} {...err('title')} /></Field>
      <Field id="description" label="Description" error={errors.description}>
        <textarea id="description" rows={4} value={form.description} onChange={set('description')} {...err('description')} />
      </Field>
      <div className="form-grid">
        <Field id="category" label="Category">
          <select id="category" value={form.category} onChange={set('category')}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
        </Field>
        <Field id="eventType" label="Event type">
          <select id="eventType" value={form.eventType} onChange={set('eventType')}>{TYPES.map((c) => <option key={c}>{c}</option>)}</select>
        </Field>
        <Field id="start" label="Starts" error={errors.start}><input id="start" type="datetime-local" value={form.start} onChange={set('start')} {...err('start')} /></Field>
        <Field id="end" label="Ends" error={errors.end}><input id="end" type="datetime-local" value={form.end} onChange={set('end')} {...err('end')} /></Field>
      </div>
      <Field id="location" label="Location" error={errors.location}><input id="location" value={form.location} onChange={set('location')} {...err('location')} /></Field>
      <Field id="accessibility" label="Accessibility details (optional)" hint="Separate with semicolons, e.g. Wheelchair accessible; ASL available on request">
        <input id="accessibility" value={form.accessibility} onChange={set('accessibility')} />
      </Field>
      <div className="row">
        <button className="btn btn--primary" disabled={busy}>{busy ? 'Saving…' : initial.id ? 'Save Changes' : 'Create Event'}</button>
        <button type="button" className="btn btn--secondary" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

// Organizer: UC-04 Create Event, UC-05 Manage Event
export default function Manage() {
  const [events, setEvents] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [status, setStatus] = useState('');

  const load = () => api('/me/events').then((d) => setEvents(d.events)).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  async function doCancel() {
    const ev = cancelling; setCancelling(null);
    try {
      await api(`/events/${ev.id}/cancel`, { method: 'POST' });
      setStatus(`“${ev.title}” was cancelled. Students who saved it will see an update.`);
      load();
    } catch (e) { setError(e.message); }
  }

  return (
    <>
      <div className="section-head">
        <div>
          <h1>My Events</h1>
          <p className="muted">Create and manage the events you organize.</p>
        </div>
        <button className="btn btn--primary" onClick={() => setEditing({})}>+ Create Event</button>
      </div>
      {error && <Notice kind="error">{error}</Notice>}
      {status && <Notice kind="success">{status}</Notice>}
      {!events && !error && <Loading />}
      {events?.length === 0 && <Empty title="You haven't created any events">Use “Create Event” to publish your first one.</Empty>}
      {events?.length > 0 && (
        <div className="stack">
          {events.map((e) => (
            <EventCard key={e.id} event={e} footer={e.status === 'active' && (
              <div className="row row--tight">
                <button className="link-btn" onClick={() => setEditing(e)}>Edit</button>
                <button className="link-btn danger" onClick={() => setCancelling(e)}>Cancel event</button>
              </div>
            )} />
          ))}
        </div>
      )}

      {editing && (
        <Modal labelledBy="ev-form-title" title={editing.id ? 'Edit Event' : 'Create Event'} onClose={() => setEditing(null)}>
          <EventForm initial={editing} onCancel={() => setEditing(null)} onSaved={(ev, created) => {
            setEditing(null);
            setStatus(created ? `“${ev.title}” is now live for students.` : `“${ev.title}” was updated.`);
            load();
          }} />
        </Modal>
      )}
      {cancelling && (
        <Modal labelledBy="cx-title" title={`Cancel “${cancelling.title}”?`} onClose={() => setCancelling(null)}>
          <p>The event will be hidden from search and marked cancelled for anyone who saved it. This cannot be undone.</p>
          <div className="row">
            <button className="btn btn--danger" onClick={doCancel}>Cancel Event</button>
            <button className="btn btn--secondary" onClick={() => setCancelling(null)}>Keep Event</button>
          </div>
        </Modal>
      )}
    </>
  );
}
