import { getSupabaseAdmin } from '@/lib/supabase';
import { requirePipelineAccess } from '@/lib/scout/auth';
import { readGenesisRoom } from '@/lib/pipeline/genesisRoomQuery.mjs';

/**
 * GET /api/dashboard/genesis-room
 * Live, read-only Radar data room. The route name stays so existing callers keep working.
 * Does not call Smartlead, spend enrichment credits, or write to Supabase.
 */
export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  if (!await requirePipelineAccess(req, res)) return;
  res.setHeader('Cache-Control', 'no-store');
  try {
    return res.status(200).json(await readGenesisRoom(getSupabaseAdmin()));
  } catch (error) {
    console.error('genesis-room', error?.code || error?.message);
    return res.status(500).json({ error: 'Could not load Radar' });
  }
}
