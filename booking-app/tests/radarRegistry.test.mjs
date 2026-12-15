import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  KNOWN_AGENTS,
  KNOWN_STATUSES,
  cleanSearch,
  externalHref,
  isRegistryId,
  ownerLabel,
  parseRegistryQuery,
  placeLabel,
  readRadarRegistry,
  readRadarRegistryDetail,
  readRegistrySummary,
  registryLabel,
  searchOrFilter,
  tally,
} from '../lib/pipeline/radarRegistry.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = file => readFileSync(path.join(root, file), 'utf8');

function mockDb({ rows = [], slim = [], touches = 0, detail = null, logs = [], fail = '' } = {}) {
  const calls = [];
  return {
    calls,
    from(table) {
      const state = { table, filters: [], orders: [], range: null, head: false, count: false, single: false, columns: '' };
      const api = {
        select(columns, options) {
          state.columns = columns;
          state.count = Boolean(options?.count);
          state.head = Boolean(options?.head);
          return api;
        },
        eq(column, value) { state.filters.push(['eq', column, value]); return api; },
        or(value) { state.filters.push(['or', value]); return api; },
        order(column, options) { state.orders.push([column, options]); return api; },
        range(from, to) { state.range = [from, to]; return api; },
        maybeSingle() { state.single = true; return api; },
        then(resolve, reject) {
          calls.push({ ...state, filters: [...state.filters], orders: [...state.orders] });
          try {
            if (fail && ((fail === 'list' && state.count) || (fail === 'detail' && state.single) || (fail === table))) {
              resolve({ data: null, error: { code: 'XX000', message: 'database unavailable' }, count: null });
              return;
            }
            if (table === 'radar_outreach_log' && state.head) {
              resolve({ count: touches, error: null });
              return;
            }
            if (table === 'radar_outreach_log') {
              resolve({ data: logs, error: null });
              return;
            }
            if (state.single) {
              resolve({ data: detail, error: null });
              return;
            }
            const sourceRows = state.count ? rows : slim;
            const start = state.range ? state.range[0] : 0;
            const end = state.range ? state.range[1] + 1 : sourceRows.length;
            resolve({
              data: sourceRows.slice(start, end),
              error: null,
              count: state.count ? sourceRows.length : null,
            });
          } catch (error) {
            reject(error);
          }
        },
      };
      return api;
    },
  };
}

test('search text is quoted for PostgREST and cannot change the filter shape', () => {
  assert.equal(cleanSearch('  Foo.com, (drop) %_ "x"  '), 'Foo.com drop x');
  assert.equal(cleanSearch('O\'Brien @ cafe'), 'O\'Brien @ cafe');
  const filter = searchOrFilter('foo.com');
  for (const column of ['brand_name', 'owner_full_name', 'normalized_domain', 'owner_email', 'city', 'state']) {
    assert.match(filter, new RegExp(`${column}\\.ilike\\."%foo\\.com%"`));
  }
  assert.equal(searchOrFilter(''), '');
  assert.equal(searchOrFilter(cleanSearch('%')), '');
});

test('query params stay inside the whitelist', () => {
  const parsed = parseRegistryQuery({
    q: 'Austin',
    owner: 'Trace',
    channel: 'smartlead',
    status: 'queued_qa',
    page: '2',
    pageSize: '50',
    sort: 'brand_name',
    dir: 'asc',
  });
  assert.deepEqual(parsed, {
    q: 'Austin', owner: 'trace', channel: 'smartlead', status: 'queued_qa',
    page: 2, pageSize: 50, sort: 'brand_name', dir: 'asc',
  });
  const rejected = parseRegistryQuery({
    owner: 'trace;or',
    sort: 'notes',
    dir: 'delete',
    page: '-1',
    pageSize: '5000',
  });
  assert.equal(rejected.owner, '');
  assert.equal(rejected.sort, 'claimed_at');
  assert.equal(rejected.dir, 'desc');
  assert.equal(rejected.page, 0);
  assert.equal(rejected.pageSize, 25);
});

test('summary counts keep every known agent and status, including zeros', () => {
  const rows = [
    { owner_agent: 'trace', status: 'claimed', primary_channel: 'email' },
    { owner_agent: 'trace', status: 'contacted', primary_channel: 'smartlead' },
    { owner_agent: 'matlock', status: 'claimed', primary_channel: 'linkedin' },
  ];
  const agents = tally(rows, 'owner_agent', KNOWN_AGENTS);
  const statuses = tally(rows, 'status', KNOWN_STATUSES);
  assert.equal(agents.find(item => item.key === 'claire').count, 0);
  assert.equal(agents.find(item => item.key === 'trace').count, 2);
  assert.equal(agents.find(item => item.key === 'matlock').count, 1);
  assert.equal(agents[0].key, 'trace');
  assert.equal(statuses.find(item => item.key === 'queued_qa').count, 0);
  assert.equal(statuses.find(item => item.key === 'booked').count, 0);
  assert.equal(statuses.find(item => item.key === 'do_not_contact').count, 0);
  assert.equal(statuses.filter(item => item.key === 'claimed')[0].count, 2);
});

test('links, names, and places normalize without inventing a url', () => {
  assert.equal(externalHref('leticiasmexicancocina.com'), 'https://leticiasmexicancocina.com');
  assert.equal(externalHref('https://www.linkedin.com/in/jane'), 'https://www.linkedin.com/in/jane');
  assert.equal(externalHref('javascript:alert(1)'), '');
  assert.equal(externalHref(''), '');
  assert.equal(ownerLabel({ owner_first_name: 'Jane', owner_last_name: 'Doe' }), 'Jane Doe');
  assert.equal(ownerLabel({ owner_full_name: 'Pinky Cole' }), 'Pinky Cole');
  assert.equal(placeLabel({ city: 'Las Vegas, NV', state: null }), 'Las Vegas, NV');
  assert.equal(placeLabel({ city: 'Austin', state: 'TX' }), 'Austin, TX');
  assert.equal(registryLabel('queued_qa'), 'Queued QA');
  assert.equal(isRegistryId('bcdd2f6f-23fa-4ca7-80fd-6e83016cfca1'), true);
  assert.equal(isRegistryId('not-an-id'), false);
});

test('withdrawn rows are counted on their own and left out of the active total', async () => {
  const db = mockDb({
    slim: [
      { owner_agent: 'trace', status: 'claimed', primary_channel: 'email' },
      { owner_agent: 'donna', status: 'withdrawn', primary_channel: 'email' },
      { owner_agent: 'donna', status: 'disqualified', primary_channel: 'email' },
    ],
  });
  const summary = await readRegistrySummary(db);
  assert.equal(summary.total, 3);
  assert.equal(summary.withdrawn, 1);
  assert.equal(summary.active, 2);
  assert.equal(summary.statuses.find(item => item.key === 'withdrawn').count, 1);
  assert.equal(summary.statuses.find(item => item.key === 'disqualified').count, 1);
});

test('the list query filters, pages, and still returns a full summary', async () => {
  const slim = Array.from({ length: 1000 }, () => ({ owner_agent: 'trace', status: 'claimed', primary_channel: 'email' }));
  slim[0] = { owner_agent: 'donna', status: 'booked', primary_channel: 'linkedin' };
  const db = mockDb({
    rows: [{ id: '1', brand_name: 'Cafe' }, { id: '2', brand_name: 'Diner' }],
    slim,
    touches: 4,
  });
  const payload = await readRadarRegistry(db, parseRegistryQuery({
    q: 'cafe', owner: 'donna', channel: 'linkedin', status: 'booked', page: '1', pageSize: '25',
  }));
  assert.equal(payload.total, 2);
  assert.equal(payload.page, 1);
  assert.deepEqual(payload.rows, []);
  assert.equal(payload.summary.total, 1000);
  assert.equal(payload.summary.touches, 4);
  assert.equal(payload.summary.agents.find(item => item.key === 'donna').count, 1);
  const list = db.calls.find(call => call.count);
  assert.deepEqual(list.filters, [
    ['eq', 'owner_agent', 'donna'],
    ['eq', 'primary_channel', 'linkedin'],
    ['eq', 'status', 'booked'],
    ['or', searchOrFilter('cafe')],
  ]);
  assert.deepEqual(list.range, [25, 49]);
  assert.equal(list.columns.includes('notes'), false);
  const summaryPages = db.calls.filter(call => call.table === 'radar_registry' && !call.count && !call.single);
  assert.equal(summaryPages.length, 2);
});

test('detail loads the row and its touches in chronological order', async () => {
  const id = 'bcdd2f6f-23fa-4ca7-80fd-6e83016cfca1';
  const db = mockDb({
    detail: { id, brand_name: 'Cafe', notes: 'Locked' },
    logs: [{ id: 'a', action: 'claimed', created_at: '2026-12-13T00:00:00Z' }],
  });
  assert.equal(await readRadarRegistryDetail(db, 'nope'), null);
  assert.equal(db.calls.length, 0);
  const detail = await readRadarRegistryDetail(db, id);
  assert.equal(detail.row.brand_name, 'Cafe');
  assert.equal(detail.touches.length, 1);
  const logCall = db.calls.find(call => call.table === 'radar_outreach_log');
  assert.deepEqual(logCall.orders[0], ['created_at', { ascending: true }]);
  assert.deepEqual(logCall.filters, [['eq', 'registry_id', id]]);
});

test('database errors surface to the caller instead of an empty registry', async () => {
  await assert.rejects(() => readRadarRegistry(mockDb({ fail: 'list' }), parseRegistryQuery({})));
  await assert.rejects(() => readRadarRegistryDetail(mockDb({ fail: 'detail' }), 'bcdd2f6f-23fa-4ca7-80fd-6e83016cfca1'));
});

test('the data room reads the registry through the service-role route', () => {
  const route = source('pages/api/dashboard/radar-registry.js');
  const lib = source('lib/pipeline/radarRegistry.mjs');
  const page = source('pages/dashboard/radar/registry.jsx');
  const view = source('components/radar/MasterRegistry.jsx');
  assert.doesNotMatch(lib, /\.insert\(|\.update\(|\.delete\(|\.upsert\(/);
  assert.match(route, /getSupabaseAdmin/);
  assert.match(route, /requirePipelineAccess/);
  assert.match(route, /req\.method !== 'GET'/);
  assert.doesNotMatch(route, /getSupabase\(|NEXT_PUBLIC_SUPABASE_ANON_KEY|\.insert\(|\.update\(|\.delete\(/);
  assert.match(page, /Master Registry/);
  assert.match(view, /\/api\/dashboard\/radar-registry/);
  assert.doesNotMatch(view, /getSupabase|SUPABASE_SERVICE_ROLE|radar_registry/);
});
