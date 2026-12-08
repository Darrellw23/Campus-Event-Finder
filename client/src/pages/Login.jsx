import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { returnPath } from '../returnPath.js';
import { Field, Notice } from '../components/ui.jsx';
import { StatusBanner } from '../components/safety.jsx';

// Screen 02 — Login. "Error messages appear beside the affected field."
export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ identifier: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showForgot, setShowForgot] = useState(false);

  const set = (k) => (e) => { setForm({ ...form, [k]: e.target.value }); setErrors({ ...errors, [k]: '' }); };

  async function submit(e) {
    e.preventDefault();
    const next = {};
    if (!form.identifier.trim()) next.identifier = 'Enter your UNT email or EUID';
    if (!form.password) next.password = 'Enter your password';
    setErrors(next); setFormError('');
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await login(form.identifier.trim(), form.password);
      navigate(returnPath(location.state), { replace: true });
    } catch (err) {
      if (err.field) setErrors({ [err.field]: err.message }); else setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="center-screen" id="main">
      <div className="fixed-top"><StatusBanner /></div>
      <form className="auth-card" onSubmit={submit} noValidate>
        <h1>Welcome Back</h1>
        <p className="muted">Log in to discover campus events.</p>
        {formError && <Notice kind="error">{formError}</Notice>}
        <Field id="identifier" label="UNT Email / EUID" error={errors.identifier}>
          <input id="identifier" autoComplete="username" value={form.identifier} onChange={set('identifier')}
            aria-invalid={!!errors.identifier} aria-describedby={errors.identifier ? 'identifier-error' : undefined} />
        </Field>
        <Field id="password" label="Password" error={errors.password}>
          <input id="password" type="password" autoComplete="current-password" value={form.password} onChange={set('password')}
            aria-invalid={!!errors.password} aria-describedby={errors.password ? 'password-error' : undefined} />
        </Field>
        <button type="button" className="link-btn align-right" onClick={() => setShowForgot((v) => !v)} aria-expanded={showForgot}>
          Forgot password?
        </button>
        {showForgot && (
          <Notice>Contact the UNT IT Help Desk or reset your EUID password at the UNT account portal, then log in here.</Notice>
        )}
        <button className="btn btn--primary btn--block" disabled={busy}>{busy ? 'Logging in…' : 'Log In'}</button>
        <p className="muted center">New here? <Link to="/register">Create an account</Link></p>
      </form>
    </main>
  );
}
