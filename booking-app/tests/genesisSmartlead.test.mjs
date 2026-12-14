import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APPROVED_SEQUENCE, SEQUENCE_URL } from '../lib/pipeline/franchiseSequence.mjs';
import { classifyIntakeDuplicate, planSmartleadBatch, resolveGenesisCampaignId, usableEmail } from '../lib/pipeline/smartleadGate.mjs';
import { pushGenesisToSmartlead } from '../lib/pipeline/genesisSmartlead.mjs';
import { isMissingIntakeTable } from '../lib/genesisIntake.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = file => readFileSync(path.join(root, file), 'utf8');

const owner = { owner_name: 'Jamie Morgan', owner_first: 'Jamie', owner_last: 'Morgan', owner_confidence: 'high' };

function fakeDb(tables) {
  return {
    from(table) {
      const state = { filters: [], update: null };
      const api = {
        select() { return api; },
        eq(key, value) { state.filters.push(row => row[key] === value); return api; },
        is(key, value) { state.filters.push(row => (value == null ? row[key] == null : row[key] === value)); return api; },
        or(expression) {
          state.filters.push(row => {
            if (row.smartlead_status == null && expression.includes('smartlead_status.is.null')) return true;
            if (row.smartlead_status === 'queued_for_smartlead' && expression.includes('queued_for_smartlead')) return true;
            if (row.smartlead_status === 'outreach_needs_review' && expression.includes('outreach_needs_review')) return true;
            return false;
          });
          return api;
        },
        ilike(key, value) { state.filters.push(row => String(row[key] || '').toLowerCase() === String(value).toLowerCase()); return api; },
        limit() { return api; },
        update(values) { state.update = values; return api; },
        then(resolve, reject) {
          try {
            const matched = (tables[table] || []).filter(row => state.filters.every(fn => fn(row)));
            if (state.update) matched.forEach(row => Object.assign(row, state.update));
            resolve({ data: matched.map(row => ({ ...row })), error: null });
          } catch (error) { reject(error); }
        },
      };
      return api;
    },
  };
}

test('the approved sequence is the halloway.co walkthrough, not the white paper', () => {
  const text = JSON.stringify(APPROVED_SEQUENCE);
  assert.match(text, new RegExp(SEQUENCE_URL.replace(/\./g, '\\.')));
  assert.match(text, /5-minute video/);
  assert.match(text, /The calculator takes about two minutes/);
  assert.match(text, /Steve Sparks/);
  assert.match(text, /Halloway \| halloway\.co/);
  assert.equal(APPROVED_SEQUENCE[0].variants[0].subject, '{{company_name}} in more cities?');
  assert.equal(APPROVED_SEQUENCE[0].variants[1].subject, 'a question about {{company_name}}');
  assert.equal(APPROVED_SEQUENCE[1].delay_in_days, 3);
  assert.equal(APPROVED_SEQUENCE[2].delay_in_days, 5);
  assert.equal(APPROVED_SEQUENCE[1].variants[0].subject, '');
  assert.doesNotMatch(text, /white paper/i);
  assert.doesNotMatch(text, /halloway\.com/i);
  assert.doesNotMatch(text, /3-minute/);
  assert.doesNotMatch(source('lib/pipeline/genesisSmartlead.mjs'), /process\.env\.SMARTLEAD_CAMPAIGN_ID/);
  assert.doesNotMatch(source('lib/pipeline/franchiseSequence.mjs'), /white paper/i);
  assert.match(source('pages/api/cron/genesis-intake.js'), /CRON_SECRET is not configured/);
  assert.match(source('pages/api/cron/genesis-intake.js'), /GENESIS_INTAKE_API_KEY is not configured/);
  assert.match(source('pages/api/cron/genesis-intake.js'), /genesis_intake is not installed/);
  assert.equal(isMissingIntakeTable({ code: 'PGRST205', message: "Could not find the table 'public.genesis_intake' in the schema cache" }), true);
  assert.equal(isMissingIntakeTable({ message: 'connection reset' }), false);
});

test('campaign id fails closed instead of using the legacy campaign', () => {
  assert.equal(resolveGenesisCampaignId({}).configured, false);
  assert.match(resolveGenesisCampaignId({ SMARTLEAD_CAMPAIGN_ID: 'september-campaign' }).reason, /GENESIS_SMARTLEAD_CAMPAIGN_ID/);
  assert.equal(resolveGenesisCampaignId({ GENESIS_SMARTLEAD_CAMPAIGN_ID: ' 2811 ' }).campaignId, '2811');
});

test('usable emails are work, confirmed freemail, and confirmed catch-all on the business domain', () => {
  assert.equal(usableEmail({ ...owner, email: 'jamie@cafe.example', domain: 'cafe.example', inbox_type: 'personal', verification: 'ok' }).kind, 'work');
  assert.equal(usableEmail({ ...owner, email: 'jamie@gmail.com', domain: 'cafe.example', inbox_type: 'freemail', verification: 'ok' }).kind, 'freemail');
  assert.equal(usableEmail({ ...owner, owner_confidence: 'low', email: 'jamie@gmail.com', inbox_type: 'freemail', verification: 'ok' }).ok, false);
  assert.equal(usableEmail({ ...owner, email: 'jamie@cafe.example', domain: 'cafe.example', inbox_type: 'catch_all', verification: 'catch_all' }).kind, 'catch_all');
  assert.equal(usableEmail({ ...owner, email: 'jamie@other.example', domain: 'cafe.example', inbox_type: 'catch_all', verification: 'catch_all' }).ok, false);
  assert.equal(usableEmail({ ...owner, email: 'info@cafe.example', domain: 'cafe.example', inbox_type: 'personal', verification: 'ok' }).reason, 'role_inbox');
  assert.equal(usableEmail({ ...owner, email: 'jamie@cafe.example', verification: 'ok', hold_reason: 'franchise', franchise_check: 'keyword_match' }).reason, 'franchise');
});

test('intake dedupes franchises, existing leads, and prospects before a new run', () => {
  const payload = { business_name: 'Example Coffee', domain: 'cafe.example', email: 'jamie@cafe.example', city: 'Austin' };
  assert.equal(classifyIntakeDuplicate(payload, {
    franchises: [{ id: 'f1', domain: 'cafe.example', brand_key: 'example coffee' }],
  }).reason, 'franchise');
  assert.equal(classifyIntakeDuplicate(payload, {
    franchises: [{ id: 'f1', domain: 'cafe.example', brand_key: 'example coffee', override_reason: 'verified non-franchise' }],
    leads: [],
  }), null);
  assert.equal(classifyIntakeDuplicate(payload, {
    leads: [{ id: 'l1', domain: 'cafe.example', brand_key: 'example coffee', city_key: 'austin', status: 'Enriched', dry_run: false }],
  }).table, 'genesis_leads');
  assert.equal(classifyIntakeDuplicate(payload, {
    leads: [{ id: 'l1', domain: 'cafe.example', brand_key: 'example coffee', city_key: 'austin', status: 'Error', dry_run: false }],
  }), null);
  assert.equal(classifyIntakeDuplicate(payload, {
    prospects: [{ id: 'p1', domain: 'cafe.example', email: 'owner@cafe.example', loaded: true, smartlead_status: 'loaded' }],
  }).reason, 'already_sent');
});

test('the push plan blocks franchises and already-sent domains, and does not call Smartlead while dry', () => {
  const campaign = resolveGenesisCampaignId({ GENESIS_SMARTLEAD_CAMPAIGN_ID: '2811' });
  const leads = [
    { id: 'work', ...owner, business_name: 'Example Coffee', domain: 'cafe.example', email: 'jamie@cafe.example', inbox_type: 'personal', verification: 'ok', city: 'Austin' },
    { id: 'role', ...owner, business_name: 'Role Shop', domain: 'role.example', email: 'info@role.example', inbox_type: 'personal', verification: 'ok' },
    { id: 'franchise', ...owner, business_name: 'Chain', domain: 'chain.example', email: 'a@chain.example', inbox_type: 'personal', verification: 'ok', hold_reason: 'franchise' },
    { id: 'sent', ...owner, business_name: 'Sent Co', domain: 'sent.example', email: 'a@sent.example', inbox_type: 'personal', verification: 'ok', smartlead_loaded_at: '2026-12-01T00:00:00Z', smartlead_status: 'loaded' },
    { id: 'same-domain', ...owner, business_name: 'Sent Sibling', domain: 'sent.example', email: 'b@sent.example', inbox_type: 'personal', verification: 'ok' },
    { id: 'freemail', ...owner, business_name: 'Free Co', domain: 'free.example', email: 'jamie@gmail.com', inbox_type: 'freemail', verification: 'ok' },
  ];
  const plan = planSmartleadBatch({
    leads,
    prospects: [{ id: 'p1', domain: 'prospect.example', email: 'jamie@prospect.example', loaded: true }],
    franchises: [{ id: 'brand-1', domain: 'catalog.example', brand_key: 'catalog' }],
    campaign,
    live: false,
  });
  const byId = Object.fromEntries(plan.results.map(item => [item.id, item]));
  assert.equal(byId.work.action, 'would_push');
  assert.equal(byId.work.smartlead.custom_fields.city, 'Austin');
  assert.equal(byId.work.smartlead.first_name, 'Jamie');
  assert.equal(byId.role.reason, 'role_inbox');
  assert.equal(byId.franchise.reason, 'franchise');
  assert.equal(byId.sent.reason, 'already_loaded');
  assert.equal(byId['same-domain'].reason, 'already_sent');
  assert.equal(byId.freemail.action, 'would_push');
  assert.equal(plan.dry_run, true);
  assert.equal(plan.sent, false);
  const extra = { id: 'catalog-hit', ...owner, business_name: 'Catalog', domain: 'catalog.example', brand_key: 'catalog', email: 'jamie@catalog.example', inbox_type: 'personal', verification: 'ok' };
  const blocked = planSmartleadBatch({ leads: [extra], franchises: [{ id: 'brand-1', domain: 'catalog.example', brand_key: 'catalog' }], campaign, live: true });
  assert.equal(blocked.results[0].reason, 'franchise');
});

test('the Smartlead payload keeps name, company, city, and state and adds the opener line', () => {
  const quote = 'Best coffee in Austin, please never change a thing';
  const lead = {
    id: 'work',
    ...owner,
    business_name: 'Example Coffee',
    domain: 'cafe.example',
    email: 'jamie@cafe.example',
    inbox_type: 'personal',
    verification: 'ok',
    city: 'Austin',
    state: 'TX',
    opener_type: 'b',
    opener_quote: quote,
    opener_url: 'https://maps.example/cafe',
    opener_platform: 'Google',
  };
  const plan = planSmartleadBatch({
    leads: [lead],
    campaign: resolveGenesisCampaignId({ GENESIS_SMARTLEAD_CAMPAIGN_ID: '2811' }),
    live: false,
  });
  const payload = plan.results[0].smartlead;
  assert.equal(payload.first_name, 'Jamie');
  assert.equal(payload.last_name, 'Morgan');
  assert.equal(payload.company_name, 'Example Coffee');
  assert.equal(payload.custom_fields.city, 'Austin');
  assert.equal(payload.custom_fields.state, 'TX');
  assert.equal(payload.custom_fields.opener_type, 'b');
  assert.equal(payload.custom_fields.opener_quote, quote);
  assert.equal(payload.custom_fields.opener_url, 'https://maps.example/cafe');
  assert.equal(payload.custom_fields.opener_line, `Saw a review on Google where a customer said "${quote}".`);
});

test('dry-run and unconfigured live mode make no Smartlead request', async () => {
  const lead = { id: 'work', ...owner, business_name: 'Example Coffee', domain: 'cafe.example', email: 'jamie@cafe.example', inbox_type: 'personal', verification: 'ok', city: 'Austin', state: 'TX' };
  const db = fakeDb({ genesis_leads: [lead], pipeline_prospects: [], franchise_brands: [] });
  let calls = 0;
  const dry = await pushGenesisToSmartlead(db, {
    dryRun: true,
    env: { GENESIS_SMARTLEAD_LIVE: 'true', GENESIS_SMARTLEAD_CAMPAIGN_ID: '2811', SMARTLEAD_API_KEY: 'test-key', SMARTLEAD_CAMPAIGN_ID: 'old-campaign' },
    fetchImpl: async () => { calls += 1; return { ok: true }; },
  });
  assert.equal(calls, 0);
  assert.equal(dry.sent, false);
  assert.equal(dry.results.find(item => item.id === 'work').action, 'would_push');
  const blocked = await pushGenesisToSmartlead(db, {
    dryRun: false,
    env: { GENESIS_SMARTLEAD_LIVE: 'true', SMARTLEAD_API_KEY: 'test-key', SMARTLEAD_CAMPAIGN_ID: 'old-campaign' },
    fetchImpl: async () => { calls += 1; return { ok: true }; },
  });
  assert.equal(calls, 0);
  assert.match(blocked.reason, /GENESIS_SMARTLEAD_CAMPAIGN_ID/);
  assert.equal(lead.smartlead_loaded_at, undefined);
});

test('a configured live push loads once and records the campaign without retrying a failure', async () => {
  const good = { id: 'good', ...owner, business_name: 'Example Coffee', domain: 'cafe.example', email: 'jamie@cafe.example', inbox_type: 'personal', verification: 'ok', city: 'Austin' };
  const bad = { id: 'bad', ...owner, business_name: 'Other Shop', domain: 'other.example', email: 'jamie@other.example', inbox_type: 'personal', verification: 'ok' };
  const prospect = { id: 'prospect', domain: 'cafe.example', email: 'jamie@cafe.example', loaded: false, smartlead_status: 'draft_only' };
  const db = fakeDb({ genesis_leads: [good, bad], pipeline_prospects: [prospect], franchise_brands: [] });
  const urls = [];
  const result = await pushGenesisToSmartlead(db, {
    dryRun: false,
    limit: 10,
    env: { GENESIS_SMARTLEAD_LIVE: 'true', GENESIS_SMARTLEAD_CAMPAIGN_ID: '2811', SMARTLEAD_API_KEY: 'test-key' },
    fetchImpl: async url => {
      urls.push(url);
      return { ok: !String(url).includes('leads') || urls.filter(item => String(item).includes('/leads')).length === 1 };
    },
  });
  assert.equal(result.sent, true);
  assert.equal(result.campaign_id, '2811');
  assert.equal(result.counts.loaded, 1);
  assert.equal(result.counts.held, 1);
  assert.ok(urls.every(url => url.includes('/campaigns/2811/')));
  assert.ok(urls.every(url => !url.includes('old-campaign')));
  assert.equal(good.smartlead_status, 'loaded');
  assert.equal(good.smartlead_campaign_id, '2811');
  assert.ok(good.smartlead_loaded_at);
  assert.equal(bad.smartlead_status, 'outreach_needs_review');
  assert.equal(bad.smartlead_loaded_at, undefined);
  assert.equal(prospect.loaded, true);
  assert.equal(prospect.smartlead_status, 'loaded');
  urls.length = 0;
  const again = await pushGenesisToSmartlead(db, {
    dryRun: false,
    env: { GENESIS_SMARTLEAD_LIVE: 'true', GENESIS_SMARTLEAD_CAMPAIGN_ID: '2811', SMARTLEAD_API_KEY: 'test-key' },
    fetchImpl: async url => { urls.push(url); return { ok: true }; },
  });
  assert.equal(urls.length, 0);
  assert.equal(again.counts.loaded, 0);
  assert.ok(again.results.every(item => item.action === 'skip'));
});
