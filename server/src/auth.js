// Authentication helpers: password hashing (scrypt + per-user salt) and
// signed, expiring bearer tokens. Covers SRS 6.2 "The system shall encrypt all
// passwords" and "require authentication before users can access account info".
import crypto from 'node:crypto';

const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(password, stored) {
  const [scheme, saltHex, hashHex] = String(stored).split('$');
  if (scheme !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(expected, actual);
}

export function createTokenService(secret) {
  if (!secret || secret.length < 32) throw new Error('Token secret must be at least 32 characters');
  const sign = (data) => crypto.createHmac('sha256', secret).update(data).digest('base64url');

  return {
    issue(user) {
      const payload = { sub: user.id, ver: user.token_version ?? 0, exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS };
      const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
      return `${body}.${sign(body)}`;
    },
    verify(token) {
      const [body, sig] = String(token || '').split('.');
      if (!body || !sig) return null;
      const expected = Buffer.from(sign(body));
      const given = Buffer.from(sig);
      if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
      try {
        const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
        if (typeof payload.exp !== 'number' || payload.exp < Date.now() / 1000) return null;
        return payload;
      } catch {
        return null;
      }
    },
  };
}

/**
 * Tracks failed logins per identifier. After MAX_FAILURES within the window the
 * identifier is locked out (Risk Management R1/R4 trigger: "several dubious
 * login attempts").
 */
export function createLoginThrottle({ maxFailures = 5, windowMs = 15 * 60 * 1000 } = {}) {
  const failures = new Map();
  const key = (id) => String(id).toLowerCase();
  const recent = (id) => (failures.get(key(id)) || []).filter((t) => Date.now() - t < windowMs);
  return {
    isLocked: (id) => recent(id).length >= maxFailures,
    recordFailure: (id) => failures.set(key(id), [...recent(id), Date.now()]),
    reset: (id) => failures.delete(key(id)),
  };
}

/** Readable one-time password for admin resets, e.g. "Mean-Green-4821". */
export function temporaryPassword() {
  const words = ['Mean', 'Green', 'Eagle', 'Scrappy', 'Denton', 'Union', 'Library', 'Coliseum', 'Willis', 'Pohl'];
  const pick = () => words[crypto.randomInt(words.length)];
  return `${pick()}-${pick()}-${crypto.randomInt(1000, 10000)}`;
}
