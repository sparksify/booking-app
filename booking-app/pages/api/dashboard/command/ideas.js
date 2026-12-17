import { getServerSession } from 'next-auth/next';
import { authOptions } from '../../auth/[...nextauth]';
import { commandAccess } from '@/lib/command/auth.mjs';
import { listIdeas, saveIdea } from '@/lib/command/ideas.mjs';
import { getRole } from '@/lib/role';
import { getSupabaseAdmin } from '@/lib/supabase';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!['GET', 'POST', 'PATCH'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, PATCH');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const session = await getServerSession(req, res, authOptions);
    const email = session?.user?.email?.trim().toLowerCase();
    if (!email) return res.status(401).json({ error: 'Please sign in again.' });
    if (!commandAccess(await getRole(email))) return res.status(403).json({ error: 'Admin access required.' });
    const db = getSupabaseAdmin();
    if (req.method === 'GET') return res.status(200).json({ ideas: await listIdeas(db, email) });
    if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
      return res.status(415).json({ error: 'Expected application/json' });
    }
    const { status, ...result } = await saveIdea(db, email, req.body, req.method === 'PATCH');
    return res.status(status).json(result);
  } catch (error) {
    console.error('Idea Vault', error?.code);
    return res.status(503).json({ error: 'Vault unavailable. Please retry.' });
  }
}
