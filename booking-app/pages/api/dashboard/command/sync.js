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

  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    return res.status(415).json({ error: 'Expected application/json' });
  }
  // The previous handler rejects this envelope because it has no top-level projects.
  // That keeps a preview safe even if the CLI reaches an older deployment.
  const mode = req.body?.mode;
  if (mode !== undefined && !['preview', 'apply', 'confirm'].includes(mode)) {
    return res.status(400).json({ error: 'Invalid sync mode' });
  }
  if (req.query.preview !== undefined || req.headers['x-confirm-deletions'] !== undefined) {
    return res.status(400).json({ error: 'Use the sync mode in the JSON body.' });
  }
  const preview = mode === 'preview';
  const confirmation = mode === 'confirm' ? req.body.confirmation : null;
  if (mode === 'confirm' && (typeof confirmation !== 'string' || !/^[a-f0-9]{64}$/.test(confirmation))) {
    return res.status(400).json({ error: 'Invalid confirmation' });
  }
  const normalized = normalizeSnapshot(mode === undefined ? req.body : req.body.snapshot);
  if (!normalized.ok) return res.status(400).json({ error: normalized.error });

  try {
    const result = await applySnapshot(getSupabaseAdmin(), normalized.value, { preview, confirmation });
    if (!preview && !result.applied) {
      return res.status(409).json({ ...result, ok: false, error: 'Review changes before confirming this snapshot.' });
    }
    return res.status(200).json({ ok: true, ...result });
  } catch (error) {
    console.error('command center sync', error?.code || error?.message);
    return res.status(500).json({ error: 'Could not save the snapshot' });
  }
}
