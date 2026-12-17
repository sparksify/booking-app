export const validVideoId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(id);

export function videoFields(body) {
  if (typeof body?.url !== 'string' || body.url.length > 2048) return null;
  let url;
  try { url = new URL(body.url); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const host = url.hostname.replace(/^www\./, '');
  let id;
  if (host === 'youtu.be') id = url.pathname.slice(1);
  if (['youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)) {
    id = url.pathname === '/watch' ? url.searchParams.get('v')
      : url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)\/?$/)?.[1];
  }
  if (!validVideoId(id)) return null;
  const { title = '', summary = '', transcript = '' } = body;
  if (![title, summary, transcript].every(s => typeof s === 'string' && !s.includes('\0'))) return null;
  if (title.length > 300 || summary.length > 12000 || transcript.length > 500000) return null;
  return { video_id: id, title: title.trim() || 'YouTube · ' + id, summary: summary.trim(), transcript: transcript.trim() || null };
}

export async function storeVideo(db, owner, video) {
  const inserted = await db.from('cc_videos').upsert({ ...video, owner_email: owner },
    { onConflict: 'owner_email,video_id', ignoreDuplicates: true });
  if (inserted.error) throw inserted.error;
  if (!video.transcript) return;
  // Only fill an empty transcript. A repeated or concurrent delivery cannot replace a finished one.
  const { video_id, ...fields } = video;
  const updated = await db.from('cc_videos').update(fields)
    .eq('owner_email', owner).eq('video_id', video_id).is('transcript', null);
  if (updated.error) throw updated.error;
}
