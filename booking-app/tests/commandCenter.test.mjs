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

function memoryDb() {
  const tables = {
    cc_projects: [],
    cc_agents: [],
    cc_project_agents: [],
    cc_items: [],
    cc_activity: [],
    cc_documents: [],
  };
  return {
    tables,
    from(table) {
      const state = { op: 'select', rows: [], filters: [] };
      const api = {
        upsert(rows) { state.op = 'upsert'; state.rows = Array.isArray(rows) ? rows : [rows]; return api; },
        select() { state.op = 'select'; return api; },
        delete() { state.op = 'delete'; return api; },
        in(column, values) { state.filters.push(row => values.includes(row[column])); return api; },
        eq(column, value) { state.filters.push(row => row[column] === value); return api; },
        then(resolve, reject) {
          try { resolve(run()); } catch (error) { reject(error); }
        },
      };
      function key(row) {
        return table === 'cc_project_agents' ? `${row.project_id}:${row.agent_id}` : row.id;
      }
      function run() {
        const list = tables[table];
        if (state.op === 'upsert') {
          for (const row of state.rows) {
            const found = list.find(existing => key(existing) === key(row));
            if (found) Object.assign(found, row);
            else list.push({ ...row });
          }
          return { error: null };
        }
        if (state.op === 'delete') {
          tables[table] = list.filter(row => !state.filters.every(check => check(row)));
          return { error: null };
        }
        return { data: list.filter(row => state.filters.every(check => check(row))).map(row => ({ ...row })), error: null };
      }
      return api;
    },
  };
}

test('a full snapshot upserts and then removes rows that were left out', async () => {
  const db = memoryDb();
  const first = normalizeSnapshot(buildSampleSnapshot(now));
  assert.equal(first.ok, true, first.error);
  const counts = await applySnapshot(db, first.value);
  assert.equal(counts.projects, 7);
  assert.equal(db.tables.cc_projects.length, 7);
  assert.ok(db.tables.cc_documents.some(row => row.id === 'doc-rro-milestones'));

  const raw = buildSampleSnapshot(now);
  const next = normalizeSnapshot({
    ...raw,
    projects: raw.projects.filter(project => project.id !== 'rankrentos'),
    agents: raw.agents.filter(agent => !['rowan', 'devon', 'priya'].includes(agent.id)),
    assignments: raw.assignments.filter(link => link.projectId !== 'rankrentos'),
    items: raw.items.filter(item => item.projectId !== 'rankrentos'),
    activity: raw.activity.filter(entry => entry.projectId !== 'rankrentos'),
    documents: raw.documents.filter(doc => doc.projectId !== 'rankrentos'),
  });
  assert.equal(next.ok, true, next.error);
  await applySnapshot(db, next.value);
  assert.deepEqual(db.tables.cc_projects.map(row => row.id).sort(), next.value.projects.map(project => project.id).sort());
  assert.equal(db.tables.cc_documents.some(row => row.project_id === 'rankrentos'), false);
  assert.equal(db.tables.cc_agents.some(row => row.id === 'rowan'), false);
  assert.ok(db.tables.cc_projects.some(row => row.id === 'franchise-tape' && row.owner_agent_id === 'mira'));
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
