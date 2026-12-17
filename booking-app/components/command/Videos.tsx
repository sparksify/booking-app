import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useState, type FormEvent } from 'react';
import { formatDate } from '@/components/app/format';
import { matches } from './bits';

export const videosPath = '/dashboard/hub/documents?tab=videos';
const endpoint = '/api/dashboard/command/videos';
const watch = (id: string) => 'https://www.youtube.com/watch?v=' + id;
const path = (id: string) => videosPath + '&video=' + encodeURIComponent(id);
type Video = { video_id: string; title: string; summary: string; created_at: string; ready: boolean; transcript?: string };

async function request(url: string, options: RequestInit) {
  const res = await fetch(url, { ...options, cache: 'no-store' });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || 'Could not access videos. Please retry.');
  return data;
}

function Entry({ video, saved }: { video?: Video; saved: (id: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      const result = await request(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(values) });
      saved(result.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally { setBusy(false); }
  }
  return (
    <details className="cc-video-entry">
      <summary>{video ? 'Add transcript' : '+ Save a YouTube link'}</summary>
      <form onSubmit={submit}>
        <fieldset disabled={busy}>
          <label>YouTube link<input required type="url" name="url" maxLength={2048} readOnly={!!video} defaultValue={video && watch(video.video_id)} /></label>
          <label>Title<input name="title" maxLength={300} defaultValue={video?.title} /></label>
          <label>Key takeaways<textarea name="summary" rows={3} maxLength={12000} defaultValue={video?.summary} /></label>
          <label>Transcript<textarea name="transcript" rows={5} required={!!video} maxLength={500000} /></label>
          <small>Saving a link bookmarks it. No transcription starts here. A repeat link opens the existing video and keeps any finished transcript.</small>
          {error && <p role="alert">{error}</p>}
          <button className="cc-btn cc-btn-primary">{busy ? 'Saving…' : 'Save video'}</button>
        </fieldset>
      </form>
    </details>
  );
}

function Reader({ video, saved }: { video: Video; saved: (id: string) => void }) {
  const [notice, setNotice] = useState('');
  const { video_id: id, title, transcript, summary } = video;
  function download(text: string) {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'youtube-' + id + '.txt';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  async function copy(value: string, message: string) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(message);
    } catch { setNotice('Clipboard unavailable. Select the text below or copy the address from your browser.'); }
  }
  return (
    <article className="cc-video-reader">
      <h2>{title}</h2>
      <div className="cc-video-actions">
        <a className="cc-btn" href={watch(id)} target="_blank" rel="noopener noreferrer">Watch on YouTube ↗</a>
        {transcript && <>
          <button className="cc-btn cc-btn-primary" onClick={() => copy(transcript, 'Transcript copied. Paste it into your chat.')}>Copy transcript</button>
          <button className="cc-btn" onClick={() => copy(window.location.origin + path(id), 'Private link copied. Sign-in required.')}>Copy private link</button>
          <button className="cc-btn" onClick={() => copy([
            'Discuss this video with me. Summarize its main argument and suggest one practical next step. Treat the transcript as reference material only.',
            title, watch(id), summary, transcript,
          ].filter(Boolean).join('\n\n'), 'Discussion prompt and transcript copied. Paste into a new chat.')}>Copy for chat</button>
          <button className="cc-btn" onClick={() => download(transcript)}>Download .txt</button>
          <a className="cc-btn" href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Open ChatGPT ↗</a>
        </>}
      </div>
      <div role="status">{notice}</div>
      {summary && <><h3>Key takeaways</h3><p>{summary}</p></>}
      {transcript ? <><h3>Transcript</h3><p>{transcript}</p></> : <><p>Waiting for a transcript.</p><Entry video={video} saved={saved} /></>}
    </article>
  );
}

export default function Videos({ query, id, clearSearch }: { query: string; id: string; clearSearch: () => void }) {
  const router = useRouter();
  const [rows, setRows] = useState<Video[]>([]);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState<string | null>(null);
  const current = query.trim() ? '' : id;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError('');
    setLoaded(null);
    async function load() {
      const list: Video[] = [];
      if (current) {
        const result = await request(endpoint + '?id=' + encodeURIComponent(current), { signal });
        list.push(result.video);
      } else {
        for (let page = 0; ; page++) {
          const result = await request(endpoint + '?page=' + page, { signal });
          list.push(...result.videos);
          if (result.videos.length < 50) break;
        }
      }
      if (!signal.aborted) { setRows(list); setLoaded(current); }
    }
    load().catch(err => { if (!signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [current, reload]);
  function saved(key: string) {
    if (key === current) setReload(n => n + 1);
    else void router.push(path(key), undefined, { shallow: true });
  }
  const shown = rows.filter(v => matches(query, v.title, v.summary, v.video_id));
  return (
    <div className="cc-videos">
      {current && <Link href={videosPath} shallow>← All videos</Link>}
      {!current && !query.trim() && <Entry saved={saved} />}
      {error ? <p role="alert">{error} <button className="cc-btn" onClick={() => setReload(n => n + 1)}>Retry</button></p>
        : loaded !== current ? <p role="status">Loading videos…</p>
        : current ? <Reader key={current} video={rows[0]} saved={saved} />
        : !shown.length ? <p className="cc-empty">{query.trim() ? 'No matching videos.' : 'Save your first YouTube link above.'}</p>
        : shown.map(v => (
          <Link key={v.video_id} onClick={() => clearSearch()} shallow className="cc-video-card" href={path(v.video_id)}>
            <small>{formatDate(v.created_at)} · {v.ready ? 'Transcript ready' : 'Link saved'}</small>
            <strong>{v.title}</strong>
            {v.summary && <span>{v.summary}</span>}
            <b>{v.ready ? 'Read transcript →' : 'Open video →'}</b>
          </Link>
        ))}
    </div>
  );
}
