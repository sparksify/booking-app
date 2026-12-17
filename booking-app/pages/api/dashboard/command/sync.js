import { getServerSession } from 'next-auth/next';
import { authOptions } from '../../auth/[...nextauth]';
import { bearerMatches, commandAccess } from '@/lib/command/auth.mjs';
import { applySnapshot } from '@/lib/command/sync.mjs';
import { normalizeSnapshot } from '@/lib/command/snapshot.mjs';
import { getRole } from '@/lib/role';
import { getSupabaseAdmin } from '@/lib/supabase';

/**
 * POST /api/dashboard/command/sync
 * Body: a full command-center snapshot. See docs/command-center-sync.md.
 * Auth: Authorization: Bearer $COMMAND_CENTER_SYNC_SECRET, or a signed-in admin.
 * The secret is optional until set. It is never hard-coded.
 */
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  res.setHeader('Cache-Control', 'private, no-store');

  const bearer = bearerMatches(req.headers.authorization, process.env.COMMAND_CENTER_SYNC_SECRET);
  if (!bearer) {
    const session = await getServerSession(req, res, authOptions);
    if (!session?.user?.email) return res.status(401).json({ error: 'Unauthorized' });
    const role = await getRole(session.user.email);
    if (!commandAccess(role)) return res.status(403).json({ error: 'Forbidden' });
  }

  const normalized = normalizeSnapshot(req.body);
  if (!normalized.ok) return res.status(400).json({ error: normalized.error });

  try {
    const counts = await applySnapshot(getSupabaseAdmin(), normalized.value);
    return res.status(200).json({ ok: true, counts });
  } catch (error) {
    console.error('command center sync', error?.code || error?.message);
    return res.status(500).json({ error: 'Could not save the snapshot' });
  }
}
