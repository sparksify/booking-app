import { getSupabaseAdmin } from '@/lib/supabase';
import { requirePipelineAccess } from '@/lib/scout/auth';
import { pushGenesisToSmartlead } from '@/lib/pipeline/genesisSmartlead.mjs';

export const config = { maxDuration: 300 };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!await requirePipelineAccess(req, res)) return;
  const body = req.body || {};
  const dryRun = body.dry_run !== false;
  const leadIds = Array.isArray(body.lead_ids) ? body.lead_ids.slice(0, 50) : null;
  try {
    const result = await pushGenesisToSmartlead(getSupabaseAdmin(), {
      dryRun,
      // Sequence writes are explicit and only happen on a live push. A dry run never calls Smartlead.
      syncSequence: body.sync_sequence === true && dryRun === false,
      retryHeld: body.retry_held === true,
      leadIds,
      limit: body.limit,
    });
    return res.status(200).json(result);
  } catch (error) {
    return res.status(500).json({ error: error.message || 'Smartlead push failed', sent: false });
  }
}
