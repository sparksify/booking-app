import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGenesisRoom, dedupeExcluded, isAutoReply, isMissingRelation, missingColumnName, readableReply } from '../lib/pipeline/genesisRoom.mjs';
import { readGenesisRoom, readTable } from '../lib/pipeline/genesisRoomQuery.mjs';
import { sequencePreview, SEQUENCE_URL } from '../lib/pipeline/genesisSequencePreview.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = file => readFileSync(path.join(root, file), 'utf8');

function mockDb(responder) {
  return {
    from(table) {
      const state = { order: null };
      const api = {
        select() { return api; },
        order(column) { state.order = column; return api; },
        range(from, to) { state.range = [from, to]; return api; },
        then(resolve, reject) {
          try { resolve(responder(table, state)); } catch (error) { reject(error); }
        },
      };
      return api;
    },
  };
}

test('missing columns and missing tables are recognized without crashing', () => {
  assert.equal(missingColumnName("Could not find the 'source_agent' column of 'genesis_leads' in the schema cache"), 'source_agent');
  assert.equal(missingColumnName('column pipeline_franchises.detected_at does not exist'), 'detected_at');
  assert.equal(isMissingRelation({ code: 'PGRST205', message: "Could not find the table 'public.pipeline_franchises' in the schema cache" }), true);
  assert.equal(isMissingRelation({ code: '42P01', message: 'relation "public.genesis_intake" does not exist' }), true);
  assert.equal(isMissingRelation({ code: 'PGRST204', message: "Could not find the 'state' column" }), false);
});

test('an empty room and a room with missing optional fields still normalize', () => {
  const empty = buildGenesisRoom({ generatedAt: '2026-12-11T18:00:00.000Z' });
  assert.equal(empty.kpis.total_brands, 0);
  assert.equal(empty.kpis.ready, 0);
  assert.equal(empty.kpis.sent, 0);
  assert.equal(empty.kpis.warm_replies, 0);
  assert.equal(empty.kpis.excluded, 0);
  assert.deepEqual(empty.brands, []);
  const sparse = buildGenesisRoom({
    generatedAt: '2026-12-11T18:00:00.000Z',
    leads: [{ id: 'l1', business_name: 'Solo Cafe', dry_run: false }],
    prospects: [{ id: 'p1' }],
    intake: [{ id: 'i1', status: 'queued', payload: { business_name: 'Queued Co', source_agent: 'Trace' } }],
    replies: [],
    franchises: [],
    catalog: [],
  });
  assert.equal(sparse.brands.length, 3);
  assert.equal(sparse.brands.find(brand => brand.id === 'intake:i1').source_agent, 'trace');
  assert.equal(sparse.brands.find(brand => brand.id === 'intake:i1').stage, 'Staged / Queued');
  assert.equal(sparse.brands.find(brand => brand.id === 'lead:l1').stage, 'No Match');
  assert.equal(JSON.stringify(sparse).includes('undefined'), false);
  for (const brand of sparse.brands) assert.equal(brand._flags, undefined);
});

test('live stages, smartlead fields, and warm replies are counted from real shapes', () => {
  const room = buildGenesisRoom({
    generatedAt: '2026-12-11T18:00:00.000Z',
    leads: [
      {
        id: 'ready', business_name: 'Mercado', city: 'Phoenix', state: 'AZ', source_agent: 'harbor',
        status: 'Enriched', email: 'Ana@Mercado.example', inbox_type: 'personal', verification: 'ok',
        owner_name: 'Ana Ruiz', owner_first: 'Ana', signal: 'James Beard semifinalist',
        franchise_check: 'claude_clear', rating: 4.8, review_count: 120,
        smartlead_status: null, smartlead_campaign_id: null, smartlead_loaded_at: null,
        icebreaker: { email1: { subject: 'a white paper on Mercado', body: 'We put together a white paper.' } },
      },
      { id: 'dry', business_name: 'Hidden', dry_run: true, status: 'Enriched', email: 'a@hidden.example' },
      { id: 'nomatch', business_name: 'Quiet', status: 'No Match', city: 'Dallas, TX' },
    ],
    prospects: [
      { id: 'sent', business_name: 'Loaded Co', city: 'Dallas TX', email: 'owner@loaded.example', loaded: true, smartlead_status: 'loaded', verification: 'ok', total_score: 18 },
      { id: 'hold', business_name: 'Catch Co', email: 'a@catch.example', smartlead_status: 'held_catch_all', verification: 'catch_all', inbox_type: 'catch_all' },
      { id: 'draft', business_name: 'Draft Co', email: 'a@draft.example', smartlead_status: 'draft_only', signals: ['4.9 stars', '80 reviews', '3 locations'] },
    ],
    intake: [{ id: 'q', status: 'processing', payload: { business_name: 'In Flight', city: 'Austin' } }],
    replies: [
      { id: 'r1', prospect_id: 'sent', business_name: 'Loaded Co', email: 'owner@loaded.example', classification: 'INTERESTED', reply_text: 'Yes, this sounds interesting.', replied_at: '2026-12-10T15:00:00.000Z' },
      { id: 'r2', email: 'bot@zendesk.example', business_name: 'Helpdesk', classification: 'QUESTION', reply_text: '{"text":"##- Please type your reply above this line -##"}', replied_at: '2026-12-09T15:00:00.000Z' },
      { id: 'r3', email: 'test@example.com', business_name: 'Test', classification: 'INTERESTED', reply_text: 'send the deck', replied_at: '2026-12-11T15:00:00.000Z' },
    ],
    franchises: [
      { id: 'f1', business_name: 'Chain Co', domain: 'Chain.example', city: 'Austin', franchise_check: 'claude_detected', detected_at: '2026-12-01T00:00:00.000Z' },
      { id: 'f2', business_name: 'Chain Company', domain: 'www.chain.example', city: 'Austin', franchise_check: 'keyword_match' },
    ],
    catalog: [
      { id: 'c1', brand: 'Chain Co', domain: 'chain.example', city: 'Austin', evidence_kind: 'page', evidence_detail: 'Franchise opportunities', confidence: 'high' },
      { id: 'c2', brand: 'Independent Again', domain: 'free.example', override_reason: 'Not a franchise', overridden_at: '2026-12-02T00:00:00.000Z' },
    ],
  });

  assert.equal(room.kpis.total_brands, 6);
  assert.equal(room.brands.some(brand => brand.brand === 'Hidden'), false);
  const ready = room.brands.find(brand => brand.brand === 'Mercado');
  assert.equal(ready.stage, 'Ready / Enriched');
  assert.equal(ready.place, 'Phoenix, AZ');
  assert.equal(ready.email_status, 'Verified');
  assert.equal(ready.source_agent, 'harbor');
  assert.equal(ready.signal, 'James Beard semifinalist');
  assert.equal(ready.franchise_gate.label, 'Cleared as independent');
  assert.equal(ready.stored_draft.retired_white_paper, true);
  assert.equal(room.brands.find(brand => brand.brand === 'Quiet').place, 'Dallas, TX');
  const sent = room.brands.find(brand => brand.brand === 'Loaded Co');
  assert.equal(sent.stage, 'Replied');
  assert.equal(sent.loaded, true);
  assert.equal(sent.place, 'Dallas, TX');
  assert.equal(sent.replies[0].text, 'Yes, this sounds interesting.');
  assert.equal(room.brands.find(brand => brand.brand === 'Catch Co').stage, 'Hold');
  assert.equal(room.brands.find(brand => brand.brand === 'Catch Co').email_status, 'Catch-all');
  const draft = room.brands.find(brand => brand.brand === 'Draft Co');
  assert.equal(draft.stage, 'Ready / Enriched');
  assert.equal(draft.rating, 4.9);
  assert.equal(draft.review_count, 80);
  assert.equal(draft.locations, 3);
  assert.equal(room.kpis.ready, 2);
  assert.equal(room.kpis.sent, 1);
  assert.equal(room.kpis.warm_replies, 1);
  assert.equal(room.replies[0].classification, 'INTERESTED');
  assert.equal(room.replies.find(reply => reply.id === 'r2').auto, true);
  assert.equal(room.replies.find(reply => reply.id === 'r2').text, '##- Please type your reply above this line -##');
  assert.equal(room.replies.find(reply => reply.id === 'r3').auto, true);
  assert.equal(room.kpis.excluded, 1);
  assert.equal(room.excluded[0].domain, 'chain.example');
  assert.match(room.excluded[0].why, /Classifier detected a franchise/);
  assert.match(room.excluded[0].why, /Franchise page/);
  assert.equal(room.source_agents.includes('harbor'), true);
});

test('reply text and auto-replies stay readable', () => {
  assert.equal(readableReply('<p>Hello<br>there</p>'), 'Hello\nthere');
  assert.equal(isAutoReply({ email: 'a@cafe.example', text: "We couldn't find a magicpin account linked to this email.", classification: 'QUESTION' }), true);
  assert.equal(isAutoReply({ email: 'owner@cafe.example', text: 'Yes please send the white paper over.', classification: 'INTERESTED' }), false);
});

test('a withdrawn intake is counted on its own and left out of active brand totals', () => {
  const room = buildGenesisRoom({
    generatedAt: '2026-12-15T00:00:00.000Z',
    intake: [
      { id: 'open', status: 'queued', payload: { business_name: 'Open Co', source_agent: 'trace' } },
      { id: 'gone', status: 'failed', withdrawn: true, last_error: 'withdrawn: not_a_fit', payload: { business_name: 'Gone Co', source_agent: 'trace' } },
    ],
  });
  assert.equal(room.kpis.total_brands, 1);
  assert.equal(room.kpis.withdrawn, 1);
  assert.equal(room.kpis.ready, 0);
  assert.equal(room.brands.find(brand => brand.brand === 'Gone Co').stage, 'Withdrawn');
  assert.equal(room.brands.find(brand => brand.brand === 'Open Co').stage === 'Withdrawn', false);
});

test('excluded franchises dedupe the table and the catalog and skip overrides', () => {
  const rows = dedupeExcluded(
    [{ id: '1', business_name: 'Alpha', domain: 'alpha.example', franchise_check: 'sibling_page_match' }],
    [{ id: '1', brand: 'Alpha', domain: 'alpha.example', evidence_kind: 'classifier', evidence_detail: 'FDD', confidence: 'high' }],
  );
  assert.equal(rows.length, 1);
  assert.match(rows[0].why, /related page/);
  assert.match(rows[0].why, /Classifier/);
});

test('the active sequence preview is the video page, filled from a live lead', () => {
  const steps = sequencePreview({ brand: 'Mercado', owner_first: 'Ana', city: 'Phoenix' });
  assert.equal(steps.length, 3);
  assert.equal(steps[0].day, 0);
  assert.equal(steps[1].day, 3);
  assert.equal(steps[2].day, 8);
  assert.match(steps[0].variants[0].subject, /Mercado in more cities/);
  assert.match(steps[0].variants[0].body, /Ana,/);
  assert.match(steps[0].variants[0].body, /standout local businesses in Phoenix/);
  assert.match(steps[0].variants[0].body, new RegExp(SEQUENCE_URL.replace(/\./g, '\\.')));
  assert.equal(steps[1].variants[0].subject, '');
  assert.match(steps[1].thread_subject, /re: Mercado in more cities/);
  const text = JSON.stringify(steps);
  assert.doesNotMatch(text, /white paper/i);
  assert.doesNotMatch(text, /halloway\.com/i);
  const gaps = sequencePreview({ brand: 'Untitled' });
  assert.match(gaps[0].variants[0].body, /\{\{first_name\}\}/);
});

test('a missing table or a missing sort column does not fail the room', async () => {
  const db = mockDb((table, state) => {
    if (table === 'pipeline_franchises') return { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.pipeline_franchises' in the schema cache" } };
    if (table === 'franchise_brands' && state.order === 'found_at') return { data: null, error: { code: 'PGRST204', message: "Could not find the 'found_at' column of 'franchise_brands' in the schema cache" } };
    if (table === 'genesis_leads') return { data: [{ id: 'l1', business_name: 'Kept', status: 'Enriched', email: 'a@kept.example', verification: 'ok', inbox_type: 'personal' }], error: null };
    return { data: [], error: null };
  });
  const franchise = await readTable(db, 'pipeline_franchises', { order: 'detected_at', label: 'Excluded franchises' });
  assert.deepEqual(franchise.rows, []);
  assert.match(franchise.warnings[0], /not available/);
  const catalog = await readTable(db, 'franchise_brands', { order: 'found_at', label: 'Franchise catalog' });
  assert.deepEqual(catalog.rows, []);
  assert.match(catalog.warnings.join(' '), /found_at/);
  const room = await readGenesisRoom(db, '2026-12-11T18:00:00.000Z');
  assert.equal(room.brands.length, 1);
  assert.equal(room.brands[0].brand, 'Kept');
  assert.equal(room.kpis.excluded, 0);
  assert.ok(room.warnings.length >= 1);
});

test('the data room route is read-only and the page is not the hard-coded demo', () => {
  const api = source('pages/api/dashboard/genesis-room.js');
  const page = source('pages/dashboard/radar/registry.jsx');
  const redirect = source('pages/dashboard/genesis.jsx');
  const nav = source('lib/nav.js');
  const query = source('lib/pipeline/genesisRoomQuery.mjs');
  assert.match(api, /requirePipelineAccess/);
  assert.match(api, /getSupabaseAdmin/);
  assert.match(api, /req\.method !== 'GET'/);
  assert.doesNotMatch(api, /server\.smartlead\.ai|SMARTLEAD_API_KEY|pushGenesisToSmartlead|\.insert\(|\.update\(|\.delete\(/);
  assert.doesNotMatch(query, /server\.smartlead\.ai|SMARTLEAD_API_KEY|\.insert\(|\.update\(|\.delete\(/);
  assert.match(query, /select\('\*'\)/);
  assert.match(page, /guardDashboardPage\(context, '\/dashboard\/radar\/registry'\)/);
  assert.match(page, /\/api\/dashboard\/genesis-room/);
  assert.match(page, /<title>RADAR Registry — KANSO<\/title>/);
  assert.match(page, /<h1>RADAR Registry<\/h1>/);
  assert.match(page, /Radar, intake, and history/);
  assert.doesNotMatch(page, /Franchise Genesis|Genesis Data Room/);
  assert.match(page, /white-paper sequence is retired/);
  assert.match(page, /All brands/);
  assert.match(page, /Warm replies/);
  assert.match(page, /Outbound messages/);
  assert.match(page, /Excluded franchises/);
  assert.doesNotMatch(page, /Twisted Fork|Kitchen Table Reno|twistedfork915/);
  assert.match(redirect, /destination: `\/dashboard\/radar\$\{search\}`/);
  assert.match(nav, /href: '\/dashboard\/radar',\s+label: 'RADAR'/);
  assert.doesNotMatch(nav, /Genesis Data Room/);
  assert.match(nav, /'\/dashboard\/radar': \['\/dashboard\/genesis'\]/);
});
