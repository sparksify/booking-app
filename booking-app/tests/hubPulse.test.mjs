import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { orderedNavItems } from '../lib/nav.js';
import {
  chicagoWindows,
  isReplyAction,
  isSendAction,
  kansoUnreadable,
  loadKanso,
  prefersHub,
  sliceRecords,
  summarizeKanso,
  summarizeRadar,
  zonedMidnightUtc,
} from '../lib/hub/pulse.mjs';
import { parseStatusUpdate, presentNeed, safeHref } from '../lib/hub/desk.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const monday = new Date('2026-12-14T15:00:00.000Z');
const wednesday = new Date('2026-12-16T15:00:00.000Z');

function chicagoClock(date) {
  return Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(date).map(part => [part.type, part.value]));
}

test('central windows start at local midnight and the week starts Monday', () => {
  const mondayWindow = chicagoWindows(monday);
  const mondayClock = chicagoClock(mondayWindow.todayStart);
  assert.equal(mondayClock.day, '14');
  assert.equal(mondayClock.hour, '00');
  assert.equal(mondayWindow.todayStart.toISOString(), mondayWindow.weekStart.toISOString());

  const wednesdayWindow = chicagoWindows(wednesday);
  assert.equal(chicagoClock(wednesdayWindow.todayStart).day, '16');
  assert.equal(chicagoClock(wednesdayWindow.weekStart).day, '14');
  assert.equal(chicagoClock(zonedMidnightUtc(2026, 7, 15)).hour, '00');
  assert.equal(chicagoClock(zonedMidnightUtc(2026, 7, 15)).day, '15');
});

test('radar counts registry rows once and adds only unregistered upstream leads', () => {
  const pulse = summarizeRadar({
    registry: [
      { id: 'r1', brand_name: 'Alpha', city: 'Austin', state: 'TX', status: 'claimed', created_at: '2026-12-16T14:00:00.000Z', source_table: 'trace_prospects', source_record_id: 't1' },
      { id: 'r2', brand_name: 'Bravo', city: 'Dallas', state: 'TX', status: 'contacted', created_at: '2026-12-15T18:00:00.000Z', source_table: 'pipeline_prospects', source_record_id: 'p1' },
      { id: 'r3', brand_name: 'Charlie', status: 'claimed', created_at: '2026-12-13T18:00:00.000Z' },
    ],
    outreach: [
      { id: 'o1', registry_id: 'r1', action: 'claimed', created_at: '2026-12-16T14:00:00.000Z' },
      { id: 'o2', registry_id: 'r1', action: 'email_sent', created_at: '2026-12-16T15:00:00.000Z' },
      { id: 'o3', registry_id: 'r2', action: 'replied', created_at: '2026-12-16T16:00:00.000Z' },
    ],
    prospects: [
      { id: 'p1', business_name: 'Bravo', city: 'Dallas', loaded: true, created_at: '2026-12-15T18:00:00.000Z' },
      { id: 'p2', business_name: 'Delta', city: 'Houston', loaded: true, created_at: '2026-12-10T18:00:00.000Z' },
      { id: 'p3', business_name: 'Echo', loaded: false, created_at: '2026-12-16T14:00:00.000Z' },
    ],
    replies: [
      { id: 'y1', business_name: 'Foxtrot', city: 'Miami', classification: 'INTERESTED', replied_at: '2026-12-01T12:00:00.000Z' },
    ],
    trace: [
      { id: 't1', business_name: 'Alpha', city: 'Austin', state: 'TX', lifecycle_state: 'screened', created_at: '2026-12-16T13:00:00.000Z' },
      { id: 't2', business_name: 'Golf', city: 'Tampa', state: 'FL', lifecycle_state: 'screened', created_at: '2026-12-16T13:30:00.000Z' },
    ],
    scout: [],
    genesis: [
      { id: 'g1', business_name: 'Hotel', city: 'Boise', state: 'ID', stage: 'done', created_at: '2026-12-16T12:00:00.000Z' },
    ],
  }, wednesday);

  assert.equal(pulse.metrics.new_today, 3);
  assert.equal(pulse.metrics.new_week, 4);
  assert.equal(pulse.metrics.processed, 3);
  assert.equal(pulse.metrics.outreach, 3);
  assert.equal(pulse.metrics.replies, 2);
  assert.equal(pulse.records.new_today.some(row => row.title === 'Alpha' && row.id === 'registry:r1'), true);
  assert.equal(pulse.records.new_today.some(row => row.id === 'trace_prospects:t1'), false);
  assert.equal(pulse.records.outreach.filter(row => row.title === 'Bravo').length, 1);
  assert.equal(isSendAction('claimed'), false);
  assert.equal(isSendAction('email_sent'), true);
  assert.equal(isReplyAction('replied'), true);
  assert.match(pulse.records.replies.find(row => row.title === 'Foxtrot').href, /tab=replies/);
});

test('withdrawn registry rows stay out of active radar counts and still lock the source', () => {
  const pulse = summarizeRadar({
    registry: [
      { id: 'r1', brand_name: 'Alpha', status: 'withdrawn', created_at: '2026-12-16T14:00:00.000Z', source_table: 'trace_prospects', source_record_id: 't1' },
      { id: 'r2', brand_name: 'Bravo', status: 'claimed', created_at: '2026-12-16T14:00:00.000Z' },
    ],
    outreach: [{ id: 'o1', registry_id: 'r1', action: 'email_sent', created_at: '2026-12-16T15:00:00.000Z' }],
    prospects: [],
    replies: [],
    trace: [
      { id: 't1', business_name: 'Alpha', city: 'Austin', state: 'TX', lifecycle_state: 'screened', created_at: '2026-12-16T13:00:00.000Z' },
    ],
    scout: [],
    genesis: [],
  }, wednesday);
  assert.equal(pulse.metrics.withdrawn, 1);
  assert.equal(pulse.metrics.new_today, 1);
  assert.equal(pulse.metrics.processed, 0);
  assert.equal(pulse.metrics.outreach, 0);
  assert.equal(pulse.records.new_today.some(row => row.title === 'Alpha'), false);
  assert.equal(pulse.records.new_today.some(row => row.id === 'trace_prospects:t1'), false);
  assert.equal(pulse.records.new_today.some(row => row.title === 'Bravo'), true);
});

test('an empty kanso schema is not connected, and rows become real counts', () => {
  assert.equal(summarizeKanso({ candidates: [] }).connected, false);
  assert.equal(summarizeKanso({ candidates: [] }).reason, 'No data connected yet');
  const pulse = summarizeKanso({
    candidates: [
      { id: 'c1', status: 'active', full_name: 'Ada', city: 'Austin', state: 'TX', created_at: '2026-12-16T14:00:00.000Z' },
    ],
    progression: [{ id: 1, candidate_id: 'c1', stage: 'intro', achieved_at: '2026-12-16T15:00:00.000Z' }],
    engagements: [{ id: 9, kind: 'appointment', status: 'held', completed_at: '2026-12-16T16:00:00.000Z' }],
    conversations: [{ id: 4, channel: 'email', last_message_at: '2026-12-16T17:00:00.000Z' }],
  }, wednesday);
  assert.equal(pulse.connected, true);
  assert.deepEqual(pulse.metrics, { new_today: 1, new_week: 1, processed: 1, outreach: 1, replies: 1 });
});

test('kanso stays disconnected when the schema is locked or empty', async () => {
  assert.equal(kansoUnreadable({ code: '42501', message: 'permission denied for schema kanso' }), true);
  assert.equal(kansoUnreadable({ code: 'XX000', message: 'timeout' }), false);
  const calls = [];
  const db = {
    schema() {
      return {
        from(table) {
          calls.push(table);
          return {
            select() {
              return {
                then(resolve) { resolve({ count: 0, error: null }); },
              };
            },
          };
        },
      };
    },
  };
  const pulse = await loadKanso(db, wednesday);
  assert.equal(pulse.connected, false);
  assert.deepEqual(calls, ['candidate']);
});

test('phone login lands on the hub and saved nav still pins it first', () => {
  assert.equal(prefersHub('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'), true);
  assert.equal(prefersHub('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)'), false);
  assert.equal(prefersHub('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'), false);
  assert.equal(prefersHub('Mozilla/5.0 (Linux; Android 14; Pixel 8)'), false);
  assert.equal(prefersHub('Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile'), true);
  const order = orderedNavItems(['/dashboard/settings', '/dashboard/analytics']);
  assert.equal(order[0].href, '/dashboard/hub');
  assert.equal(order[1].href, '/dashboard/settings');
});

test('needs steve links and status updates stay narrow', () => {
  assert.equal(safeHref('javascript:alert(1)'), '');
  assert.equal(safeHref('//evil.example'), '');
  assert.equal(safeHref('https://example.com/path'), 'https://example.com/path');
  assert.equal(safeHref('/dashboard/radar?tab=replies'), '/dashboard/radar?tab=replies');
  assert.deepEqual(parseStatusUpdate('12', 'done'), { id: '12', status: 'done' });
  assert.throws(() => parseStatusUpdate('0', 'done'), error => error.code === 'BAD_INPUT');
  assert.throws(() => parseStatusUpdate('12', 'closed'), error => error.code === 'BAD_INPUT');
  const item = presentNeed({
    id: 4,
    title: 'Approve the list',
    detail: 'Two names are waiting',
    business: 'radar',
    status: 'open',
    due_at: null,
    link: 'javascript:alert(1)',
    created_at: '2026-12-14T15:00:00.000Z',
    updated_at: '2026-12-14T15:00:00.000Z',
    done_at: null,
  });
  assert.equal(item.href, '');
  assert.equal(item.status, 'open');
  const page = sliceRecords([{ id: 'a' }, { id: 'b' }], 0);
  assert.equal(page.total, 2);
});

test('hub tables are locked to the service role with no policies and no seed rows', () => {
  const sql = readFileSync(path.join(root, 'supabase/migrations/20261214180000_hub_needs_steve_and_health.sql'), 'utf8');
  for (const table of ['needs_steve', 'business_health']) {
    assert.match(sql, new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`));
    assert.match(sql, new RegExp(`REVOKE ALL ON TABLE public\\.${table} FROM anon, authenticated;`));
    assert.match(sql, new RegExp(`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public\\.${table} TO service_role;`));
  }
  assert.match(sql, /REVOKE ALL ON SEQUENCE public\.needs_steve_id_seq FROM anon, authenticated;/);
  assert.match(sql, /GRANT USAGE, SELECT ON SEQUENCE public\.needs_steve_id_seq TO service_role;/);
  assert.doesNotMatch(sql, /create policy/i);
  assert.doesNotMatch(sql, /\binsert into\b/i);
  assert.match(sql, /business IN \('radar', 'kanso', 'deal_flow', 'wendbury'\)/);
  assert.match(sql, /status IN \('open', 'done'\)/);
  assert.match(sql, /status IN \('green', 'yellow', 'red'\)/);
});
