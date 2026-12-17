import type { Idea } from '@/lib/data/types';

export type SavedIdea = Idea & { updatedAt: string };
export type Draft = Omit<Idea, 'capturedAt'> & { updatedAt?: string };
export const vaultEndpoint = '/api/dashboard/command/ideas';

export function newIdea(text = ''): Draft {
  const title = Array.from(text.trim().split('\n')[0]).slice(0, 72).join('');
  return { id: crypto.randomUUID(), title, source: 'idea', category: '', status: 'Parked', note: title === text ? '' : text };
}

export async function persistIdea(draft: Draft): Promise<SavedIdea> {
  const response = await fetch(vaultEndpoint, {
    method: draft.updatedAt ? 'PATCH' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(draft),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.idea) throw new Error(result.error || 'Save failed. Please retry.');
  window.dispatchEvent(new CustomEvent('kanso:idea', { detail: result.idea }));
  return result.idea;
}
