import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, qs } from '../api.js';
import { dateRange } from '../format.js';
import { EventCard, Loading, Notice, Empty } from '../components/ui.jsx';
import { ReportProblem } from '../components/safety.jsx';

const DATE_OPTIONS = [
  ['', 'Any date'], ['today', 'Today'], ['tomorrow', 'Tomorrow'], ['week', 'This week'], ['month', 'Next 30 days'],
];

// Screen 04 — Explore Events (FR-01 search, UC-03 filter)
export default function Explore() {
  const [params, setParams] = useSearchParams();
  const [meta, setMeta] = useState({ categories: [], eventTypes: [], locations: [] });
  const [q, setQ] = useState(params.get('q') || '');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [reporting, setReporting] = useState(false);

  const filters = {
    q: params.get('q') || '', category: params.get('category') || '', location: params.get('location') || '',
    type: params.get('type') || '', date: params.get('date') || '',
  };
  const key = params.toString();

  useEffect(() => { api('/events/meta').then(setMeta).catch(() => {}); }, []);
  useEffect(() => { setQ(params.get('q') || ''); }, [key]); // keep box in sync with back/forward

  useEffect(() => {
    let live = true;
    setResult(null); setError('');
    const { date, ...rest } = filters;
    api(`/events${qs({ ...rest, ...dateRange(date) })}`)
      .then((d) => live && setResult(d))
      .catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [key]);

  const update = (k, v) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v); else next.delete(k);
    setParams(next);
  };
  const active = Object.values(filters).some(Boolean);

  return (
    <>
      <h1>Explore Events</h1>
      <form className="search-row" role="search" onSubmit={(e) => { e.preventDefault(); update('q', q.trim()); }}>
        <label htmlFor="explore-search" className="sr-only">Search events</label>
        <input id="explore-search" type="search" placeholder="Search events..." value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn btn--primary">Search</button>
      </form>

      <div className="filters" role="group" aria-label="Filters">
        <label className="select">
          <span className="sr-only">Date</span>
          <select value={filters.date} onChange={(e) => update('date', e.target.value)} aria-label="Date">
            {DATE_OPTIONS.map(([v, l]) => <option key={v} value={v}>{v ? l : 'Date'}</option>)}
          </select>
        </label>
        <label className="select">
          <select value={filters.category} onChange={(e) => update('category', e.target.value)} aria-label="Category">
            <option value="">Category</option>
            {meta.categories.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="select">
          <select value={filters.location} onChange={(e) => update('location', e.target.value)} aria-label="Location">
            <option value="">Location</option>
            {meta.locations.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="select">
          <select value={filters.type} onChange={(e) => update('type', e.target.value)} aria-label="Event type">
            <option value="">Event Type</option>
            {meta.eventTypes.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        {active && <button type="button" className="link-btn" onClick={() => setParams({})}>Clear all</button>}
      </div>

      {error && <Notice kind="error">{error}</Notice>}
      {!result && !error && <Loading label="Finding events…" />}
      {result && (
        <>
          <p className="muted small" aria-live="polite">{result.count} {result.count === 1 ? 'event' : 'events'} found</p>
          {result.count === 0 ? (
            <Empty title="No events match your search">
              Try a different keyword or clear some filters.{' '}
              Expected to find something? <button className="link-btn" onClick={() => setReporting(true)}>Report a search problem</button>
            </Empty>
          ) : (
            <div className="stack">{result.events.map((e) => <EventCard key={e.id} event={e} />)}</div>
          )}
        </>
      )}
      {reporting && <ReportProblem defaultCategory="search" onClose={() => setReporting(false)} />}
    </>
  );
}
