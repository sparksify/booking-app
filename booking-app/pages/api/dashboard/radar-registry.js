import { getSupabaseAdmin } from '@/lib/supabase';
import { requirePipelineAccess } from '@/lib/scout/auth';
import {
  isRegistryId,
  parseRegistryQuery,
  readRadarRegistry,
  readRadarRegistryDetail,
} from '@/lib/pipeline/radarRegistry.mjs';

function one(value) {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * GET /api/dashboard/radar-registry
 * GET /api/dashboard/radar-registry?id=<uuid>
 *
 * Read-only master registry. Uses the service-role client because
 * radar_registry and radar_outreach_log have RLS enabled and no
 * anon/authenticated policies.
 */
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!await requirePipelineAccess(req, res)) return;
  res.setHeader('Cache-Control', 'private, no-store');

  try {
    const db = getSupabaseAdmin();
    const id = one(req.query.id);
    if (id) {
      if (!isRegistryId(id)) return res.status(400).json({ error: 'Unknown prospect' });
      const detail = await readRadarRegistryDetail(db, id);
      if (!detail) return res.status(404).json({ error: 'Prospect is not in the registry' });
      return res.status(200).json(detail);
    }

    const payload = await readRadarRegistry(db, parseRegistryQuery({
      q: one(req.query.q),
      owner: one(req.query.owner),
      channel: one(req.query.channel),
      status: one(req.query.status),
      page: one(req.query.page),
      pageSize: one(req.query.pageSize),
      sort: one(req.query.sort),
      dir: one(req.query.dir),
    }));
    return res.status(200).json(payload);
  } catch (error) {
    console.error('radar-registry', error?.code || error?.message);
    return res.status(500).json({ error: 'Could not load the registry' });
  }
}
