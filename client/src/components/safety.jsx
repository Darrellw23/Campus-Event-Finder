// Risk-mitigation UI pieces shared across pages.
import { useCallback, useEffect, useId, useState } from 'react';
import { api, onConnectionProblem } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Field, Modal, Notice } from './ui.jsx';

/**
 * R3 server downtime + R2 maintenance mode: tells users when the server can't
 * be reached or when changes are paused, and recovers on its own.
 */
export function StatusBanner() {
  const [state, setState] = useState({ offline: false, maintenance: null });
  const [checking, setChecking] = useState(false);

  const check = useCallback(async () => {
    setChecking(true);
    try {
      const res = await fetch('/api/health');
      const h = await res.json();
      setState({ offline: false, maintenance: h.maintenance?.on ? h.maintenance.message : null });
    } catch {
      setState((s) => ({ ...s, offline: true }));
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    check();
    const unsubscribe = onConnectionProblem((kind) => {
      if (kind === 'offline') setState((s) => ({ ...s, offline: true }));
      else check();
    });
    const timer = setInterval(check, 60_000);
    const online = () => check();
    window.addEventListener('online', online);
    return () => { unsubscribe(); clearInterval(timer); window.removeEventListener('online', online); };
  }, [check]);

  // Poll faster while offline so the banner clears soon after the server returns.
  useEffect(() => {
    if (!state.offline) return undefined;
    const t = setInterval(check, 10_000);
    return () => clearInterval(t);
  }, [state.offline, check]);

  if (state.offline) {
    return (
      <div className="status-banner status-banner--error" role="alert">
        <span>⚠ Can't reach Campus Event Finder right now. Your saved events are safe. We'll reconnect automatically.</span>
        <button className="btn btn--sm btn--secondary" onClick={check} disabled={checking}>{checking ? 'Checking…' : 'Retry now'}</button>
      </div>
    );
  }
  if (state.maintenance) {
    return (
      <div className="status-banner status-banner--warn" role="status">
        <span>🛠 Maintenance: {state.maintenance}</span>
      </div>
    );
  }
  return null;
}

const CATEGORIES = [
  ['search', 'Search results are missing or wrong'],
  ['event-info', 'Event information is incorrect'],
  ['saving', "Saving events doesn't work"],
  ['login', 'Trouble logging in or with my account'],
  ['security', 'Security concern (e.g. someone else used my account, exposed info)'],
  ['other', 'Something else'],
];

/** "Report a problem": feeds the admin risk monitor (R1, R4, R5, R6 triggers). */
export function ReportProblem({ onClose, defaultCategory = 'other', event = null }) {
  const [category, setCategory] = useState(defaultCategory);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const id = useId();

  async function submit(e) {
    e.preventDefault();
    if (message.trim().length < 5) { setError('Please describe the problem (at least 5 characters).'); return; }
    setBusy(true); setError('');
    try {
      const r = await api('/me/reports', { method: 'POST', body: { category, message: message.trim(), eventId: event?.id ?? null }, retries: 1 });
      setDone(r.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal labelledBy={`${id}-t`} title="Report a problem" onClose={onClose}>
      {done ? (
        <>
          <Notice kind="success">Thanks! Report #{done} was sent to the Campus Event Finder team.</Notice>
          {category === 'security' && (
            <p className="small">While we look into it, change your password in Settings. That also signs you out on other devices.</p>
          )}
          <div className="row"><button className="btn btn--primary" onClick={onClose}>Close</button></div>
        </>
      ) : (
        <form onSubmit={submit} noValidate>
          {event && <p className="muted small">About: <strong>{event.title}</strong></p>}
          <Field id={`${id}-c`} label="What's wrong?">
            <select id={`${id}-c`} value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
          <Field id={`${id}-m`} label="Details" error={error}>
            <textarea id={`${id}-m`} rows={4} value={message} maxLength={1000}
              onChange={(e) => { setMessage(e.target.value); setError(''); }}
              placeholder="What did you do, and what happened?" aria-invalid={!!error} />
          </Field>
          <div className="row">
            <button className="btn btn--primary" disabled={busy}>{busy ? 'Sending…' : 'Send Report'}</button>
            <button type="button" className="btn btn--secondary" onClick={onClose}>Cancel</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

/** Change-password form used in Settings and on the forced reset page (R1). */
export function PasswordForm({ onDone, submitLabel = 'Change Password', requireNote }) {
  const { changePassword } = useAuth();
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState(false);
  const set = (k) => (e) => { setForm({ ...form, [k]: e.target.value }); setErrors({ ...errors, [k]: '' }); setOk(false); };

  async function submit(e) {
    e.preventDefault();
    const errs = {};
    if (!form.current) errs.current = 'Enter your current password';
    if (form.next.length < 8 || !/[A-Za-z]/.test(form.next) || !/\d/.test(form.next)) errs.next = 'Use at least 8 characters with a letter and a number';
    if (form.next && form.next === form.current) errs.next = 'Choose a new password';
    if (form.confirm !== form.next) errs.confirm = 'Passwords do not match';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      await changePassword(form.current, form.next);
      setForm({ current: '', next: '', confirm: '' });
      setOk(true);
      onDone?.();
    } catch (err) {
      const map = { currentPassword: 'current', newPassword: 'next' };
      setErrors({ [map[err.field] || 'current']: err.message });
    } finally {
      setBusy(false);
    }
  }

  const input = (k, label, auto) => (
    <Field id={`pw-${k}`} label={label} error={errors[k]}>
      <input id={`pw-${k}`} type="password" autoComplete={auto} value={form[k]} onChange={set(k)} aria-invalid={!!errors[k]} />
    </Field>
  );
  return (
    <form onSubmit={submit} noValidate>
      {requireNote}
      {input('current', 'Current password', 'current-password')}
      {input('next', 'New password', 'new-password')}
      {input('confirm', 'Confirm new password', 'new-password')}
      {ok && <Notice kind="success">Password changed. Other devices have been signed out.</Notice>}
      <button className="btn btn--primary" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
    </form>
  );
}

const ACTIVITY_LABELS = {
  login_success: 'Signed in',
  login_failed: 'Failed sign-in attempt',
  login_locked: 'Sign-in locked after repeated failures',
  login_suspended: 'Sign-in blocked (account deactivated)',
  register: 'Account created',
  password_changed: 'Password changed',
  account_suspended: 'Account deactivated by an administrator',
  account_reactivated: 'Account reactivated',
  sessions_revoked: 'Signed out of all devices by an administrator',
  password_reset_by_admin: 'Password reset by an administrator',
  role_changed: 'Role changed',
};
export const activityLabel = (type) => ACTIVITY_LABELS[type] || type.replace(/_/g, ' ');
export const isAlarming = (type) => ['login_failed', 'login_locked', 'login_suspended', 'account_suspended', 'password_reset_by_admin', 'sessions_revoked'].includes(type);
