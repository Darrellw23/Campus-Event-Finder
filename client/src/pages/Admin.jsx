import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, tokenStore } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Field, Loading, Modal, Notice, Empty } from '../components/ui.jsx';
import { activityLabel, isAlarming } from '../components/safety.jsx';

// Administrator "Risk Center": implements the Risk Management plan.
//   Risk Monitor  — risk register (part d) + live trigger indicators (§8, §9) + playbook (part c)
//   Users         — manage users/organizers; R1 deactivate, sign out, reset password
//   Security Log  — R1/R4 triggers
//   Backups       — R2 backups, restore, maintenance mode
//   Reports       — user problem reports (R1, R4, R5, R6)
const TABS = [
  ['risks', 'Risk Monitor'], ['users', 'Users'], ['security', 'Security Log'], ['backups', 'Backups & Maintenance'], ['reports', 'Reports'],
];

const when = (iso) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const HEALTH = {
  ok: ['OK', 'pill--ok', '✓'], watch: ['Watch', 'pill--watch', '!'], triggered: ['Triggered', 'pill--bad', '⚠'], manual: ['Manual', 'pill--manual', '✎'],
};
const LEVEL = { L: 'Low', M: 'Medium', H: 'High' };

function Pill({ status }) {
  const [label, cls, icon] = HEALTH[status] || HEALTH.manual;
  return <span className={`pill ${cls}`}><span aria-hidden="true">{icon}</span> {label}</span>;
}

// ---------------------------------------------------------------- Risk Monitor
function RiskEditor({ risk, onClose, onSaved }) {
  const [form, setForm] = useState({ probability: risk.probability, impact: risk.impact, status: risk.status, owner: risk.owner, notes: risk.notes });
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  async function save(e) {
    e.preventDefault();
    try { onSaved(await api(`/admin/risks/${risk.id}`, { method: 'PUT', body: form })); } catch (err) { setError(err.message); }
  }
  const sel = (k, label, opts) => (
    <Field id={`r-${k}`} label={label}>
      <select id={`r-${k}`} value={form[k]} onChange={set(k)}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
    </Field>
  );
  return (
    <Modal labelledBy="risk-edit" title={`Update ${risk.id}: ${risk.title}`} onClose={onClose}>
      <form onSubmit={save}>
        {error && <Notice kind="error">{error}</Notice>}
        <div className="form-grid">
          {sel('probability', 'Probability', [['L', 'Low'], ['M', 'Medium'], ['H', 'High']])}
          {sel('impact', 'Impact', [['L', 'Low'], ['M', 'Medium'], ['H', 'High']])}
        </div>
        {sel('status', 'Status', [['active', 'Active'], ['monitoring', 'Monitoring'], ['closed', 'Closed']])}
        <Field id="r-owner" label="Owner"><input id="r-owner" value={form.owner} onChange={set('owner')} /></Field>
        <Field id="r-notes" label="Notes"><textarea id="r-notes" rows={3} value={form.notes} onChange={set('notes')} /></Field>
        <div className="row">
          <button className="btn btn--primary">Save</button>
          <button type="button" className="btn btn--secondary" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}

function RiskMonitor() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const [editing, setEditing] = useState(null);

  const load = useCallback(() => api('/admin/risks').then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); const t = setInterval(load, 30_000); return () => clearInterval(t); }, [load]);

  if (error) return <Notice kind="error">{error}</Notice>;
  if (!data) return <Loading />;
  const { summary } = data;
  return (
    <>
      <div className="summary-tiles">
        <div className="summary-tile bad"><strong>{summary.triggered}</strong><span>Triggered</span></div>
        <div className="summary-tile watch"><strong>{summary.watch}</strong><span>Watch</span></div>
        <div className="summary-tile ok"><strong>{summary.ok}</strong><span>OK</span></div>
        <div className="summary-tile"><strong>{summary.manual}</strong><span>Tracked manually</span></div>
      </div>
      <p className="muted small">
        Indicators count the last 24 hours and refresh every 30 seconds. Last updated {when(data.generatedAt)}.{' '}
        <button className="link-btn" onClick={load}>Refresh now</button>
      </p>

      <div className="stack">
        {data.risks.map((r) => (
          <article key={r.id} className={`risk-card risk-card--${r.health}`}>
            <header className="risk-card__head">
              <div>
                <h3>{r.id}: {r.title}</h3>
                <p className="muted small">
                  Priority <strong>{r.priority}</strong> (P {LEVEL[r.probability]}, I {LEVEL[r.impact]}) | Owner: {r.owner} | Status: {r.status}
                </p>
              </div>
              <Pill status={r.health} />
            </header>

            {r.indicators.length > 0 && (
              <ul className="indicators">
                {r.indicators.map((i) => (
                  <li key={i.label} className={`indicator indicator--${i.status}`}>
                    <span>{i.label}</span>
                    <span className="indicator__value">
                      {i.value}{i.unit ? ` ${i.unit}` : ''}
                      {i.thresholds && <span className="muted"> (watch ≥{i.thresholds.watch}, trigger ≥{i.thresholds.triggered})</span>}
                    </span>
                    <Pill status={i.status} />
                  </li>
                ))}
              </ul>
            )}
            {r.notes && <p className="small"><strong>Notes:</strong> {r.notes}</p>}

            <div className="row row--tight">
              <button className="link-btn" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
                {open === r.id ? 'Hide response plan' : 'Show response plan'}
              </button>
              <button className="link-btn" onClick={() => setEditing(r)}>Update register</button>
            </div>
            {open === r.id && (
              <div className="playbook">
                <div>
                  <h4>Prevention</h4>
                  <ul>{r.playbook.prevention.map((s) => <li key={s}>{s}</li>)}</ul>
                </div>
                <div>
                  <h4>{r.health === 'triggered' ? '⚠ Do now (emergency protocol)' : 'If triggered'}</h4>
                  <ol>{r.playbook.emergency.map((s) => <li key={s}>{s}</li>)}</ol>
                </div>
                <p className="small muted">Response: {r.response}</p>
              </div>
            )}
          </article>
        ))}
      </div>

      <h2>Searches with no results (last 7 days)</h2>
      {data.zeroResultSearches.length === 0 ? <p className="muted small">None. Search looks healthy.</p> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th scope="col">Search text</th><th scope="col">Times</th><th scope="col">Last</th></tr></thead>
            <tbody>{data.zeroResultSearches.map((s) => <tr key={s.query}><td>{s.query}</td><td>{s.n}</td><td>{when(s.last)}</td></tr>)}</tbody>
          </table>
        </div>
      )}

      {editing && (
        <RiskEditor risk={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
      )}
    </>
  );
}

// ---------------------------------------------------------------- Users
function Users() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [confirm, setConfirm] = useState(null); // { user, action }
  const [temp, setTemp] = useState(null);

  useEffect(() => { api('/admin/users').then((d) => setUsers(d.users)).catch((e) => setError(e.message)); }, []);
  const replace = (u) => setUsers((list) => list.map((x) => (x.id === u.id ? u : x)));

  async function changeRole(u, role) {
    setError(''); setStatus('');
    try {
      replace(await api(`/admin/users/${u.id}/role`, { method: 'PUT', body: { role } }));
      setStatus(`${u.name} is now ${role === 'admin' ? 'an' : 'a'} ${role}.`);
    } catch (e) { setError(e.message); }
  }

  const ACTIONS = {
    suspend: { title: 'Deactivate account', text: 'They are signed out at once and cannot log in until reactivated.', button: 'Deactivate', danger: true },
    reactivate: { title: 'Reactivate account', text: 'They will be able to log in again.', button: 'Reactivate' },
    'revoke-sessions': { title: 'Sign out everywhere', text: 'Every device signed in to this account is logged out.', button: 'Sign Out Everywhere' },
    'reset-password': { title: 'Reset password', text: 'A temporary password is created and shown once. They must choose a new one when they log in. All their sessions end.', button: 'Reset Password', danger: true },
  };

  async function run() {
    const { user: u, action } = confirm;
    setConfirm(null); setError(''); setStatus('');
    try {
      const d = await api(`/admin/users/${u.id}/${action}`, { method: 'POST', body: {} });
      if (action === 'reset-password') { replace(d.user); setTemp({ name: u.name, password: d.temporaryPassword }); }
      else { replace(d); setStatus(`${ACTIONS[action].title}: done for ${u.name}.`); }
    } catch (e) { setError(e.message); }
  }

  return (
    <>
      <p className="muted">Promote organizations to organizers. If an account looks compromised (Risk R1), deactivate it, sign it out everywhere, and reset its password.</p>
      {error && <Notice kind="error">{error}</Notice>}
      {status && <Notice kind="success">{status}</Notice>}
      {!users && !error && <Loading />}
      {users && (
        <div className="table-wrap">
          <table>
            <thead><tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Last login</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Security actions</th></tr></thead>
            <tbody>
              {users.map((u) => {
                const self = u.id === me.id;
                return (
                  <tr key={u.id}>
                    <td>{u.name}{u.mustChangePassword && <span className="badge badge--warn">must change password</span>}</td>
                    <td>{u.email}</td>
                    <td>{u.lastLoginAt ? when(u.lastLoginAt) : '—'}</td>
                    <td>
                      <select aria-label={`Role for ${u.name}`} value={u.role} disabled={self} onChange={(e) => changeRole(u, e.target.value)}>
                        <option value="student">Student</option><option value="organizer">Organizer</option><option value="admin">Admin</option>
                      </select>
                    </td>
                    <td>{u.status === 'active' ? <span className="pill pill--ok">Active</span> : <span className="pill pill--bad">⚠ Deactivated</span>}</td>
                    <td className="actions">
                      {self ? <span className="muted small">You</span> : (
                        <>
                          {u.status === 'active'
                            ? <button className="link-btn danger" onClick={() => setConfirm({ user: u, action: 'suspend' })}>Deactivate</button>
                            : <button className="link-btn" onClick={() => setConfirm({ user: u, action: 'reactivate' })}>Reactivate</button>}
                          <button className="link-btn" onClick={() => setConfirm({ user: u, action: 'revoke-sessions' })}>Sign out</button>
                          <button className="link-btn" onClick={() => setConfirm({ user: u, action: 'reset-password' })}>Reset password</button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {confirm && (
        <Modal labelledBy="ua-title" title={`${ACTIONS[confirm.action].title}: ${confirm.user.name}?`} onClose={() => setConfirm(null)}>
          <p>{ACTIONS[confirm.action].text}</p>
          <div className="row">
            <button className={`btn ${ACTIONS[confirm.action].danger ? 'btn--danger' : 'btn--primary'}`} onClick={run}>{ACTIONS[confirm.action].button}</button>
            <button className="btn btn--secondary" onClick={() => setConfirm(null)}>Cancel</button>
          </div>
        </Modal>
      )}
      {temp && (
        <Modal labelledBy="tp-title" title={`Temporary password for ${temp.name}`} onClose={() => setTemp(null)}>
          <p>Give this to the user in person or through a verified channel. It is shown only once.</p>
          <p className="temp-password"><code>{temp.password}</code></p>
          <div className="row">
            <button className="btn btn--secondary" onClick={() => navigator.clipboard?.writeText(temp.password)}>Copy</button>
            <button className="btn btn--primary" onClick={() => setTemp(null)}>Done</button>
          </div>
        </Modal>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Security Log
function SecurityLog() {
  const [events, setEvents] = useState(null);
  const [error, setError] = useState('');
  const [onlyAlerts, setOnlyAlerts] = useState(false);
  const load = () => api('/admin/security-log?limit=300').then((d) => setEvents(d.events)).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  const shown = (events || []).filter((e) => !onlyAlerts || isAlarming(e.type) || /error|failed|restored|maintenance/.test(e.type));
  return (
    <>
      <div className="section-head">
        <p className="muted">Sign-ins, account changes, backups and errors. Kept for 90 days.</p>
        <div className="row row--tight">
          <label className="check"><input type="checkbox" checked={onlyAlerts} onChange={(e) => setOnlyAlerts(e.target.checked)} /> Warnings only</label>
          <button className="btn btn--secondary btn--sm" onClick={load}>Refresh</button>
        </div>
      </div>
      {error && <Notice kind="error">{error}</Notice>}
      {!events && !error && <Loading />}
      {events && shown.length === 0 && <Empty title="Nothing to show" />}
      {shown.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead><tr><th scope="col">When</th><th scope="col">Event</th><th scope="col">Account</th><th scope="col">Details</th></tr></thead>
            <tbody>
              {shown.map((e) => (
                <tr key={e.id} className={isAlarming(e.type) || /error|failed/.test(e.type) ? 'row-alarm' : ''}>
                  <td>{when(e.at)}</td>
                  <td>{isAlarming(e.type) || /error|failed/.test(e.type) ? '⚠ ' : ''}{activityLabel(e.type)}</td>
                  <td>{e.userName || e.identifier || '—'}</td>
                  <td className="small">{e.detail}{e.ip ? ` (${e.ip})` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Backups & maintenance
function Backups() {
  const [data, setData] = useState(null);
  const [maint, setMaint] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(null);
  const [verified, setVerified] = useState({});

  const load = useCallback(() => Promise.all([api('/admin/backups'), api('/admin/maintenance')])
    .then(([b, m]) => { setData(b); setMaint(m); }).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  async function act(fn, ok) {
    setBusy(true); setError(''); setStatus('');
    try { const r = await fn(); setStatus(typeof ok === 'function' ? ok(r) : ok); await load(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  const backupNow = () => act(() => api('/admin/backups', { method: 'POST' }), (r) => `Backup ${r.name} created and verified.`);
  const toggleMaint = (on) => act(() => api('/admin/maintenance', { method: 'PUT', body: { on, message } }),
    on ? 'Maintenance mode is ON. Students can browse but changes are paused.' : 'Maintenance mode is off. Everything is back to normal.');
  const verify = async (name) => {
    try { const v = await api(`/admin/backups/${encodeURIComponent(name)}/verify`); setVerified((x) => ({ ...x, [name]: v })); } catch (e) { setError(e.message); }
  };
  const restore = () => {
    const name = restoring; setRestoring(null);
    act(() => api(`/admin/backups/${encodeURIComponent(name)}/restore`, { method: 'POST', body: { confirm: name } }),
      (r) => `Restored ${r.restored}. A safety copy of the data before the restore was saved as ${r.safetyBackup}.`);
  };
  // Downloads need the auth header, so fetch as a blob.
  const download = async (name) => {
    const res = await fetch(`/api/admin/backups/${encodeURIComponent(name)}/download`, { headers: { Authorization: `Bearer ${tokenStore.get()}` } });
    if (!res.ok) { setError('Download failed'); return; }
    const url = URL.createObjectURL(await res.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    a.click(); URL.revokeObjectURL(url);
  };

  if (!data || !maint) return error ? <Notice kind="error">{error}</Notice> : <Loading />;
  const s = data.status;
  return (
    <>
      {error && <Notice kind="error">{error}</Notice>}
      {status && <Notice kind="success">{status}</Notice>}

      <section className="card">
        <h3>Maintenance mode</h3>
        <p className="muted small">Risk R2 emergency step: pause changes while you repair or restore data. Browsing, login and problem reports keep working.</p>
        {maint.on ? (
          <>
            <Notice kind="warning">ON since {when(maint.since)}{maint.by ? ` (by ${maint.by})` : ''}: “{maint.message}”</Notice>
            <button className="btn btn--primary" disabled={busy} onClick={() => toggleMaint(false)}>Turn Off Maintenance Mode</button>
          </>
        ) : (
          <>
            <Field id="mm" label="Message for students (optional)">
              <input id="mm" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="We are fixing a problem. Saving is paused for a few minutes." />
            </Field>
            <button className="btn btn--danger" disabled={busy} onClick={() => toggleMaint(true)}>Turn On Maintenance Mode</button>
          </>
        )}
      </section>

      <section className="card">
        <div className="section-head">
          <div>
            <h3>Database backups</h3>
            <p className="muted small">
              Automatic every {s.intervalHours >= 24 ? `${Math.round(s.intervalHours / 24)} day(s)` : `${s.intervalHours} h`} | Database integrity:{' '}
              <strong className={s.integrity === 'ok' ? 'success' : 'danger'}>{s.integrity === 'ok' ? '✓ ok' : `⚠ ${s.integrity}`}</strong>
              {' '}| Latest: {s.latest ? `${s.latest.ageHours} h ago` : 'none'}
              {s.overdue && <strong className="danger"> | ⚠ overdue</strong>}
            </p>
          </div>
          <button className="btn btn--primary" disabled={busy || !s.enabled} onClick={backupNow}>{busy ? 'Working…' : 'Back Up Now'}</button>
        </div>
        {!s.enabled && <Notice kind="warning">Backups are disabled on this server (no backup folder configured).</Notice>}
        {data.backups.length === 0 ? <Empty title="No backups yet">Click “Back Up Now” to create the first one.</Empty> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th scope="col">Backup</th><th scope="col">Type</th><th scope="col">Size</th><th scope="col">Check</th><th scope="col">Actions</th></tr></thead>
              <tbody>
                {data.backups.map((b) => {
                  const v = verified[b.name];
                  return (
                    <tr key={b.name}>
                      <td>{when(b.createdAt)}<br /><span className="muted small">{b.name}</span></td>
                      <td>{b.kind}</td>
                      <td>{(b.size / 1024).toFixed(0)} KB</td>
                      <td>
                        {v ? (v.ok
                          ? <span className="pill pill--ok">✓ {v.counts.users} users, {v.counts.events} events</span>
                          : <span className="pill pill--bad">⚠ {v.integrity}</span>)
                          : <button className="link-btn" onClick={() => verify(b.name)}>Verify</button>}
                      </td>
                      <td className="actions">
                        <button className="link-btn" onClick={() => download(b.name)}>Download</button>
                        <button className="link-btn danger" disabled={busy} onClick={() => setRestoring(b.name)}>Restore</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {restoring && (
        <Modal labelledBy="rs-title" title="Restore this backup?" onClose={() => setRestoring(null)}>
          <p>All users, events, saved events and reports will be replaced with the data from <strong>{restoring}</strong>.</p>
          <p>A safety backup of the current data is taken first, so you can undo this by restoring that copy.</p>
          {!maint.on && <Notice kind="warning">Tip: turn on maintenance mode first so nobody makes changes during the restore.</Notice>}
          <div className="row">
            <button className="btn btn--danger" onClick={restore}>Restore Backup</button>
            <button className="btn btn--secondary" onClick={() => setRestoring(null)}>Cancel</button>
          </div>
        </Modal>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Reports
const REPORT_LABELS = { security: 'Security', login: 'Login', search: 'Search', saving: 'Saving', 'event-info': 'Event info', other: 'Other' };
function Reports() {
  const [filter, setFilter] = useState('open');
  const [reports, setReports] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api(`/admin/reports?status=${filter}`).then((d) => setReports(d.reports)).catch((e) => setError(e.message)), [filter]);
  useEffect(() => { setReports(null); load(); }, [load]);
  const resolve = async (id) => { try { await api(`/admin/reports/${id}/resolve`, { method: 'POST' }); load(); } catch (e) { setError(e.message); } };
  return (
    <>
      <div className="section-head">
        <p className="muted">Problems reported by users. Open reports raise the matching risk's indicator.</p>
        <div className="segmented" role="tablist" aria-label="Report status">
          {['open', 'resolved', 'all'].map((f) => (
            <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}>{f[0].toUpperCase() + f.slice(1)}</button>
          ))}
        </div>
      </div>
      {error && <Notice kind="error">{error}</Notice>}
      {!reports && !error && <Loading />}
      {reports?.length === 0 && <Empty title={filter === 'open' ? 'No open reports 🎉' : 'No reports'} />}
      <div className="stack">
        {reports?.map((r) => (
          <article key={r.id} className={`report-card${r.category === 'security' ? ' is-security' : ''}`}>
            <div>
              <p className="small muted">
                #{r.id} | <strong>{r.category === 'security' ? '⚠ ' : ''}{REPORT_LABELS[r.category]}</strong> | {when(r.createdAt)}
                {r.user && <> | {r.user.name} ({r.user.email})</>}
                {r.event && <> | about <a href={`/events/${r.event.id}`}>{r.event.title}</a></>}
              </p>
              <p>{r.message}</p>
            </div>
            {r.status === 'open'
              ? <button className="btn btn--secondary btn--sm" onClick={() => resolve(r.id)}>Mark Resolved</button>
              : <span className="pill pill--ok">✓ Resolved</span>}
          </article>
        ))}
      </div>
    </>
  );
}

export default function Admin() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'risks';
  return (
    <div className="admin">
      <h1>Admin Risk Center</h1>
      <p className="muted">Monitor and respond to the risks in our Risk Management plan.</p>
      <div className="tabs" role="tablist" aria-label="Admin sections">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setParams({ tab: k })}>{label}</button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === 'risks' && <RiskMonitor />}
        {tab === 'users' && <Users />}
        {tab === 'security' && <SecurityLog />}
        {tab === 'backups' && <Backups />}
        {tab === 'reports' && <Reports />}
      </div>
    </div>
  );
}
