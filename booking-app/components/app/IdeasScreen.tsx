import { useEffect, useRef, useState, type FormEvent } from 'react';
import CommandFrame from '@/components/command/CommandFrame';
import type { IdeaSource, IdeaStatus } from '@/lib/data/types';
import { formatDate } from './format';
import { newIdea, persistIdea, vaultEndpoint, type Draft, type SavedIdea } from './vault';
import type { ShellProps } from './ui';

const sources: Record<IdeaSource, string> = { idea: 'Idea', video: 'Video', transcript: 'Transcript', observation: 'Observation' };
const stages: IdeaStatus[] = ['Parked', 'Researching', 'Promoted'];

export default function IdeasScreen(props: ShellProps) {
  const [ideas, setIdeas] = useState<SavedIdea[]>([]);
  const [query, setQuery] = useState('');
  const [stage, setStage] = useState('');
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [origin, setOrigin] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const changed = new Map<string, SavedIdea>();
    function onSave(event: Event) {
      const item = (event as CustomEvent<SavedIdea>).detail;
      changed.set(item.id, item);
      setIdeas(old => [item, ...old.filter(i => i.id !== item.id)]);
      setQuery('');
      setStage('');
      setNotice('Saved to your Idea Vault.');
    }
    window.addEventListener('kanso:idea', onSave);
    setLoading(true);
    setFailed(false);
    fetch(vaultEndpoint, { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (!controller.signal.aborted) setIdeas([...changed.values(), ...result.ideas.filter((i: SavedIdea) => !changed.has(i.id))]);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => {
      controller.abort();
      window.removeEventListener('kanso:idea', onSave);
    };
  }, [reload]);

  useEffect(() => { if (draft) titleRef.current?.focus(); }, [draft?.id]);

  function edit(value: Draft | null) {
    setNotice('');
    setError('');
    setOrigin('');
    setDraft(value);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft || saving) return;
    setSaving(true);
    setError('');
    try {
      const note = [draft.note.trim(), draft.source === 'transcript' && origin.trim() && 'From ' + origin.trim()].filter(Boolean).join('\n\n');
      if (note.length > 12000) throw new Error('Shorten the note or source before saving.');
      await persistIdea({ ...draft, note });
      setDraft(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed. Please retry.');
    } finally {
      setSaving(false);
    }
  }

  const visible = ideas.filter(i => (!stage || i.status === stage) &&
    [i.title, i.note, i.category, sources[i.source]].join(' ').toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <CommandFrame {...props} title="Idea Vault" activeHref="/dashboard/ideas" kicker="Private notes"
      summary="Save a thought now. Decide what to pursue later."
      query={query} onQuery={setQuery} placeholder="Search ideas, notes and categories">
      <div className="vault">
        <div className="vault-tools">
          <select aria-label="Filter by status" value={stage} onChange={e => setStage(e.target.value)}>
            <option value="">All ideas ({ideas.length})</option>
            {stages.map(s => <option key={s}>{s}</option>)}
          </select>
          {!draft && <div className="vault-tools">
            <button onClick={() => edit({ ...newIdea(), source: 'transcript' })}>From a conversation</button>
            <button className="vault-primary" onClick={() => edit(newIdea())}>+ New idea</button>
          </div>}
        </div>
        {draft && (
          <form onSubmit={submit}>
            <fieldset disabled={saving}>
              {draft.source === 'transcript' && !draft.updatedAt && (
                <small>Give the idea a title and paste just the part worth keeping into Notes. Only you can see it in the vault.</small>
              )}
              <label>Title<input ref={titleRef} required maxLength={160} value={draft.title}
                onChange={e => setDraft({ ...draft, title: e.target.value })} /></label>
              <label>Notes<textarea rows={5} maxLength={12000} value={draft.note}
                onChange={e => setDraft({ ...draft, note: e.target.value })} /></label>
              {draft.source === 'transcript' && !draft.updatedAt && (
                <label>Conversation or link (optional)<input placeholder="Channel, chat title or link" maxLength={800}
                  value={origin} onChange={e => setOrigin(e.target.value)} /></label>
              )}
              <div className="vault-fields">
                <label>Category<input placeholder="General" maxLength={60} value={draft.category}
                  onChange={e => setDraft({ ...draft, category: e.target.value })} /></label>
                <label>Source<select value={draft.source} onChange={e => setDraft({ ...draft, source: e.target.value as IdeaSource })}>
                  {Object.entries(sources).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select></label>
                <label>Status<select value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value as IdeaStatus })}>
                  {stages.map(s => <option key={s}>{s}</option>)}
                </select></label>
              </div>
              <small>Changing status only updates this note. It won’t start work or create a project.</small>
              {error && <p role="alert">{error}</p>}
              <div className="vault-tools">
                <button type="button" onClick={() => edit(null)}>Cancel</button>
                <button className="vault-primary" disabled={!draft.title.trim()}>{saving ? 'Saving…' : 'Save idea'}</button>
              </div>
            </fieldset>
          </form>
        )}
        <span role="status">{loading ? 'Loading your ideas…' : notice}</span>
        {failed && <p role="alert">Couldn’t load your ideas. <button onClick={() => setReload(n => n + 1)}>Retry</button></p>}
        {!failed && !loading && !visible.length && !draft && <p className="vault-empty">{ideas.length
          ? 'No matching ideas. Try another search or status.'
          : 'Your vault is empty. Add an idea here or use the microphone to capture one.'}</p>}
        {visible.map(i => (
          <article key={i.id}>
            <div className="vault-tools">
              <span className="cc-kicker">{i.category} · {sources[i.source]} · {formatDate(i.capturedAt)}</span>
              <span className="vault-stage" data-stage={i.status}>{i.status}</span>
            </div>
            <h2>{i.title}</h2>
            {i.note && <p>{i.note}</p>}
            <button disabled={!!draft} aria-label={'Edit ' + i.title} onClick={() => edit(i)}>Edit</button>
          </article>
        ))}
      </div>
    </CommandFrame>
  );
}
