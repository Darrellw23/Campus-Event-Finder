import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { greeting, timeOnly } from '../format.js';
import { EventCard, Loading, Notice, Empty } from '../components/ui.jsx';

const CATEGORY_TILES = ['Academic', 'Career', 'Sports', 'Arts & Culture', 'Social', 'Volunteer'];

// Screen 03 — Dashboard / Home
export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api('/events'), api('/me/recommendations'), api('/me/reminders')])
      .then(([events, rec, rem]) => setData({ upcoming: events.events.slice(0, 5), rec, rem }))
      .catch((e) => setError(e.message));
  }, []);

  const search = (e) => {
    e.preventDefault();
    navigate(`/explore${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`);
  };

  return (
    <>
      <h1>{greeting()}, {user.name.split(' ')[0]}</h1>
      <p className="muted">Find something to do around campus.</p>

      <form className="search-row" role="search" onSubmit={search}>
        <label htmlFor="home-search" className="sr-only">Search events</label>
        <input id="home-search" type="search" placeholder="Search events by name, category, or location..."
          value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn btn--primary">Search</button>
      </form>

      {data?.rem.events.length > 0 && (
        <Notice>
          <strong>Reminder:</strong>{' '}
          {data.rem.events.map((e, i) => (
            <span key={e.id}>{i > 0 && ', '}<Link to={`/events/${e.id}`}>{e.title}</Link> at {timeOnly(e.start)}</span>
          ))}{' '}
          — coming up within 24 hours.
        </Notice>
      )}
      {data?.rem.cancelled?.length > 0 && (
        <Notice kind="error">
          <strong>Update:</strong> {data.rem.cancelled.map((e) => e.title).join(', ')}{' '}
          {data.rem.cancelled.length === 1 ? 'has' : 'have'} been cancelled by the organizer.
        </Notice>
      )}

      <section aria-labelledby="cats">
        <h2 id="cats">Browse Categories</h2>
        <div className="tiles">
          {CATEGORY_TILES.map((c) => (
            <Link key={c} className="tile" to={`/explore?category=${encodeURIComponent(c)}`}>{c}</Link>
          ))}
        </div>
      </section>

      {error && <Notice kind="error">{error}</Notice>}
      {!data && !error && <Loading />}

      {data && (
        <>
          <section aria-labelledby="upcoming">
            <div className="section-head">
              <h2 id="upcoming">Upcoming Events</h2>
              <Link to="/explore">See all</Link>
            </div>
            {data.upcoming.length === 0
              ? <Empty title="No upcoming events yet">Check back soon.</Empty>
              : <div className="stack">{data.upcoming.map((e) => <EventCard key={e.id} event={e} />)}</div>}
          </section>

          <section aria-labelledby="foryou">
            <div className="section-head">
              <h2 id="foryou">Recommended for You</h2>
              <Link to="/settings">Edit interests</Link>
            </div>
            {data.rec.basedOn.length === 0 ? (
              <Empty title="Pick your interests">
                <Link to="/settings">Choose event preferences</Link> and we'll suggest events for you.
              </Empty>
            ) : data.rec.events.length === 0 ? (
              <Empty title="You're all caught up">No new events in {data.rec.basedOn.join(', ')} right now.</Empty>
            ) : (
              <>
                <p className="muted small">Based on: {data.rec.basedOn.join(', ')}</p>
                <div className="stack">{data.rec.events.map((e) => <EventCard key={e.id} event={e} />)}</div>
              </>
            )}
          </section>
        </>
      )}
    </>
  );
}
