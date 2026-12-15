import { getSupabaseAdmin } from '@/lib/supabase';
import { hasBearer, processIntake } from '@/lib/genesisIntakeServer';
import { isMissingIntakeTable } from '@/lib/genesisIntake.mjs';
import { missingColumnName } from '@/lib/pipeline/genesisRoom.mjs';
import { pushGenesisToSmartlead } from '@/lib/pipeline/genesisSmartlead.mjs';

export const config = { maxDuration: 300 };

function queueError(error) {
  const wrapped = new Error(error?.message || 'Genesis queue could not be processed.');
  wrapped.code = error?.code;
  wrapped.details = error?.details;
  return wrapped;
}

async function read(result) {
  if (result?.error) throw queueError(result.error);
  return result?.data;
}

async function drainIntakeQueue(db, respectWithdrawn) {
  const stale = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  let timeout = db.from('genesis_intake').update({
    status: 'failed',
    last_error: 'Processing timed out three times. Review before retrying.',
  }).eq('status', 'processing').lt('updated_at', stale).gte('attempts', 3);
  if (respectWithdrawn) timeout = timeout.eq('withdrawn', false);
  await read(await timeout);
  const queued = respectWithdrawn
    ? `and(status.eq.queued,withdrawn.eq.false),and(status.eq.processing,withdrawn.eq.false,updated_at.lt.${stale})`
    : `status.eq.queued,and(status.eq.processing,updated_at.lt.${stale})`;
  const candidates = await read(await db.from('genesis_intake').select('*').or(queued).order('updated_at').limit(3));
  await Promise.all((candidates || []).map(row => processIntake(db, row)));
  return { skipped: false, processed: (candidates || []).length };
}

async function runIntakeQueue(db) {
  if (!process.env.GENESIS_INTAKE_API_KEY) {
    return { skipped: true, processed: 0, reason: 'GENESIS_INTAKE_API_KEY is not configured' };
  }
  try {
    return await drainIntakeQueue(db, true);
  } catch (error) {
    if (missingColumnName(error?.message || '') === 'withdrawn') return drainIntakeQueue(db, false);
    throw error;
  }
}

async function outreachStatus(db) {
  if (process.env.GENESIS_SMARTLEAD_LIVE !== 'true') {
    return { skipped: true, dry_run: true, sent: false, reason: 'GENESIS_SMARTLEAD_LIVE is not true. No Smartlead requests were made.' };
  }
  try {
    return await pushGenesisToSmartlead(db, { dryRun: false, limit: 25 });
  } catch (error) {
    return { skipped: true, dry_run: false, sent: false, reason: error.message || 'Smartlead push failed' };
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  if (!process.env.CRON_SECRET) {
    return res.status(200).json({
      skipped: true,
      processed: 0,
      reason: 'CRON_SECRET is not configured',
      outreach: { skipped: true, sent: false, reason: 'CRON_SECRET is not configured' },
    });
  }
  if (!hasBearer(req, process.env.CRON_SECRET)) return res.status(401).json({ error: 'Unauthorized' });
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') {
    return res.status(403).json({ error: 'Intake processing is production-only.' });
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return res.status(200).json({
      skipped: true,
      processed: 0,
      reason: 'Supabase is not configured',
      outreach: { skipped: true, sent: false, reason: 'Supabase is not configured' },
    });
  }
  const db = getSupabaseAdmin();
  let intake;
  try {
    intake = await runIntakeQueue(db);
  } catch (error) {
    const outreach = await outreachStatus(db);
    if (isMissingIntakeTable(error)) {
      return res.status(200).json({
        skipped: true,
        processed: 0,
        reason: 'genesis_intake is not installed. Apply supabase/migrations/20261211190000_genesis_smartlead_bridge.sql.',
        outreach,
      });
    }
    return res.status(503).json({ error: 'Genesis queue could not be processed.', outreach });
  }
  return res.status(200).json({ ...intake, outreach: await outreachStatus(db) });
}
