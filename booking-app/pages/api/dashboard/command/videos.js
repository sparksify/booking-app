import { getServerSession } from 'next-auth/next';
import { authOptions } from '../../auth/[...nextauth]';
import { bearerMatches, commandAccess } from '@/lib/command/auth.mjs';
import { storeVideo, validVideoId, videoFields } from '@/lib/command/videos.mjs';
import { getRole } from '@/lib/role';
import { getSupabaseAdmin } from '@/lib/supabase';

export const config = { api: { bodyParser: { sizeLimit: '3mb' } } };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!['GET', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).end();
  }
  try {
    const delivery = req.method === 'POST' && bearerMatches(req.headers.authorization, process.env.VIDEO_DELIVERY_SECRET);
    const email = delivery ? process.env.VIDEO_OWNER_EMAIL : (await getServerSession(req, res, authOptions))?.user?.email;
    const owner = email?.trim().toLowerCase();
    if (!owner) return res.status(401).json({ error: 'Sign-in required.' });
    if (!commandAccess(await getRole(owner))) return res.status(403).json({ error: 'Admin access required.' });
    const db = getSupabaseAdmin();
    if (req.method === 'POST') {
      if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') return res.status(415).end();
      const video = videoFields(req.body);
      if (!video || (delivery && (!video.transcript || !req.body.title?.trim()))) {
        return res.status(400).json({ error: 'Check the YouTube URL and field lengths. Deliveries require a title and transcript.' });
      }
      await storeVideo(db, owner, video);
      return res.status(200).json({ id: video.video_id });
    }
    const { id } = req.query;
    const fields = 'video_id,title,summary,created_at,ready';
    if (id !== undefined) {
      if (!validVideoId(id)) return res.status(400).end();
      const { data, error } = await db.from('cc_videos').select(fields + ',transcript')
        .eq('owner_email', owner).eq('video_id', id).maybeSingle();
      if (error) throw error;
      return data ? res.status(200).json({ video: data }) : res.status(404).json({ error: 'Video unavailable.' });
    }
    const page = Number(req.query.page ?? 0);
    if (!Number.isSafeInteger(page) || page < 0 || page > 100000) return res.status(400).end();
    const { data, error } = await db.from('cc_videos').select(fields).eq('owner_email', owner)
      .order('created_at', { ascending: false }).order('video_id').range(page * 50, page * 50 + 49);
    if (error) throw error;
    return res.status(200).json({ videos: data });
  } catch (err) {
    console.error('Video library', err?.code);
    return res.status(503).json({ error: 'Video library unavailable. Please retry.' });
  }
}
