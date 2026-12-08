import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { api } from '../api.js';
import { Notice, Toggle } from '../components/ui.jsx';
import { PasswordForm, activityLabel, isAlarming } from '../components/safety.jsx';

const CATEGORIES = ['Academic', 'Career', 'Sports', 'Arts & Culture', 'Social', 'Volunteer'];

// Screen 07 — Settings & Profile (+ log out, FR3)
export default function Settings() {
  const { user, prefs, savePrefs, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState(prefs);
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [activity, setActivity] = useState(null);

  const loadActivity = () => api('/me/activity').then((d) => setActivity(d.events)).catch(() => setActivity([]));
  useEffect(() => { loadActivity(); }, []);
  useEffect(() => {
    if (location.hash === '#security') document.getElementById('security')?.scrollIntoView();
  }, [location.hash]);

  useEffect(() => setForm(prefs), [prefs]);

  const set = (k) => (v) => { setForm({ ...form, [k]: v }); setStatus(null); };
  const toggleCat = (c) => set('categories')(
    form.categories.includes(c) ? form.categories.filter((x) => x !== c) : [...form.categories, c],
  );

  async function save() {
    setBusy(true);
    try {
      await savePrefs(form);
      setStatus({ kind: 'success', text: 'Settings saved.' });
    } catch (e) {
      setStatus({ kind: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Settings &amp; Profile</h1>
      {location.state?.welcome && (
        <Notice kind="success">Welcome, {user.name.split(' ')[0]}! Pick the kinds of events you like so we can recommend some.</Notice>
      )}

      <section className="card profile">
        <div>
          <p className="profile__name">{user.name}</p>
          <p className="muted small">{user.email}{user.euid ? ` • EUID ${user.euid}` : ''} • {user.role[0].toUpperCase() + user.role.slice(1)}</p>
        </div>
        <button className="btn btn--secondary" onClick={() => { logout(); navigate('/', { replace: true }); }}>Log Out</button>
      </section>

      <div className="settings-grid">
        <fieldset>
          <legend>Event Preferences</legend>
          {CATEGORIES.map((c) => (
            <label key={c} className="check">
              <input type="checkbox" checked={form.categories.includes(c)} onChange={() => toggleCat(c)} /> {c}
            </label>
          ))}
        </fieldset>

        <fieldset>
          <legend>Notifications</legend>
          <Toggle label="Event reminders" description="Reminder on Home for saved events within 24 hours"
            checked={form.notifyReminders} onChange={set('notifyReminders')} />
          <Toggle label="Saved event updates" description="Tell me when a saved event is cancelled"
            checked={form.notifyUpdates} onChange={set('notifyUpdates')} />
          <Toggle label="Weekly recommendations" checked={form.notifyWeekly} onChange={set('notifyWeekly')} />
        </fieldset>
      </div>

      <fieldset>
        <legend>Accessibility</legend>
        <p className="muted small">High-contrast controls, readable typography, clear labels, and text alternatives for color-coded information.</p>
        <Toggle label="Large text" description="Increase font size across the app" checked={form.largeText} onChange={set('largeText')} />
        <Toggle label="Reduce motion" description="Turn off animations and transitions" checked={form.reduceMotion} onChange={set('reduceMotion')} />
        <Toggle label="High contrast" description="Stronger borders and darker text" checked={form.highContrast} onChange={set('highContrast')} />
      </fieldset>

      {status && <Notice kind={status.kind}>{status.text}</Notice>}
      <button className="btn btn--primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save Settings'}</button>

      {/* R1 security breaches: change password + review recent account activity */}
      <section id="security" aria-labelledby="security-h" className="security-section">
        <h2 id="security-h">Account Security</h2>
        <div className="settings-grid">
          <fieldset>
            <legend>Change password</legend>
            <p className="muted small">Changing your password signs you out on every other device.</p>
            <PasswordForm onDone={loadActivity} />
          </fieldset>
          <fieldset>
            <legend>Recent activity</legend>
            {!activity && <p className="muted small">Loading…</p>}
            {activity?.length === 0 && <p className="muted small">No activity recorded yet.</p>}
            {activity?.length > 0 && (
              <ul className="activity">
                {activity.slice(0, 8).map((a) => (
                  <li key={a.id} className={isAlarming(a.type) ? 'is-alarm' : ''}>
                    <span>{isAlarming(a.type) ? '⚠ ' : '✓ '}{activityLabel(a.type)}</span>
                    <time dateTime={a.at}>{new Date(a.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</time>
                  </li>
                ))}
              </ul>
            )}
            <p className="hint">See something you don't recognize? Change your password and use “Report a problem” below.</p>
          </fieldset>
        </div>
      </section>
    </>
  );
}
