import { getSupabaseAdmin } from '@/lib/supabase';
import { hasBearer, submitIntake, receipt, dbData } from '@/lib/genesisIntakeServer';
import { intakeError, normalizeIntake, usesGenesisPipeline } from '@/lib/genesisIntake.mjs';
import { findIntakeDuplicate } from '@/lib/pipeline/intakeDedupe.mjs';
import { withdrawRadarLead, withdrawHttpStatus } from '@/lib/pipeline/radarWithdraw.mjs';
import { createRadarWithdrawDb, createSmartleadHoldClient } from '@/lib/pipeline/radarWithdrawStore.mjs';

export const config = { api: { bodyParser: { sizeLimit: '32kb' } } };

function wantsWithdraw(req) {
  return req.method === 'DELETE' || (req.method === 'POST' && req.body?.action === 'withdraw');
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'POST', 'DELETE'].includes(req.method)) { res.setHeader('Allow', 'GET, POST, DELETE'); return res.status(405).json({ error: 'Method not allowed' }); }
  if (!hasBearer(req, process.env.GENESIS_INTAKE_API_KEY)) return res.status(401).json({ error: 'A valid Genesis bearer token is required.' });
  try {
    const db = getSupabaseAdmin();
    if (wantsWithdraw(req)) {
      if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw intakeError('Content-Type must be application/json.', 415);
      const result = await withdrawRadarLead(req.body || {}, createRadarWithdrawDb(db), createSmartleadHoldClient(), new Date());
      return res.status(withdrawHttpStatus(result)).json(result);
    }
    if (req.method === 'POST') {
      if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw intakeError('Content-Type must be application/json.', 415);
      const result = await submitIntake(db, req.body, req.headers['idempotency-key']);
      if (!result.duplicate && usesGenesisPipeline(normalizeIntake(req.body))) {
        try {
          const duplicate = await findIntakeDuplicate(db, normalizeIntake(req.body));
          if (duplicate) {
            const row = dbData(await db.from('genesis_intake').update({
              status: 'complete',
              result: {
                deduped: duplicate,
                outreach_status: duplicate.reason === 'franchise' ? 'franchise_blocked' : 'skipped_duplicate',
                loadable: false,
              },
              attempts: 0,
              last_error: null,
              updated_at: new Date().toISOString(),
            }).eq('id', result.id).eq('status', 'queued').select().maybeSingle());
            if (row) return res.status(200).json({ ...receipt(row), duplicate: true, deduped: duplicate });
          }
        } catch { /* The worker repeats this check before any paid lookup. */ }
      }
      return res.status(result.duplicate ? 200 : 202).json(result);
    }
    if (typeof req.query.id !== 'string' || !/^[a-f\d-]{36}$/i.test(req.query.id)) throw intakeError('A valid receipt id is required.');
    const row = dbData(await db.from('genesis_intake').select('*').eq('id', req.query.id).maybeSingle());
    if (!row) throw intakeError('Submission not found.', 404);
    return res.status(200).json(receipt(row));
  } catch (error) { return res.status(error.status || 500).json({ error: error.status ? error.message : 'Genesis intake is unavailable.' }); }
}
