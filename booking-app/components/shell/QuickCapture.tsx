import { useEffect, useRef, useState } from 'react';
import { newIdea, persistIdea, type Draft } from '../app/vault';
import Icon from './icons';

const KINDS = [
  { key: 'idea', label: 'Idea' },
  { key: 'task', label: 'Delegate' },
  { key: 'research', label: 'Research' },
  { key: 'question', label: 'Ask Donna' },
] as const;

type Kind = (typeof KINDS)[number]['key'];

interface Capture {
  id: number;
  kind: Kind;
  text: string;
}

interface Recognizer {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
}

type RecognizerCtor = new () => Recognizer;

function recognizerCtor(): RecognizerCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: RecognizerCtor; webkitSpeechRecognition?: RecognizerCtor };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

// Only ideas are persisted. Other modes remain local previews.
export default function QuickCapture({ vaultEnabled = false }: { vaultEnabled?: boolean }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const retry = useRef<{ value: string; draft: Draft } | null>(null);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>('idea');
  const [text, setText] = useState('');
  const [items, setItems] = useState<Capture[]>([]);
  const [listening, setListening] = useState(false);
  const [canListen, setCanListen] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const recognizer = useRef<Recognizer | null>(null);

  useEffect(() => setCanListen(recognizerCtor() !== null), []);

  useEffect(() => {
    if (!open) return undefined;
    const timer = window.setTimeout(() => areaRef.current?.focus(), 80);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  function close() {
    recognizer.current?.stop();
    setOpen(false);
    openerRef.current?.focus();
  }

  function toggleListening() {
    if (listening) {
      recognizer.current?.stop();
      return;
    }
    const Ctor = recognizerCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.continuous = false;
    rec.interimResults = false;
    rec.lang = 'en-US';
    rec.onresult = event => {
      const heard = Array.from(event.results).map(result => result[0].transcript).join(' ').trim();
      if (heard) setText(current => (current ? `${current} ${heard}` : heard));
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognizer.current = rec;
    setListening(true);
    rec.start();
  }

  const toVault = vaultEnabled && kind === 'idea';

  async function send() {
    const value = text.trim();
    if (!value || saving || listening) return;
    if (toVault) {
      setSaving(true);
      setSaved(false);
      setError('');
      try {
        if (retry.current?.value !== value) retry.current = { value, draft: newIdea(value) };
        await persistIdea(retry.current.draft);
        retry.current = null;
        setText('');
        setSaved(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Save failed. Please retry.');
      } finally {
        setSaving(false);
      }
      return;
    }
    setItems(current => [{ id: Date.now(), kind, text: value }, ...current]);
    setText('');
  }

  return (
    <>
      <button ref={openerRef} type="button" className="kx-capture-fab" aria-label="Quick capture" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Icon name="mic" size={26} />
      </button>
      <div className="kx-capture-scrim" data-open={open} onClick={close} aria-hidden="true" />
      <div className="kx-capture" data-open={open} role="dialog" aria-modal="true" aria-label="Quick capture" aria-hidden={!open}>
        <div className="kx-capture-head">
          <h2>Quick capture</h2>
          <button type="button" className="kx-close-btn" aria-label="Close quick capture" onClick={close}>
            <Icon name="close" size={22} />
          </button>
        </div>
        <div className="kx-chips" role="radiogroup" aria-label="What is this?">
          {KINDS.map(option => (
            <button key={option.key} type="button" role="radio" aria-checked={kind === option.key} className="kx-chip" data-active={kind === option.key} disabled={saving} onClick={() => { setKind(option.key); setSaved(false); setError(''); }}>
              {option.label}
            </button>
          ))}
        </div>
        <textarea
          ref={areaRef}
          className="kx-capture-text"
          rows={4}
          value={text}
          placeholder="Record an idea, hand off a task, ask for research, or ask a question."
          aria-label="Capture text" disabled={saving}
          onChange={event => { setText(event.target.value); setSaved(false); setError(''); }}

        />
        <div className="kx-actions">
          {canListen ? (
            <button type="button" className="kx-btn kx-btn-quiet" data-listening={listening} disabled={saving} onClick={toggleListening}>
              <Icon name="mic" size={20} />{listening ? 'Listening… tap to stop' : 'Speak'}
            </button>
          ) : null}
          <button type="button" className="kx-btn kx-btn-primary" disabled={!text.trim() || saving || listening} onClick={send}>{saving ? 'Saving…' : toVault ? 'Save to vault' : 'Keep in this tab'}</button>
        </div>
        {error && <p role="alert">{error}</p>}
        <p role="status" className="kx-meta">{toVault
          ? saved ? 'Saved in your Idea Vault.' : 'Ideas are saved privately as Parked.'
          : 'Preview only. These notes disappear on reload. Nothing is sent to Donna.'}</p>
        {items.length > 0 ? (
          <ul className="kx-capture-list" aria-label="Captured on this device">
            {items.map(item => (
              <li key={item.id}><strong>{KINDS.find(option => option.key === item.kind)?.label}</strong> {item.text}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </>
  );
}
