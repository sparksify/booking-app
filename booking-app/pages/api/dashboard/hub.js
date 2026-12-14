import { getServerSession } from 'next-auth/next';
import { authOptions } from '../auth/[...nextauth]';
import { setNeedsSteveStatus } from '@/lib/hub/desk.mjs';
import { getPermissions } from '@/lib/role';
import { getSupabaseAdmin } from '@/lib/supabase';

/**
 * POST /api/dashboard/hub
 * Body: { id, status: 'open' | 'done' }
 * Marks a Needs Steve item. Donna inserts rows with the service role.
 */
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const session = await getServerSession(req, res, authOptions);
  if (!session?.user?.email) return res.status(401).json({ error: 'Unauthorized' });
  const perms = await getPermissions(session.user.email);
  if (perms.page_dashboard === false) return res.status(403).json({ error: 'Forbidden' });
  res.setHeader('Cache-Control', 'private, no-store');

  try {
    const item = await setNeedsSteveStatus(getSupabaseAdmin(), req.body?.id, req.body?.status);
    if (!item) return res.status(404).json({ error: 'Item not found' });
    return res.status(200).json({ item });
  } catch (error) {
    if (error?.code === 'BAD_INPUT') return res.status(400).json({ error: error.message });
    console.error('hub needs steve', error?.code || error?.message);
    return res.status(500).json({ error: 'Could not update that item' });
  }
}
