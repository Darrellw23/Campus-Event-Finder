/**
 * Where to go after logging in: the page the user originally asked for, but
 * only if it is a path inside this app. Values like "//evil.com" or "/\evil.com"
 * are rejected so this can never become an open redirect.
 */
export function returnPath(state) {
  const from = state?.from;
  return typeof from === 'string' && /^\/(?![/\\])[^\s\\]*$/.test(from) ? from : '/home';
}
