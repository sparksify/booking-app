import crypto from 'node:crypto';

/** Steve's command center is admin-only. Members keep the rest of the dashboard. */
export function commandAccess(role) {
  return role === 'admin';
}

/**
 * Compare an Authorization header to a bearer secret.
 * A missing secret never matches, so the route stays closed until the env var is set.
 */
export function bearerMatches(header, secret) {
  if (!secret || typeof header !== 'string') return false;
  const actual = Buffer.from(header);
  const expected = Buffer.from(`Bearer ${secret}`);
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}
