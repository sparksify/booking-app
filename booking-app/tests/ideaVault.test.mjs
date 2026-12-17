import test from 'node:test';
import assert from 'node:assert/strict';
import { ideaFields, listIdeas, saveIdea } from '../lib/command/ideas.mjs';

const owner = 'admin@example.org';
const draft = {
  id: '3f937fa9-53a6-4317-abde-18e6ee9df204', title: '  A draft  ', category: '  ',
  note: ' Notes ', source: 'idea', status: 'Parked', owner_email: 'another@example.org',
};
const row = { id: draft.id, title: 'A draft', category: 'General', note: 'Notes', source: 'idea', status: 'Parked' };

test('normalize only permitted fields and reject malformed ideas', () => {
  assert.deepEqual(ideaFields(draft), row);
  for (const invalid of [{ id: 'bad' }, { title: ' ' }, { title: 'a'.repeat(161) }, { note: 'x'.repeat(12001) },
    { category: 'a'.repeat(61) }, { source: 'unknown' }, { status: 'Sent' }, { note: 'bad\0value' }]) {
    assert.equal(ideaFields({ ...draft, ...invalid }), null);
  }
});

function client(result) {
  const filters = {};
  return {
    filters,
    from(table) { assert.equal(table, 'cc_ideas'); return this; },
    select() { return this; },
    order() { return this; },
    eq(key, value) { filters[key] = value; return this; },
    insert(value) { this.inserted = value; return this; },
    update(value) { this.updated = value; return this; },
    single() { return result.shift(); },
    maybeSingle() { return result.shift(); },
    range(start, end) { assert.equal(end, start + 99); return result.shift(); },
  };
}

test('create uses session owner and retries never overwrite later edits', async () => {
  const db = client([{ data: row }]);
  assert.equal((await saveIdea(db, owner, draft, false)).status, 201);
  assert.deepEqual(db.inserted, { ...row, owner_email: owner });
  for (const [title, expected] of [['A draft', 200], ['Updated', 409]]) {
    const retry = client([{ error: { code: '23505' } }, { data: { ...row, title } }]);
    assert.equal((await saveIdea(retry, owner, draft, false)).status, expected);
    assert.deepEqual(retry.filters, { owner_email: owner, id: row.id });
    assert.equal(retry.updated, undefined);
  }
});

test('edits require the previous version and match owner, id and timestamp together', async () => {
  const db = client([{ data: null }, { data: row }]);
  const updatedAt = '2026-12-17T18:00:00.123456Z';
  assert.equal((await saveIdea(db, owner, draft, true)).status, 400);
  assert.equal((await saveIdea(db, owner, { ...draft, updatedAt }, true)).status, 409);
  assert.deepEqual(db.filters, { owner_email: owner, id: row.id, updated_at: updatedAt });
  assert.equal(db.updated.owner_email, undefined);
  assert.equal((await saveIdea(db, owner, { ...draft, updatedAt }, true)).status, 200);
});

test('list is scoped to the signed-in admin and reads all pages', async () => {
  const db = client([{ data: Array(100).fill(row) }, { data: [row] }]);
  assert.equal((await listIdeas(db, owner)).length, 101);
  assert.deepEqual(db.filters, { owner_email: owner });
});
