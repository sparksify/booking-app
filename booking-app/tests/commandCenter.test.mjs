import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { bearerMatches, commandAccess } from '../lib/command/auth.mjs';
import { viewFromRead } from '../lib/command/view.mjs';
import { buildSampleSnapshot } from '../lib/command/sample.mjs';
import { normalizeSnapshot, presentSnapshot } from '../lib/command/snapshot.mjs';
import { applySnapshot } from '../lib/command/sync.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const now = new Date('2026-12-17T18:00:00Z');

function presented() {
  const normalized = normalizeSnapshot(buildSampleSnapshot(now));
  assert.equal(normalized.ok, true, normalized.error);
  return presentSnapshot(normalized.value, { sample: true, generatedAt: now.toISOString() });
}

test('sample command center is the seven projects Steve kept, with no retired businesses and no revenue figures', () => {
  const view = presented();
  assert.equal(view.sample, true);
  assert.deepEqual(view.projects.map(project => project.name), [
    'Franchise Tape',
    'RADAR',
    'KANSO Revenue Recovery',
    'Wedding Day Binder',
    'Revenue Lab',
    'GB-X Team',
    'RankRentOS',
  ]);
  const blob = JSON.stringify(view);
  assert.doesNotMatch(blob, /wendbury|franchise deal flow|\bfdf\b|deal flow/i);
  assert.doesNotMatch(blob, /\$/);
  assert.doesNotMatch(blob, /@[a-z0-9-]+\.[a-z]{2,}/i);
  const open = view.items.filter(item => item.status === 'open');
  assert.ok(open.length >= 4);
  for (const item of open) {
    assert.ok(item.projectName && item.ask && item.recommendation && item.raisedAt, item.id);
  }
  assert.equal(view.projects.find(project => project.id === 'rankrentos').blocked, true);
  assert.ok(view.projects.find(project => project.id === 'franchise-tape').agents.some(agent => agent.name === 'Mira'));
  assert.ok(view.documents.every(doc => doc.href.startsWith('https://')));
  assert.ok(view.activity.some(entry => entry.kind === 'deliverable' && entry.agentName === 'Mira'));
});

test('snapshot contract accepts snake_case, rejects an empty post, retired projects, and unsafe links', () => {
  const snake = normalizeSnapshot({
    projects: [{ id: 'radar', name: 'RADAR', status: 'on_track', owner_agent_id: 'quinn', blocked: 'false', sort_order: 2 }],
    agents: [{ id: 'quinn', name: 'Quinn', role: 'Outreach lead', current_work: 'Writing the pause plan' }],
    assignments: [{ project_id: 'radar', agent_id: 'quinn', role_on_project: 'Lead' }],
    items: [],
    activity: [],
    documents: [],
  });
  assert.equal(snake.ok, true, snake.error);
  assert.equal(snake.value.projects[0].ownerAgentId, 'quinn');
  assert.equal(snake.value.assignments[0].roleOnProject, 'Lead');

  const empty = normalizeSnapshot({ projects: [], agents: [], assignments: [], items: [], activity: [], documents: [] });
  assert.equal(empty.ok, false);

  for (const name of ['Wendbury', 'Franchise Deal Flow', 'FDF']) {
    const retired = normalizeSnapshot({
      projects: [{ id: 'x', name, status: 'on_track' }],
      agents: [],
      assignments: [],
      items: [],
      activity: [],
      documents: [],
    });
    assert.equal(retired.ok, false, name);
  }

  const badLink = normalizeSnapshot({
    projects: [{ id: 'radar', name: 'RADAR', status: 'on_track' }],
    agents: [],
    assignments: [],
    items: [],
    activity: [],
    documents: [{ id: 'doc', projectId: 'radar', title: 'Note', type: 'memo', href: 'javascript:alert(1)', docDate: '2026-12-17' }],
  });
  assert.equal(badLink.ok, false);

  const example = JSON.parse(readFileSync(path.join(root, 'scripts/command-center-snapshot.example.json'), 'utf8'));
  const parsed = normalizeSnapshot(example);
  assert.equal(parsed.ok, true, parsed.error);
});

test('a missing or empty read falls back to sample data, and a real snapshot does not', () => {
  assert.equal(viewFromRead({ missing: true }, now).sample, true);
  assert.equal(viewFromRead({ missing: false, payload: { projects: [] } }, now).sample, true);
  const example = JSON.parse(readFileSync(path.join(root, 'scripts/command-center-snapshot.example.json'), 'utf8'));
  const live = viewFromRead({ missing: false, payload: example }, now);
  assert.equal(live.sample, false);
  assert.equal(live.projects[0].name, 'Franchise Tape');
  assert.equal(live.documents[0].typeLabel, 'Draft');
});

test('one RPC carries the normalized snapshot and the review decision', async () => {
  const snapshot = normalizeSnapshot(buildSampleSnapshot(now)).value;
  const calls = [];
  const db = { async rpc(name, args) {
    calls.push({ name, args });
    return { data: { applied: false, confirmation: 'review' } };
  } };
  const plan = await applySnapshot(db, snapshot, { preview: true });
  assert.equal(plan.applied, false);
  assert.equal(calls.length, 1);
  const { name, args } = calls[0];
  assert.equal(name, 'cc_sync_snapshot');
  assert.equal(args.p_preview, true);
  assert.equal(args.p_confirmation, null);
  assert.equal(args.p_board.documents[0].doc_type, snapshot.documents[0].type);
  assert.equal(args.p_board.projects[0].owner_agent_id, snapshot.projects[0].ownerAgentId);
  assert.equal(args.p_board.assignments[0].agent_id, snapshot.assignments[0].agentId);
  await applySnapshot(db, snapshot, { confirmation: plan.confirmation });
  assert.equal(calls[1].args.p_confirmation, 'review');
  await assert.rejects(applySnapshot({ rpc: async () => ({ error: new Error('DB unavailable') }) }, snapshot), /DB unavailable/);
});

test('sync auth is admin or a bearer secret, and a missing secret never matches', () => {
  assert.equal(commandAccess('admin'), true);
  assert.equal(commandAccess('member'), false);
  assert.equal(bearerMatches(undefined, undefined), false);
  assert.equal(bearerMatches('Bearer secret', undefined), false);
  assert.equal(bearerMatches('Bearer secret', ''), false);
  assert.equal(bearerMatches('Bearer nope', 'secret'), false);
  assert.equal(bearerMatches('Bearer secret', 'secret'), true);
});

test('the migration locks the new tables to the service role and does not seed rows', () => {
  const sql = readFileSync(path.join(root, 'supabase/migrations/20261217140000_command_center.sql'), 'utf8');
  for (const table of ['cc_projects', 'cc_agents', 'cc_project_agents', 'cc_items', 'cc_activity', 'cc_documents']) {
    assert.match(sql, new RegExp(`CREATE TABLE public\\.${table}`));
    assert.match(sql, new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY`));
    assert.match(sql, new RegExp(`REVOKE ALL ON TABLE public\\.${table} FROM anon, authenticated`));
    assert.match(sql, new RegExp(`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public\\.${table} TO service_role`));
  }
  assert.match(sql, /status IN \('open', 'answered'\)/);
  assert.doesNotMatch(sql, /INSERT INTO/i);
  assert.doesNotMatch(sql, /GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public\.cc_projects TO anon/);
});
