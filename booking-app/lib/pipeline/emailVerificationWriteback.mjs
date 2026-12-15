/**
 * Write enrich verification results back to radar_registry.
 * Only email_verification, email_verified_at and email_verifier are written,
 * matched on normalized_email. Callers pass the service-role client.
 */

export const VERIFIERS = ['millionverifier', 'reoon', 'zerobounce'];

const STATUS_MAP = {
  ok: 'ok',
  catch_all: 'catch_all',
  reject: 'invalid',
  invalid: 'invalid',
  unchecked: 'unknown',
  unknown: 'unknown',
  risky: 'risky',
};

export function normalizeEmail(email) {
  return String(email || '').toLowerCase().trim();
}

export function mapVerificationStatus(result) {
  return STATUS_MAP[String(result || '').toLowerCase().trim()] || 'unknown';
}

/**
 * Pick the verifier that produced the final result. A verifier whose own result
 * equals the final one wins, the primary first; otherwise the first one that ran.
 * Returns null when no verifier ran, so nothing is written.
 */
export function pickVerifier(row, { primaryConfigured = true } = {}) {
  const detail = row?.verification_detail || {};
  const ran = [];
  if (primaryConfigured && detail.primary) ran.push({ source: 'millionverifier', result: detail.primary });
  if (detail.backup && VERIFIERS.includes(detail.backup_source)) ran.push({ source: detail.backup_source, result: detail.backup });
  if (!ran.length) return null;
  const final = row?.verification;
  return (ran.find(entry => entry.result === final) || ran[0]).source;
}

export function writebackRows(results, options) {
  const seen = new Set();
  const out = [];
  for (const row of results || []) {
    if (!row || row.email_source === 'cross_domain_owner') continue;
    const email = normalizeEmail(row.email);
    if (!email.includes('@') || !row.verification || seen.has(email)) continue;
    const verifier = pickVerifier(row, options);
    if (!verifier) continue;
    seen.add(email);
    out.push({ email, status: mapVerificationStatus(row.verification), verifier });
  }
  return out;
}

/**
 * Never throws: a failed write is logged and counted, and the enrich response is unaffected.
 */
export async function writeVerificationResults(db, results, { primaryConfigured = true, now = () => new Date(), log = console.error } = {}) {
  const rows = writebackRows(results, { primaryConfigured });
  const outcome = { attempted: rows.length, failed: 0 };
  if (!rows.length) return outcome;
  const verifiedAt = now().toISOString();
  const settled = await Promise.allSettled(rows.map(async row => {
    const { error } = await db
      .from('radar_registry')
      .update({ email_verification: row.status, email_verified_at: verifiedAt, email_verifier: row.verifier })
      .eq('normalized_email', row.email);
    if (error) throw error;
  }));
  for (const entry of settled) {
    if (entry.status === 'rejected') {
      outcome.failed += 1;
      log('Enrich verification write-back failed:', entry.reason?.message || String(entry.reason));
    }
  }
  return outcome;
}
