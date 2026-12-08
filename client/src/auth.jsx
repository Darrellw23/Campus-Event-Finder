import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, setUnauthorizedHandler, tokenStore } from './api.js';

const AuthContext = createContext(null);

const DEFAULT_PREFS = {
  categories: [], notifyReminders: true, notifyUpdates: true, notifyWeekly: true,
  largeText: false, reduceMotion: false, highContrast: false,
};

// Accessibility settings (TaskForce 3 slides) are applied as classes on <html>.
function applyAccessibility(prefs) {
  const el = document.documentElement;
  el.classList.toggle('large-text', !!prefs.largeText);
  el.classList.toggle('reduce-motion', !!prefs.reduceMotion);
  el.classList.toggle('high-contrast', !!prefs.highContrast);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [prefs, setPrefs] = useState(DEFAULT_PREFS);
  const [ready, setReady] = useState(false);
  // R1: "failed attempts since your last login" notice shown once after login.
  const [securityNotice, setSecurityNotice] = useState(null);

  const logout = useCallback(() => {
    api('/auth/logout', { method: 'POST' }).catch(() => {});
    tokenStore.clear();
    setUser(null);
    setPrefs(DEFAULT_PREFS);
    setSecurityNotice(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => { tokenStore.clear(); setUser(null); });
    if (!tokenStore.get()) { setReady(true); return; }
    api('/auth/me')
      .then((d) => { setUser(d.user); setPrefs(d.preferences); })
      // Only forget the session if the server rejected it, not when it is unreachable (R3).
      .catch((e) => { if (e.status === 401 || e.status === 403) tokenStore.clear(); })
      .finally(() => setReady(true));
  }, []);

  useEffect(() => applyAccessibility(prefs), [prefs]);

  const finish = (d) => {
    tokenStore.set(d.token);
    setUser(d.user);
    setPrefs(d.preferences);
    setSecurityNotice(d.security?.failedAttemptsSinceLastLogin > 0 ? d.security : null);
    return d.user;
  };

  const value = useMemo(() => ({
    user, prefs, ready, logout, securityNotice,
    dismissSecurityNotice: () => setSecurityNotice(null),
    // R1: change password; the server revokes other sessions and returns a fresh token.
    changePassword: async (currentPassword, newPassword) => {
      const d = await api('/me/password', { method: 'POST', body: { currentPassword, newPassword } });
      tokenStore.set(d.token);
      setUser(d.user);
      return d.user;
    },
    login: async (identifier, password) => finish(await api('/auth/login', { method: 'POST', body: { identifier, password } })),
    register: async (form) => finish(await api('/auth/register', { method: 'POST', body: form })),
    savePrefs: async (next) => { const saved = await api('/me/preferences', { method: 'PUT', body: next }); setPrefs(saved); return saved; },
  }), [user, prefs, ready, logout, securityNotice]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
