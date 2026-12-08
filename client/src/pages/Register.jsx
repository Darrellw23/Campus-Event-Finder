import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { Field, Notice } from '../components/ui.jsx';

// UML Figure 9 — Create Account (FR1)
export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', euid: '', password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => { setForm({ ...form, [k]: e.target.value }); setErrors({ ...errors, [k]: '' }); };

  function validate() {
    const e = {};
    if (!form.name.trim()) e.name = 'Enter your name';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) e.email = 'Enter a valid email address';
    if (form.euid && !/^[a-z]{2,4}\d{3,5}$/i.test(form.euid.trim())) e.euid = 'EUID should look like abc1234';
    if (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) {
      e.password = 'Use at least 8 characters with a letter and a number';
    }
    if (form.confirm !== form.password) e.confirm = 'Passwords do not match';
    return e;
  }

  async function submit(ev) {
    ev.preventDefault();
    const e = validate();
    setErrors(e); setFormError('');
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await register({ name: form.name.trim(), email: form.email.trim(), euid: form.euid.trim(), password: form.password });
      navigate('/settings', { replace: true, state: { welcome: true } });
    } catch (err) {
      if (err.status === 409) setFormError(err.message);
      else if (err.field) setErrors({ [err.field]: err.message });
      else setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const input = (id, label, props = {}, hint) => (
    <Field id={id} label={label} error={errors[id]} hint={hint}>
      <input id={id} value={form[id]} onChange={set(id)} aria-invalid={!!errors[id]}
        aria-describedby={errors[id] ? `${id}-error` : undefined} {...props} />
    </Field>
  );

  return (
    <main className="center-screen" id="main">
      <form className="auth-card" onSubmit={submit} noValidate>
        <h1>Create Account</h1>
        <p className="muted">Join to save events and get reminders.</p>
        {formError && (
          <Notice kind="error">{formError} {formError.includes('log in') && <Link to="/login">Go to Log In</Link>}</Notice>
        )}
        {input('name', 'Full name', { autoComplete: 'name' })}
        {input('email', 'UNT email', { type: 'email', autoComplete: 'email' })}
        {input('euid', 'EUID (optional)', { autoComplete: 'off' }, 'Lets you log in with your EUID too')}
        {input('password', 'Password', { type: 'password', autoComplete: 'new-password' }, 'At least 8 characters, with a letter and a number')}
        {input('confirm', 'Confirm password', { type: 'password', autoComplete: 'new-password' })}
        <button className="btn btn--primary btn--block" disabled={busy}>{busy ? 'Creating account…' : 'Create Account'}</button>
        <p className="muted center">Already have an account? <Link to="/login">Log in</Link></p>
      </form>
    </main>
  );
}
