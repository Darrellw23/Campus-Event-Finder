import { useState } from 'react';
import { NavLink, Outlet, Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { ReportProblem, StatusBanner } from './safety.jsx';
import { Notice } from './ui.jsx';

const Icon = ({ d }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
);
const ICONS = {
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  explore: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm10 17-5-5',
  saved: 'M6 3h12v18l-6-4-6 4z',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.5 7.5 0 0 0-2-1.2L14.5 2h-5l-.4 2.6a7.5 7.5 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.5 7.5 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7.5 7.5 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z',
  manage: 'M4 5h16v14H4zM4 9h16M8 3v4M16 3v4M9 14h6',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm13 10v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
};

export default function Layout() {
  const { user, securityNotice, dismissSecurityNotice } = useAuth();
  const [reporting, setReporting] = useState(false);
  const links = [
    { to: '/home', label: 'Home', icon: 'home' },
    { to: '/explore', label: 'Explore', icon: 'explore' },
    { to: '/saved', label: 'Saved', icon: 'saved' },
    ...(user?.role === 'organizer' || user?.role === 'admin' ? [{ to: '/manage', label: 'My Events', icon: 'manage' }] : []),
    ...(user?.role === 'admin' ? [{ to: '/admin', label: 'Admin', icon: 'users' }] : []),
    { to: '/settings', label: 'Settings', icon: 'settings' },
  ];
  return (
    <div className="app">
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="topbar">
        <Link to="/home" className="brand">Campus Event Finder</Link>
        <nav aria-label="Main" className="topnav">
          {links.map((l) => <NavLink key={l.to} to={l.to}>{l.label}</NavLink>)}
        </nav>
      </header>
      <StatusBanner />
      <main id="main" className="page" tabIndex={-1}>
        {securityNotice && (
          <Notice kind="warning">
            <strong>Security check:</strong> there {securityNotice.failedAttemptsSinceLastLogin === 1 ? 'was 1 failed sign-in attempt' : `were ${securityNotice.failedAttemptsSinceLastLogin} failed sign-in attempts`} on
            your account since you last signed in. If that wasn't you, <Link to="/settings#security">change your password</Link>.{' '}
            <button className="link-btn" onClick={dismissSecurityNotice}>Dismiss</button>
          </Notice>
        )}
        <Outlet />
        <footer className="page-footer">
          <button className="link-btn" onClick={() => setReporting(true)}>Report a problem</button>
        </footer>
      </main>
      {reporting && <ReportProblem onClose={() => setReporting(false)} />}
      <nav aria-label="Main (mobile)" className="bottomnav">
        {links.map((l) => (
          <NavLink key={l.to} to={l.to}><Icon d={ICONS[l.icon]} /><span>{l.label}</span></NavLink>
        ))}
      </nav>
    </div>
  );
}
