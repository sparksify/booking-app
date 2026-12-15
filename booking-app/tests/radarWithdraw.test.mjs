import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { enrichLead } from '../lib/pipeline/genesisEnrich.mjs';
import {
  creditsAlreadySpent,
  formatChicagoStamp,
  holdStateFromRows,
  withdrawHttpStatus,
  withdrawRadarLead,
} from '../lib/pipeline/radarWithdraw.mjs';
import { createRadarWithdrawDb, createSmartleadHoldClient, leadIdFromLookup } from '../lib/pipeline/radarWithdrawStore.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = file => readFileSync(path.join(root, file), 'utf8');
const NOW = new Date('2026-12-15T10:00:00.000Z');

class FakeDB {
  constructor() {
    this.registry = new Map();
    this.intake = new Map();
    this.pipelineProspects = new Map();
    this.outreachLog = [];
    this.idempotencyKeys = new Map();
  }

  getRegistry(id) { return this.registry.get(id) || null; }

  getRegistryBySubmissionId(submissionId) {
    for (const row of this.registry.values()) if (row.submission_id === submissionId) return row;
    return null;
  }

  getIntake(submissionId) { return this.intake.get(submissionId) || null; }

  getIntakeByIdempotencyKey(registryId) {
    const submissionId = this.idempotencyKeys.get(`radar-${registryId}`);
    return submissionId ? this.intake.get(submissionId) || null : null;
  }

  getPipelineProspects(registryId) { return this.pipelineProspects.get(registryId) || null; }

  updateRegistryStatus(registryId, status, notesAppend) {
    const row = this.registry.get(registryId);
    if (!row) return;
    row.status = status;
    row.notes = `${row.notes || ''}${notesAppend}`;
  }

  updateIntakeStatus(submissionId, status, lastError) {
    const row = this.intake.get(submissionId);
    if (!row) return;
    row.status = status;
    row.last_error = lastError;
  }

  setIntakeWithdrawnFlag(submissionId, withdrawn) {
    const row = this.intake.get(submissionId);
    if (row) row.withdrawn_flag = withdrawn;
  }

  updateSmartleadStatus(registryId, status) {
    const row = this.pipelineProspects.get(registryId);
    if (row) row.smartlead_status = status;
  }

  insertOutreachLog(entry) { this.outreachLog.push(entry); }

  checkCreditsAlreadySpent(submissionId) {
    return this.intake.get(submissionId)?.enrich_stage_passed === true;
  }
}

class FakeSmartlead {
  constructor(fail = false) {
    this.fail = fail;
    this.removed = [];
  }

  removeLeadFromCampaign(leadId) {
    if (this.fail) throw new Error('Smartlead unreachable');
    this.removed.push(leadId);
    return true;
  }
}

function row(id, fields = {}) {
  return {
    id,
    status: 'claimed',
    owner_agent: 'agent1',
    submission_id: 'sub1',
    notes: '',
    lock_key_1: null,
    lock_key_2: null,
    lock_key_3: null,
    ...fields,
  };
}

function base(extra = {}) {
  return {
    reason: 'Priority C after re-score; watch only',
    reason_code: 'rescored_low_priority',
    withdrawn_by: 'agent1',
    to_watch: true,
    ...extra,
  };
}

function setup() {
  return { db: new FakeDB(), smartlead: new FakeSmartlead(), now: NOW };
}

async function withdraw(db, smartlead, input) {
  return withdrawRadarLead(input, db, smartlead, NOW);
}

test('validation rejects a missing id, a short reason, and a mixed-case actor', async () => {
  const { db, smartlead } = setup();
  const missing = await withdraw(db, smartlead, base());
  assert.equal(missing.ok, false);
  assert.equal(missing.result, 'blocked_needs_steve');
  assert.match(missing.notes, /Either registry_id or submission_id/);
  assert.equal(withdrawHttpStatus(missing), 400);

  db.registry.set('reg1', row('reg1'));
  const short = await withdraw(db, smartlead, base({ registry_id: 'reg1', reason: 'short' }));
  assert.equal(short.ok, false);
  assert.match(short.notes, /10-500 characters/);

  const upper = await withdraw(db, smartlead, base({ registry_id: 'reg1', withdrawn_by: 'Agent1' }));
  assert.equal(upper.ok, false);
  assert.match(upper.notes, /lowercase/);
  assert.equal(db.registry.get('reg1').status, 'claimed');
});

test('a queued lead is failed, watched, and logged without spending or sending', async () => {
  const { db, smartlead } = setup();
  db.registry.set('reg1', row('reg1', { notes: 'Created', owner_agent: 'agent1', submission_id: 'sub1' }));
  db.intake.set('sub1', { id: 'job1', submission_id: 'sub1', status: 'queued', last_error: null, withdrawn_flag: false });
  db.idempotencyKeys.set('radar-reg1', 'sub1');

  const result = await withdraw(db, smartlead, base({ registry_id: 'reg1' }));
  assert.equal(result.ok, true);
  assert.equal(result.result, 'withdrawn');
  assert.equal(result.registry_id, 'reg1');
  assert.equal(result.submission_id, 'sub1');
  assert.equal(result.intake_status, 'failed');
  assert.equal(result.registry_status, 'withdrawn');
  assert.equal(result.smartlead, 'never_loaded');
  assert.equal(result.credits_already_spent, false);
  assert.equal(db.intake.get('sub1').status, 'failed');
  assert.equal(db.intake.get('sub1').last_error, 'withdrawn: rescored_low_priority');
  assert.equal(db.intake.get('sub1').withdrawn_flag, true);
  assert.equal(db.registry.get('reg1').status, 'withdrawn');
  assert.match(db.registry.get('reg1').notes, /Created/);
  assert.match(db.registry.get('reg1').notes, /rescored_low_priority/);
  assert.match(db.registry.get('reg1').notes, /2026-12-15 04:00:00 CT/);
  assert.equal(smartlead.removed.length, 0);
  assert.equal(db.outreachLog.length, 1);
  assert.equal(db.outreachLog[0].channel, 'note');
  assert.equal(db.outreachLog[0].action, 'disqualified');
  assert.equal(withdrawHttpStatus(result), 200);
});

test('a processing lead sets the flag the worker checks before the next paid call', async () => {
  const { db, smartlead } = setup();
  db.registry.set('reg2', row('reg2', { owner_agent: 'agent2', submission_id: 'sub2', notes: 'In progress' }));
  db.intake.set('sub2', { id: 'job2', submission_id: 'sub2', status: 'processing', withdrawn_flag: false });
  const result = await withdraw(db, smartlead, base({
    registry_id: 'reg2',
    reason: 'Bad data discovered during enrichment check',
    reason_code: 'bad_data',
    withdrawn_by: 'agent2',
  }));
  assert.equal(result.ok, true);
  assert.equal(result.result, 'withdrawn');
  assert.equal(db.intake.get('sub2').withdrawn_flag, true);
  assert.equal(db.intake.get('sub2').status, 'failed');
});

test('a loaded Smartlead lead is removed and to_watch false disqualifies it', async () => {
  const { db, smartlead } = setup();
  db.registry.set('reg3', row('reg3', { owner_agent: 'agent3', submission_id: 'sub3', notes: 'With Smartlead' }));
  db.intake.set('sub3', { id: 'job3', submission_id: 'sub3', status: 'complete' });
  db.pipelineProspects.set('reg3', { registry_id: 'reg3', smartlead_lead_id: 'lead123', smartlead_status: 'loaded' });
  const result = await withdraw(db, smartlead, base({
    registry_id: 'reg3',
    reason: 'Company does not match our target demographic',
    reason_code: 'not_a_fit',
    withdrawn_by: 'agent3',
    to_watch: false,
  }));
  assert.equal(result.ok, true);
  assert.equal(result.result, 'withdrawn');
  assert.equal(result.smartlead, 'removed');
  assert.deepEqual(smartlead.removed, ['lead123']);
  assert.equal(db.pipelineProspects.get('reg3').smartlead_status, 'withdrawn');
  assert.equal(db.registry.get('reg3').status, 'disqualified');
  const again = await withdraw(db, smartlead, base({
    registry_id: 'reg3',
    reason: 'Company does not match our target demographic',
    reason_code: 'not_a_fit',
    withdrawn_by: 'agent3',
    to_watch: false,
  }));
  assert.equal(again.result, 'already_withdrawn');
  assert.equal(again.registry_status, 'disqualified');
  assert.equal(smartlead.removed.length, 1);
});

test('Smartlead down returns partial and still marks the registry', async () => {
  const db = new FakeDB();
  const smartlead = new FakeSmartlead(true);
  db.registry.set('reg4', row('reg4', { owner_agent: 'agent4', submission_id: 'sub4', notes: 'With Smartlead but down' }));
  db.intake.set('sub4', { id: 'job4', submission_id: 'sub4', status: 'complete' });
  db.pipelineProspects.set('reg4', { registry_id: 'reg4', smartlead_lead_id: 'lead456', smartlead_status: 'ready_for_review' });
  const result = await withdraw(db, smartlead, base({
    registry_id: 'reg4',
    reason: 'Owner asked us not to make contact',
    reason_code: 'owner_asked_no_contact',
    withdrawn_by: 'agent4',
  }));
  assert.equal(result.ok, true);
  assert.equal(result.result, 'partial');
  assert.equal(result.smartlead, 'unconfirmed');
  assert.equal(db.registry.get('reg4').status, 'withdrawn');
  assert.equal(withdrawHttpStatus(result), 200);
});

test('a second call is already withdrawn and does not append another note', async () => {
  const { db, smartlead } = setup();
  db.registry.set('reg5', row('reg5', { owner_agent: 'agent5', submission_id: 'sub5' }));
  db.intake.set('sub5', { id: 'job5', submission_id: 'sub5', status: 'queued' });
  const input = base({
    registry_id: 'reg5',
    reason: 'Bad data discovered during enrichment check',
    reason_code: 'bad_data',
    withdrawn_by: 'agent5',
  });
  const first = await withdraw(db, smartlead, input);
  const notes = db.registry.get('reg5').notes;
  const second = await withdraw(db, smartlead, input);
  assert.equal(first.result, 'withdrawn');
  assert.equal(second.ok, true);
  assert.equal(second.result, 'already_withdrawn');
  assert.equal(second.registry_status, 'withdrawn');
  assert.equal(db.registry.get('reg5').notes, notes);
  assert.equal(db.outreachLog.length, 1);
});

test('contacted and approved leads are blocked and nothing changes', async () => {
  const { db, smartlead } = setup();
  db.registry.set('reg6', row('reg6', { status: 'contacted', owner_agent: 'agent6', submission_id: 'sub6', notes: 'Already contacted customer' }));
  const contacted = await withdraw(db, smartlead, base({
    registry_id: 'reg6',
    reason: 'Change of mind after contact',
    reason_code: 'steve_request',
    withdrawn_by: 'agent6',
  }));
  assert.equal(contacted.ok, false);
  assert.equal(contacted.result, 'blocked_needs_steve');
  assert.match(contacted.notes, /contacted/i);
  assert.equal(db.registry.get('reg6').status, 'contacted');
  assert.equal(db.registry.get('reg6').notes.includes('withdrawn'), false);
  assert.equal(db.outreachLog.length, 0);
  assert.equal(withdrawHttpStatus(contacted), 409);

  db.registry.set('reg6b', row('reg6b', { status: 'approved', owner_agent: 'agent6', submission_id: 'sub6b', notes: 'Approved' }));
  const approved = await withdraw(db, smartlead, base({
    registry_id: 'reg6b',
    reason: 'Change of mind after approval',
    reason_code: 'steve_request',
    withdrawn_by: 'agent6',
  }));
  assert.equal(approved.result, 'blocked_needs_steve');
  assert.equal(db.registry.get('reg6b').status, 'approved');
  assert.equal(db.registry.get('reg6b').notes, 'Approved');
});

test('dedupe lock keys and owner fields stay after withdrawal', async () => {
  const { db, smartlead } = setup();
  db.registry.set('reg7', row('reg7', {
    owner_agent: 'agent7',
    submission_id: 'sub7',
    lock_key_1: 'email:test@example.com',
    lock_key_2: 'phone:555-0100',
    lock_key_3: null,
    owner_full_name: 'Jamie Morgan',
  }));
  db.intake.set('sub7', { id: 'job7', submission_id: 'sub7', status: 'queued' });
  const result = await withdraw(db, smartlead, base({
    registry_id: 'reg7',
    reason: 'Duplicate lead already in progress',
    reason_code: 'duplicate',
    withdrawn_by: 'agent7',
  }));
  assert.equal(result.result, 'withdrawn');
  const registry = db.registry.get('reg7');
  assert.equal(registry.status, 'withdrawn');
  assert.equal(registry.lock_key_1, 'email:test@example.com');
  assert.equal(registry.lock_key_2, 'phone:555-0100');
  assert.equal(registry.owner_full_name, 'Jamie Morgan');
  const stillLocked = [...db.registry.values()].find(item => item.lock_key_1 === 'email:test@example.com');
  assert.equal(stillLocked.status, 'withdrawn');
});

test('Smartlead loading returns retry_later and does not mark the registry', async () => {
  const { db, smartlead } = setup();
  db.registry.set('reg_loading', row('reg_loading', { owner_agent: 'agent_x', submission_id: 'sub_loading' }));
  db.intake.set('sub_loading', { id: 'job_loading', submission_id: 'sub_loading', status: 'processing', withdrawn_flag: false });
  db.pipelineProspects.set('reg_loading', { registry_id: 'reg_loading', smartlead_lead_id: 'lead_x', smartlead_status: 'loading' });
  const result = await withdraw(db, smartlead, base({
    registry_id: 'reg_loading',
    reason: 'Waiting for the hold campaign load to finish',
    reason_code: 'other',
    withdrawn_by: 'agent_x',
  }));
  assert.equal(result.ok, false);
  assert.equal(result.result, 'retry_later');
  assert.equal(withdrawHttpStatus(result), 409);
  assert.equal(db.registry.get('reg_loading').status, 'claimed');
  assert.equal(db.intake.get('sub_loading').status, 'failed');
  assert.equal(db.intake.get('sub_loading').withdrawn_flag, true);
  assert.equal(smartlead.removed.length, 0);
  assert.equal(db.outreachLog.length, 0);
});

test('credits already spent are reported from the enrich stage', async () => {
  const { db, smartlead } = setup();
  db.registry.set('reg_credits', row('reg_credits', { owner_agent: 'agent_c', submission_id: 'sub_credits' }));
  db.intake.set('sub_credits', { id: 'job_credits', submission_id: 'sub_credits', status: 'complete', enrich_stage_passed: true });
  const result = await withdraw(db, smartlead, base({
    registry_id: 'reg_credits',
    reason: 'Credits already spent on enrichment stage',
    reason_code: 'other',
    withdrawn_by: 'agent_c',
  }));
  assert.equal(result.ok, true);
  assert.equal(result.credits_already_spent, true);
  assert.equal(creditsAlreadySpent({ stage: 'save', result: null }), true);
  assert.equal(creditsAlreadySpent({ stage: 'discover', result: { verification: 'ok' } }), true);
  assert.equal(creditsAlreadySpent({ stage: 'discover', result: {} }), false);
});

test('another agent is blocked and Donna can withdraw any lead', async () => {
  const { db, smartlead } = setup();
  db.registry.set('reg_mismatch', row('reg_mismatch', { owner_agent: 'alice', submission_id: 'sub_mismatch' }));
  const blocked = await withdraw(db, smartlead, base({
    registry_id: 'reg_mismatch',
    reason: 'Attempting unauthorized withdrawal of this lead',
    reason_code: 'other',
    withdrawn_by: 'bob',
  }));
  assert.equal(blocked.ok, false);
  assert.equal(blocked.result, 'blocked_needs_steve');
  assert.match(blocked.notes, /owner agent/i);
  assert.equal(db.registry.get('reg_mismatch').status, 'claimed');

  db.registry.set('reg_donna', row('reg_donna', { owner_agent: 'alice', submission_id: 'sub_donna' }));
  db.intake.set('sub_donna', { id: 'job_donna', submission_id: 'sub_donna', status: 'queued' });
  const allowed = await withdraw(db, smartlead, base({
    registry_id: 'reg_donna',
    reason: 'Donna is overriding this withdrawal for the owner',
    reason_code: 'other',
    withdrawn_by: 'donna',
  }));
  assert.equal(allowed.ok, true);
  assert.equal(allowed.result, 'withdrawn');
  assert.equal(db.registry.get('reg_donna').status, 'withdrawn');
});

test('already franchising tells the caller to capture the portfolio', async () => {
  const { db, smartlead } = setup();
  db.registry.set('reg_franchising', row('reg_franchising', { owner_agent: 'agent_f', submission_id: 'sub_franchising' }));
  db.intake.set('sub_franchising', { id: 'job_franchising', submission_id: 'sub_franchising', status: 'queued' });
  const result = await withdraw(db, smartlead, base({
    registry_id: 'reg_franchising',
    reason: 'Company already enrolled in a franchising program',
    reason_code: 'already_franchising',
    withdrawn_by: 'agent_f',
  }));
  assert.equal(result.result, 'withdrawn');
  assert.match(result.notes, /capture_radar_portfolio/);
});

test('lookup by submission id finds the registry row', async () => {
  const { db, smartlead } = setup();
  db.registry.set('reg_lookup', row('reg_lookup', { owner_agent: 'agent_lookup', submission_id: 'sub_lookup' }));
  db.intake.set('sub_lookup', { id: 'job_lookup', submission_id: 'sub_lookup', status: 'queued' });
  const result = await withdraw(db, smartlead, base({
    submission_id: 'sub_lookup',
    reason: 'Withdrawal by submission ID lookup',
    reason_code: 'not_a_fit',
    withdrawn_by: 'agent_lookup',
  }));
  assert.equal(result.ok, true);
  assert.equal(result.result, 'withdrawn');
  assert.equal(result.registry_id, 'reg_lookup');
  assert.equal(result.submission_id, 'sub_lookup');
  const missing = await withdraw(db, smartlead, base({ submission_id: 'missing-submission' }));
  assert.equal(missing.notes, 'Submission not found in registry');
  assert.equal(withdrawHttpStatus(missing), 404);
});

test('the worker stops before Enrow and before MillionVerifier once the flag trips', async () => {
  const stopped = [];
  await assert.rejects(() => enrichLead({
    owner_name: 'Jamie Morgan',
    owner_confidence: 'high',
    domain: 'example.com',
    finder_override: true,
  }, {
    beforePaidCall(service) {
      stopped.push(service);
      if (service === 'enrow') {
        const error = new Error('Lead withdrawn; stopping paid calls');
        error.code = 'WITHDRAWN';
        throw error;
      }
    },
    anymailPerson: async () => { stopped.push('anymail-vendor'); return null; },
    enrow: async () => { stopped.push('enrow-vendor'); return null; },
    fullEnrich: async () => { stopped.push('fullenrich-vendor'); return {}; },
    prospeo: async () => { stopped.push('prospeo-vendor'); return null; },
    verifyEmail: async () => { stopped.push('verify-vendor'); return { result: 'ok' }; },
  }), error => error.code === 'WITHDRAWN');
  assert.deepEqual(stopped, ['anymail', 'anymail-vendor', 'enrow']);

  const verified = [];
  await assert.rejects(() => enrichLead({
    owner_name: 'Jamie Morgan',
    owner_confidence: 'high',
    domain: 'example.com',
    finder_override: true,
  }, {
    beforePaidCall(service) {
      verified.push(service);
      if (service === 'millionverifier') {
        const error = new Error('Lead withdrawn; stopping paid calls');
        error.code = 'WITHDRAWN';
        throw error;
      }
    },
    anymailPerson: async () => ({ email: 'jamie@example.com' }),
    verifyEmail: async () => { verified.push('verify-vendor'); return { result: 'ok' }; },
  }), error => error.code === 'WITHDRAWN');
  assert.equal(verified.includes('millionverifier'), true);
  assert.equal(verified.includes('verify-vendor'), false);
});

test('hold-campaign state treats loading as a race and loaded as pausable', () => {
  assert.equal(holdStateFromRows({ prospect: { smartlead_status: 'ready_for_review' } }), null);
  assert.equal(holdStateFromRows({
    prospect: { id: 'p1', smartlead_status: 'loading' },
    lead: { id: 'g1', smartlead_status: 'queued_for_smartlead' },
    email: 'owner@example.com',
  }).smartlead_status, 'loading');
  const loaded = holdStateFromRows({
    lead: { id: 'g1', smartlead_status: 'loaded', smartlead_loaded_at: '2026-12-15T00:00:00Z' },
    email: 'Owner@example.com',
  });
  assert.equal(loaded.smartlead_status, 'loaded');
  assert.equal(loaded.smartlead_lead_id, 'email:Owner@example.com');
  assert.equal(formatChicagoStamp(NOW), '2026-12-15 04:00:00');
});

function memoryTables(seed) {
  const tables = {
    radar_registry: [],
    genesis_intake: [],
    pipeline_prospects: [],
    genesis_leads: [],
    radar_outreach_log: [],
    ...seed,
  };
  return {
    tables,
    from(table) {
      let action = 'select';
      let payload = null;
      const filters = [];
      const api = {
        select() { return api; },
        insert(values) { action = 'insert'; payload = values; return api; },
        update(values) { action = 'update'; payload = values; return api; },
        eq(column, value) { filters.push(row => row[column] === value); return api; },
        ilike(column, value) { filters.push(row => String(row[column] || '').toLowerCase() === String(value).toLowerCase()); return api; },
        limit() { return api; },
        maybeSingle() { return finish(true); },
        then(resolve, reject) { return Promise.resolve(finish(false)).then(resolve, reject); },
      };
      function finish(single) {
        const bucket = tables[table] || [];
        if (action === 'insert') {
          bucket.push({ ...payload });
          return { data: payload, error: null };
        }
        const rows = bucket.filter(row => filters.every(match => match(row)));
        if (action === 'update') rows.forEach(row => Object.assign(row, payload));
        return { data: single ? rows[0] || null : rows, error: null };
      }
      return api;
    },
  };
}

test('the store pauses the hold campaign on fake rows and keeps lock columns', async () => {
  const db = memoryTables({
    radar_registry: [{
      id: 'reg-1',
      status: 'claimed',
      owner_agent: 'trace',
      notes: 'Opener kept',
      source_table: 'genesis_intake',
      source_record_id: 'sub-1',
      normalized_email: 'owner@example.com',
      normalized_domain: 'example.com',
      normalized_linkedin: 'https://www.linkedin.com/in/example',
      normalized_brand_owner: 'example|jamie',
      owner_full_name: 'Jamie Morgan',
      owner_first_name: 'Jamie',
      owner_last_name: 'Morgan',
      owner_email: 'owner@example.com',
    }],
    genesis_intake: [{
      id: 'sub-1',
      request_key: 'radar-reg-1',
      status: 'processing',
      stage: 'discover',
      last_error: null,
      withdrawn: false,
      result: { email: 'owner@example.com', verification: 'ok', genesis_lead_id: 'lead-1' },
    }],
    genesis_leads: [{
      id: 'lead-1',
      email: 'owner@example.com',
      smartlead_status: 'loaded',
      smartlead_loaded_at: '2026-12-15T00:00:00.000Z',
      smartlead_campaign_id: '2811',
    }],
    pipeline_prospects: [],
    radar_outreach_log: [],
  });
  const removed = [];
  const smartlead = { removeLeadFromCampaign(leadId) { removed.push(leadId); return true; } };
  const result = await withdrawRadarLead({
    registry_id: 'reg-1',
    reason: 'Priority C after re-score; watch only',
    reason_code: 'rescored_low_priority',
    withdrawn_by: 'trace',
  }, createRadarWithdrawDb(db), smartlead, NOW);

  assert.equal(result.result, 'withdrawn');
  assert.equal(result.credits_already_spent, true);
  assert.equal(result.smartlead, 'removed');
  assert.deepEqual(removed, ['email:owner@example.com']);
  const registry = db.tables.radar_registry[0];
  assert.equal(registry.status, 'withdrawn');
  assert.match(registry.notes, /Opener kept/);
  assert.equal(registry.normalized_email, 'owner@example.com');
  assert.equal(registry.normalized_domain, 'example.com');
  assert.equal(registry.normalized_linkedin, 'https://www.linkedin.com/in/example');
  assert.equal(registry.normalized_brand_owner, 'example|jamie');
  assert.equal(registry.owner_full_name, 'Jamie Morgan');
  assert.equal(db.tables.genesis_intake[0].status, 'failed');
  assert.equal(db.tables.genesis_intake[0].last_error, 'withdrawn: rescored_low_priority');
  assert.equal(db.tables.genesis_intake[0].withdrawn, true);
  assert.equal(db.tables.genesis_leads[0].smartlead_status, 'withdrawn');
  assert.equal(db.tables.radar_outreach_log[0].action, 'disqualified');
  assert.equal(db.tables.radar_outreach_log[0].channel, 'note');
  assert.equal(db.tables.radar_outreach_log[0].metadata.withdrawn, true);
});

test('the Smartlead client pauses the Genesis hold campaign and fails closed', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url).replace(/api_key=[^&]+/, 'api_key=redacted'), method: options.method });
    if (options.method === 'GET') {
      return { ok: true, json: async () => [{ id: 789, campaigns: [{ campaign_id: 2811 }] }] };
    }
    if (String(url).includes('/pause')) return { ok: true, json: async () => ({ ok: true }) };
    return { ok: false, status: 500, json: async () => ({}) };
  };
  const client = createSmartleadHoldClient({
    fetchImpl,
    env: { SMARTLEAD_API_KEY: 'test-key', GENESIS_SMARTLEAD_CAMPAIGN_ID: '2811', SMARTLEAD_CAMPAIGN_ID: '9999' },
  });
  assert.equal(await client.removeLeadFromCampaign('email:owner@example.com'), true);
  assert.match(calls[1].url, /\/campaigns\/2811\/leads\/789\/pause/);
  assert.equal(calls[1].method, 'POST');
  assert.equal(calls.some(call => call.url.includes('9999')), false);
  assert.equal(calls.some(call => /\/campaigns\/2811\/leads\?/.test(call.url)), false);
  assert.equal(leadIdFromLookup([{ id: 4, campaign_id: 50 }], '2811'), '');
  assert.equal(leadIdFromLookup([{ id: 4, campaigns: [{ campaign_id: '2811' }] }], '2811'), '4');

  const down = createSmartleadHoldClient({
    fetchImpl: async () => { throw new Error('socket hangup with test-key'); },
    env: { SMARTLEAD_API_KEY: 'test-key', GENESIS_SMARTLEAD_CAMPAIGN_ID: '2811' },
  });
  await assert.rejects(() => down.removeLeadFromCampaign('email:owner@example.com'), error => {
    assert.equal(error.message, 'Smartlead unreachable');
    assert.equal(error.message.includes('test-key'), false);
    return true;
  });
});

test('withdraw code never sends mail or starts enrichment, and the migration adds only the flag', () => {
  const logic = source('lib/pipeline/radarWithdraw.mjs');
  const store = source('lib/pipeline/radarWithdrawStore.mjs');
  const route = source('pages/api/genesis/intake.js');
  const worker = source('lib/genesisIntakeServer.js');
  const sql = source('supabase/migrations/20261215140000_genesis_intake_withdrawn.sql');
  assert.doesNotMatch(logic, /fetch\(|server\.smartlead\.ai|lead_list|ANYMAIL|FULLENRICH|ENROW_API|PROSPEO|MILLIONVERIFIER/);
  assert.doesNotMatch(store, /lead_list|env\.SMARTLEAD_CAMPAIGN_ID/);
  assert.match(store, /\/pause/);
  assert.match(route, /hasBearer/);
  assert.match(route, /action === 'withdraw'/);
  assert.match(worker, /beforePaidCall/);
  assert.match(worker, /WITHDRAWN/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS withdrawn boolean NOT NULL DEFAULT false/);
  assert.doesNotMatch(sql, /GRANT[\s\S]*anon/i);
  assert.doesNotMatch(sql, /INSERT INTO|password|api_key|service_role/i);
});
