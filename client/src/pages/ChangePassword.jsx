import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { Notice } from '../components/ui.jsx';
import { PasswordForm } from '../components/safety.jsx';

// R1 emergency "change passwords": shown after an administrator reset.
export default function ChangePassword() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <main className="center-screen" id="main">
      <div className="auth-card">
        <h1>Choose a new password</h1>
        <p className="muted">Hi {user.name.split(' ')[0]}, your password was reset by an administrator to protect your account.</p>
        <PasswordForm
          submitLabel="Save and Continue"
          requireNote={<Notice>Enter the temporary password you were given as your current password.</Notice>}
          onDone={() => navigate('/home', { replace: true })}
        />
        <p className="muted center small"><button className="link-btn" onClick={logout}>Log out instead</button></p>
      </div>
    </main>
  );
}
