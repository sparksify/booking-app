import { domainsAlign, inboxKind, isConfirmedOwner, ownerPerson } from './ownerGate.mjs';
import { brandKey } from './ownerNames.mjs';
import { sameFranchise } from './franchiseGate.mjs';
import { sameLead } from './genesisRun.mjs';
import { approvedSequencePreview } from './franchiseSequence.mjs';
import { openerLine } from './opener.mjs';

const FRANCHISE_CHECKS = new Set(['keyword_match', 'sibling_page_match', 'claude_detected', 'franchise']);
const RETRYABLE_LEAD = new Set(['Error', 'Pending', 'Enriching']);
const HELD_PUSH = new Set(['loaded', 'loading', 'outreach_needs_review']);

export function resolveGenesisCampaignId(env = process.env) {
  const campaignId = String(env.GENESIS_SMARTLEAD_CAMPAIGN_ID || '').trim();
  if (campaignId) return { campaignId, configured: true, reason: null };
  return {
    campaignId: null,
    configured: false,
    reason: 'GENESIS_SMARTLEAD_CAMPAIGN_ID is not set. Refusing to use SMARTLEAD_CAMPAIGN_ID.',
  };
}

export function liveSmartleadEnabled(env = process.env) {
  return env.GENESIS_SMARTLEAD_LIVE === 'true';
}

function text(value) {
  const cleaned = String(value || '').toLowerCase().trim();
  return cleaned || null;
}

function activeFranchise(row) {
  return row && !row.overridden_at && !row.override_reason;
}

export function usableEmail(lead) {
  const email = text(lead?.email);
  if (!email || !email.includes('@')) return { ok: false, reason: 'no_email' };
  if (lead?.hold_reason === 'franchise' || FRANCHISE_CHECKS.has(lead?.franchise_check)) return { ok: false, reason: 'franchise' };
  if (lead?.inbox_type === 'role' || inboxKind(email) === 'role') return { ok: false, reason: 'role_inbox' };
  const confirmed = lead?.finder_override === true || isConfirmedOwner(lead);
  const person = ownerPerson(lead);
  if (!person?.first) return { ok: false, reason: 'missing_first_name' };
  if (lead?.inbox_type === 'freemail' || inboxKind(email) === 'freemail') {
    if (lead?.verification === 'ok' && confirmed) return { ok: true, kind: 'freemail' };
    return { ok: false, reason: confirmed ? 'not_usable' : 'unconfirmed_owner' };
  }
  if (lead?.inbox_type === 'catch_all' || lead?.verification === 'catch_all') {
    if (lead?.verification === 'catch_all' && confirmed && lead?.domain && domainsAlign(email, lead.domain)) return { ok: true, kind: 'catch_all' };
    return { ok: false, reason: 'not_usable' };
  }
  if (lead?.verification === 'ok' && (lead?.inbox_type === 'personal' || inboxKind(email) === 'possible')) {
    return { ok: true, kind: 'work' };
  }
  return { ok: false, reason: 'not_usable' };
}

function sameContact(row, lead) {
  const email = text(lead?.email);
  const domain = text(lead?.domain);
  if (email && text(row?.email) === email) return true;
  if (domain && text(row?.domain) === domain) return true;
  return false;
}

function alreadySent(lead, sentLeads, sentProspects) {
  const others = (sentLeads || []).filter(row => row.id !== lead.id);
  if (others.some(row => sameContact(row, lead))) return true;
  return (sentProspects || []).some(row => sameContact(row, lead));
}

function franchiseHit(lead, franchises) {
  const probe = { domain: lead.domain || null, brand_key: lead.brand_key || brandKey(lead.business_name) };
  return (franchises || []).find(row => activeFranchise(row) && sameFranchise(row, probe)) || null;
}

export function smartleadLead(lead) {
  const person = ownerPerson(lead);
  return {
    email: text(lead.email),
    first_name: lead.owner_first || person?.first || '',
    last_name: lead.owner_last || person?.last || '',
    company_name: lead.business_name || '',
    custom_fields: {
      city: lead.city || '',
      state: lead.state || '',
      opener_type: lead.opener_type || '',
      opener_quote: lead.opener_quote || '',
      opener_url: lead.opener_url || '',
      opener_line: openerLine(lead),
    },
  };
}

export const SMARTLEAD_LEAD_SETTINGS = {
  ignore_global_block_list: false,
  ignore_unsubscribe_list: false,
  ignore_community_bounce_list: false,
  ignore_duplicate_leads_in_other_campaign: false,
};

/**
 * Decide which genesis_leads would be added to Smartlead.
 * Already-sent means smartlead_loaded_at / smartlead_status loaded on genesis_leads,
 * or loaded on pipeline_prospects. Draft rows are not sent.
 */
export function planSmartleadBatch({ leads = [], prospects = [], franchises = [], campaign, live = false, retryHeld = false } = {}) {
  const sentLeads = leads.filter(row => row.smartlead_loaded_at || row.smartlead_status === 'loaded');
  const sentProspects = prospects.filter(row => row.loaded === true || row.smartlead_status === 'loaded');
  const seenEmails = new Set(sentLeads.map(row => text(row.email)).filter(Boolean));
  const seenDomains = new Set([
    ...sentLeads.map(row => text(row.domain)).filter(Boolean),
    ...sentProspects.map(row => text(row.domain)).filter(Boolean),
  ]);
  for (const row of sentProspects) {
    const email = text(row.email);
    if (email) seenEmails.add(email);
  }
  const results = [];
  for (const lead of leads) {
    if (lead.dry_run === true) {
      results.push({ id: lead.id, action: 'skip', reason: 'dry_run_row' });
      continue;
    }
    if (lead.smartlead_loaded_at || lead.smartlead_status === 'loaded') {
      results.push({ id: lead.id, action: 'skip', reason: 'already_loaded' });
      continue;
    }
    if (!retryHeld && HELD_PUSH.has(lead.smartlead_status)) {
      results.push({ id: lead.id, action: 'skip', reason: lead.smartlead_status });
      continue;
    }
    const blocked = franchiseHit(lead, franchises);
    if (lead.hold_reason === 'franchise' || FRANCHISE_CHECKS.has(lead.franchise_check) || blocked) {
      results.push({ id: lead.id, action: 'skip', reason: 'franchise', franchise_id: blocked?.id || null });
      continue;
    }
    const decision = usableEmail(lead);
    if (!decision.ok) {
      results.push({ id: lead.id, action: 'skip', reason: decision.reason });
      continue;
    }
    if (alreadySent(lead, sentLeads, sentProspects)) {
      results.push({ id: lead.id, action: 'skip', reason: 'already_sent' });
      continue;
    }
    const email = text(lead.email);
    const domain = text(lead.domain);
    if ((email && seenEmails.has(email)) || (domain && seenDomains.has(domain))) {
      results.push({ id: lead.id, action: 'skip', reason: 'already_sent' });
      continue;
    }
    if (email) seenEmails.add(email);
    if (domain) seenDomains.add(domain);
    const ready = live && campaign?.configured;
    results.push({
      id: lead.id,
      action: ready ? 'push' : 'would_push',
      reason: ready ? null : (campaign?.reason || 'dry_run'),
      kind: decision.kind,
      email,
      domain,
      smartlead: smartleadLead(lead),
    });
  }
  const count = action => results.filter(item => item.action === action).length;
  return {
    dry_run: !live || !campaign?.configured,
    sent: false,
    campaign_id: campaign?.campaignId || null,
    reason: campaign?.configured ? null : campaign?.reason || null,
    sequence: approvedSequencePreview(),
    counts: {
      push: count('push'),
      would_push: count('would_push'),
      skip: count('skip'),
    },
    results,
  };
}

export function classifyIntakeDuplicate(payload, { leads = [], prospects = [], franchises = [] } = {}) {
  const probe = {
    ...payload,
    dry_run: false,
    brand_key: brandKey(payload.business_name),
    city_key: String(payload.city || '').toLowerCase().trim(),
    domain: payload.domain || null,
  };
  const franchise = franchises.find(row => activeFranchise(row) && sameFranchise(row, probe));
  if (franchise) return { table: 'pipeline_franchises', reason: 'franchise', id: franchise.id };
  const lead = leads.find(row => row.dry_run !== true && sameLead(row, probe));
  if (lead && lead.hold_reason !== 'franchise' && RETRYABLE_LEAD.has(lead.status)) return null;
  if (lead) {
    return {
      table: 'genesis_leads',
      reason: lead.hold_reason === 'franchise' ? 'franchise' : 'duplicate',
      id: lead.id,
    };
  }
  const prospect = prospects.find(row => sameContact(row, probe));
  if (prospect) {
    const sent = prospect.loaded === true || prospect.smartlead_status === 'loaded';
    return { table: 'pipeline_prospects', reason: sent ? 'already_sent' : 'duplicate', id: prospect.id };
  }
  return null;
}
