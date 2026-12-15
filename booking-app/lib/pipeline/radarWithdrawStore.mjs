/**
 * Supabase and Smartlead adapters for withdrawRadarLead.
 * The Smartlead client only looks up a lead and pauses or deletes it in the
 * Genesis hold campaign. It never adds a lead and never sends mail.
 */

import { creditsAlreadySpent, holdStateFromRows } from './radarWithdraw.mjs';

const BASE = 'https://server.smartlead.ai/api/v1';

const REGISTRY_COLUMNS = [
  'id', 'status', 'owner_agent', 'notes', 'source_table', 'source_record_id',
  'normalized_domain', 'normalized_email', 'normalized_linkedin', 'normalized_brand_owner',
  'owner_full_name', 'owner_first_name', 'owner_last_name', 'owner_email',
].join(',');

function unavailable(label, error) {
  console.error('radar withdraw', label, error?.code || error?.message || 'failed');
  const wrapped = new Error('Genesis could not save or read this submission. Please retry.');
  wrapped.status = 503;
  return wrapped;
}

function read(result, label) {
  if (result?.error) throw unavailable(label, result.error);
  return result?.data ?? null;
}

function mapRegistry(row, submissionId = null) {
  if (!row) return null;
  return {
    id: row.id,
    status: row.status,
    owner_agent: row.owner_agent || '',
    submission_id: submissionId || row.source_record_id || null,
    notes: row.notes || '',
    lock_key_1: row.normalized_email || null,
    lock_key_2: row.normalized_domain || null,
    lock_key_3: row.normalized_linkedin || null,
    normalized_brand_owner: row.normalized_brand_owner || null,
    owner_full_name: row.owner_full_name || null,
    owner_email: row.owner_email || null,
  };
}

function mapIntake(row) {
  if (!row) return null;
  return {
    id: row.id,
    submission_id: row.id,
    request_key: row.request_key || null,
    status: row.status,
    stage: row.stage || null,
    last_error: row.last_error || null,
    withdrawn_flag: row.withdrawn === true,
    result: row.result || null,
    enrich_stage_passed: creditsAlreadySpent(row),
  };
}

function unreachable() {
  const error = new Error('Smartlead unreachable');
  error.code = 'SMARTLEAD_UNREACHABLE';
  return error;
}

async function smartleadFetch(fetchImpl, url, method) {
  let response;
  try {
    response = await fetchImpl(url, { method, signal: AbortSignal.timeout(15000) });
  } catch {
    throw unreachable();
  }
  return response;
}

function campaignIds(row) {
  const nested = []
    .concat(Array.isArray(row?.campaigns) ? row.campaigns : [])
    .concat(Array.isArray(row?.lead_campaign_data) ? row.lead_campaign_data : []);
  const ids = nested.map(item => item?.campaign_id || item?.id).filter(value => value != null);
  if (row?.campaign_id != null) ids.push(row.campaign_id);
  return ids.map(value => String(value));
}

export function leadIdFromLookup(payload, campaignId) {
  const rows = Array.isArray(payload)
    ? payload
    : (Array.isArray(payload?.data) ? payload.data : (payload?.id || payload?.lead_id ? [payload] : []));
  const wanted = String(campaignId);
  for (const row of rows) {
    const id = row?.id || row?.lead_id;
    if (!id) continue;
    const known = campaignIds(row);
    if (!known.length || known.includes(wanted)) return String(id);
  }
  return '';
}

export function createSmartleadHoldClient({ fetchImpl = fetch, env = process.env } = {}) {
  return {
    async removeLeadFromCampaign(leadId) {
      const apiKey = env.SMARTLEAD_API_KEY;
      const campaignId = String(env.GENESIS_SMARTLEAD_CAMPAIGN_ID || '').trim();
      if (!apiKey || !campaignId) throw unreachable();
      const raw = String(leadId || '').trim();
      if (!raw) throw unreachable();

      let id = raw;
      if (raw.startsWith('email:')) {
        const email = raw.slice('email:'.length);
        const lookup = `${BASE}/leads?${new URLSearchParams({ api_key: apiKey, email })}`;
        const response = await smartleadFetch(fetchImpl, lookup, 'GET');
        if (!response.ok) throw unreachable();
        let payload;
        try { payload = await response.json(); } catch { throw unreachable(); }
        id = leadIdFromLookup(payload, campaignId);
        if (!id) return false;
      }

      const query = new URLSearchParams({ api_key: apiKey });
      const pauseUrl = `${BASE}/campaigns/${encodeURIComponent(campaignId)}/leads/${encodeURIComponent(id)}/pause?${query}`;
      const pause = await smartleadFetch(fetchImpl, pauseUrl, 'POST');
      if (pause.ok) return true;
      const deleteUrl = `${BASE}/campaigns/${encodeURIComponent(campaignId)}/leads/${encodeURIComponent(id)}?${query}`;
      const removed = await smartleadFetch(fetchImpl, deleteUrl, 'DELETE');
      if (!removed.ok) throw unreachable();
      return true;
    },
  };
}

export function createRadarWithdrawDb(db) {
  async function intakeById(id) {
    if (!id) return null;
    return mapIntake(read(await db.from('genesis_intake').select('*').eq('id', id).maybeSingle(), 'genesis_intake'));
  }

  async function intakeByKey(requestKey) {
    if (!requestKey) return null;
    return mapIntake(read(await db.from('genesis_intake').select('*').eq('request_key', requestKey).maybeSingle(), 'genesis_intake'));
  }

  async function registryById(id) {
    if (!id) return null;
    const row = read(await db.from('radar_registry').select(REGISTRY_COLUMNS).eq('id', id).maybeSingle(), 'radar_registry');
    return mapRegistry(row);
  }

  async function loadIntakeForRegistry(registry) {
    if (!registry) return null;
    return await intakeById(registry.submission_id) || await intakeByKey(`radar-${registry.id}`);
  }

  async function locateHold(registryId) {
    const registry = await registryById(registryId);
    const intake = await loadIntakeForRegistry(registry);
    const email = String(intake?.result?.email || registry?.owner_email || '').trim().toLowerCase();
    let prospect = null;
    let lead = null;
    if (intake?.id) {
      prospect = read(await db.from('pipeline_prospects').select('id,email,smartlead_status,loaded').eq('id', intake.id).maybeSingle(), 'pipeline_prospects');
    }
    const genesisId = intake?.result?.genesis_lead_id || null;
    if (genesisId) {
      lead = read(await db.from('genesis_leads').select('id,email,smartlead_status,smartlead_loaded_at,smartlead_campaign_id').eq('id', genesisId).maybeSingle(), 'genesis_leads');
    }
    if (!prospect && email) {
      const rows = read(await db.from('pipeline_prospects').select('id,email,smartlead_status,loaded').ilike('email', email).limit(5), 'pipeline_prospects') || [];
      prospect = rows[0] || null;
    }
    if (!lead && email) {
      const rows = read(await db.from('genesis_leads').select('id,email,smartlead_status,smartlead_loaded_at,smartlead_campaign_id').ilike('email', email).limit(5), 'genesis_leads') || [];
      lead = rows[0] || null;
    }
    return { registry, intake, email, prospect, lead };
  }

  return {
    async getRegistry(registryId) {
      return registryById(registryId);
    },

    async getRegistryBySubmissionId(submissionId) {
      const rows = read(await db.from('radar_registry').select(REGISTRY_COLUMNS).eq('source_record_id', submissionId).limit(1), 'radar_registry') || [];
      if (rows[0]) return mapRegistry(rows[0], submissionId);
      const intake = await intakeById(submissionId);
      const key = String(intake?.request_key || '');
      const match = key.match(/^radar-(.+)$/);
      if (!match) return null;
      const registry = await registryById(match[1]);
      if (!registry) return null;
      return { ...registry, submission_id: submissionId };
    },

    async getIntake(submissionId) {
      return await intakeById(submissionId) || await intakeByKey(submissionId);
    },

    async getIntakeByIdempotencyKey(registryId) {
      return intakeByKey(`radar-${registryId}`);
    },

    async getPipelineProspects(registryId) {
      const located = await locateHold(registryId);
      return holdStateFromRows({ prospect: located.prospect, lead: located.lead, email: located.email });
    },

    async updateRegistryStatus(registryId, status, notesAppend) {
      const current = await registryById(registryId);
      if (!current) return;
      const notes = `${current.notes || ''}${notesAppend}`;
      read(await db.from('radar_registry').update({
        status,
        notes,
        updated_at: new Date().toISOString(),
      }).eq('id', registryId), 'radar_registry');
    },

    async updateIntakeStatus(submissionId, status, lastError) {
      read(await db.from('genesis_intake').update({
        status,
        last_error: lastError,
        withdrawn: true,
        updated_at: new Date().toISOString(),
      }).eq('id', submissionId), 'genesis_intake');
    },

    async setIntakeWithdrawnFlag(submissionId, withdrawn) {
      read(await db.from('genesis_intake').update({
        withdrawn: withdrawn === true,
        updated_at: new Date().toISOString(),
      }).eq('id', submissionId), 'genesis_intake');
    },

    async updateSmartleadStatus(registryId, status) {
      const located = await locateHold(registryId);
      if (located.prospect?.id) {
        read(await db.from('pipeline_prospects').update({ smartlead_status: status }).eq('id', located.prospect.id), 'pipeline_prospects');
      }
      if (located.lead?.id) {
        read(await db.from('genesis_leads').update({ smartlead_status: status }).eq('id', located.lead.id), 'genesis_leads');
      }
    },

    async insertOutreachLog({ registry_id, channel, action, agent_name, message_preview, metadata }) {
      read(await db.from('radar_outreach_log').insert({
        registry_id,
        channel,
        action,
        agent_name,
        message_preview: String(message_preview || '').slice(0, 500),
        metadata,
      }), 'radar_outreach_log');
    },

    async checkCreditsAlreadySpent(submissionId) {
      const intake = await intakeById(submissionId);
      return intake?.enrich_stage_passed === true;
    },
  };
}
