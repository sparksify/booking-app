const sources = new Set(['idea', 'video', 'transcript', 'observation']);
const statuses = new Set(['Parked', 'Researching', 'Promoted']);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const fields = 'id,title,category,note,source,status,capturedAt:captured_at,updatedAt:updated_at';

export function ideaFields(input) {
  if (!input || typeof input.id !== 'string' || !uuid.test(input.id)) return null;
  const { id, source, status } = input;
  if (!sources.has(source) || !statuses.has(status)) return null;
  if (![input.title, input.note, input.category].every(v => typeof v === 'string' && !v.includes('\0'))) return null;
  const title = input.title.trim();
  const note = input.note.trim();
  const category = input.category.trim() || 'General';
  if (!title || title.length > 160 || note.length > 12000 || category.length > 60) return null;
  return { id, title, note, category, source, status };
}

// The server supplies the owner identity on every operation, including retries.
export async function listIdeas(db, owner) {
  const ideas = [];
  for (let start = 0; ; start += 100) {
    const { data, error } = await db.from('cc_ideas').select(fields)
      .eq('owner_email', owner).order('captured_at', { ascending: false })
      .order('id', { ascending: false }).range(start, start + 99);
    if (error) throw error;
    ideas.push(...data);
    if (data.length < 100) return ideas;
  }
}

export async function saveIdea(db, owner, input, editing) {
  const row = ideaFields(input);
  if (!row) return { status: 400, error: 'Check the title, category and note length.' };
  if (editing) {
    const version = input.updatedAt;
    if (typeof version !== 'string' || !Number.isFinite(Date.parse(version))) {
      return { status: 400, error: 'Missing idea version. Refresh the vault.' };
    }
    const { id, ...changes } = row;
    const { data, error } = await db.from('cc_ideas').update(changes)
      .eq('owner_email', owner).eq('id', id).eq('updated_at', version).select(fields).maybeSingle();
    if (error) throw error;
    return data ? { status: 200, idea: data }
      : { status: 409, error: 'This idea changed. Copy your edits and reload before saving.' };
  }
  const { data, error } = await db.from('cc_ideas').insert({ ...row, owner_email: owner }).select(fields).single();
  if (!error) return { status: 201, idea: data };
  if (error.code !== '23505') throw error;
  // A connection can drop after commit. Never overwrite a later edit on retry.
  const existing = await db.from('cc_ideas').select(fields).eq('owner_email', owner).eq('id', row.id).single();
  if (existing.error) throw existing.error;
  if (Object.entries(row).every(([k, v]) => existing.data[k] === v)) return { status: 200, idea: existing.data };
  return { status: 409, error: 'A different version was saved. Copy your changes and refresh the vault.' };
}
