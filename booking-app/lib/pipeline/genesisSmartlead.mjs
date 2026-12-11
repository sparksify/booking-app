import { planSmartleadBatch, resolveGenesisCampaignId, liveSmartleadEnabled, SMARTLEAD_LEAD_SETTINGS } from './smartleadGate.mjs';
import { smartleadSequencePayload } from './franchiseSequence.mjs';

function readError(table, error) {
  const wrapped = new Error(error?.message || `Could not read ${table}`);
  wrapped.code = error?.code;
  wrapped.details = error?.details;
  return wrapped;
}

async function selectAll(db, table) {
  const { data, error } = await db.from(table).select('*').limit(5000);
  if (error) throw readError(table, error);
  return data || [];
}

async function postSmartlead(fetchImpl, apiKey, path, body) {
  const url = `https://server.smartlead.ai/api/v1${path}?api_key=${encodeURIComponent(apiKey)}`;
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new Error('Smartlead request did not finish. The lead was held for review and will not be retried automatically.');
  }
  if (!response.ok) throw new Error(`Smartlead rejected the request (${response.status}). The lead was held for review.`);
}

async function markProspects(db, item) {
  const patch = { loaded: true, smartlead_status: 'loaded' };
  try {
    if (item.email) await db.from('pipeline_prospects').update(patch).ilike('email', item.email);
    if (item.domain) await db.from('pipeline_prospects').update(patch).ilike('domain', item.domain);
  } catch { /* The genesis_leads row is the source of truth for "already loaded". */ }
}

function publicResult(item) {
  return {
    id: item.id,
    action: item.action,
    reason: item.reason || null,
    kind: item.kind || null,
    email: item.email || null,
    domain: item.domain || null,
  };
}

/**
 * Push usable genesis_leads into the configured Smartlead campaign.
 * Dry-run is the default. Live sends require dryRun: false, GENESIS_SMARTLEAD_LIVE=true,
 * GENESIS_SMARTLEAD_CAMPAIGN_ID, and SMARTLEAD_API_KEY. SMARTLEAD_CAMPAIGN_ID is never used.
 */
export async function pushGenesisToSmartlead(db, options = {}) {
  const env = options.env || process.env;
  const campaign = resolveGenesisCampaignId(env);
  const requestedLive = options.dryRun === false;
  const liveAllowed = requestedLive && liveSmartleadEnabled(env) && campaign.configured && !!env.SMARTLEAD_API_KEY;
  let blockReason = null;
  if (!requestedLive) blockReason = 'dry_run';
  else if (!liveSmartleadEnabled(env)) blockReason = 'GENESIS_SMARTLEAD_LIVE is not true. No Smartlead requests were made.';
  else if (!campaign.configured) blockReason = campaign.reason;
  else if (!env.SMARTLEAD_API_KEY) blockReason = 'SMARTLEAD_API_KEY is not set. No Smartlead requests were made.';

  const [leads, prospects, franchises] = await Promise.all([
    selectAll(db, 'genesis_leads'),
    selectAll(db, 'pipeline_prospects'),
    selectAll(db, 'franchise_brands'),
  ]);
  const requestedIds = Array.isArray(options.leadIds) && options.leadIds.length ? new Set(options.leadIds) : null;
  const plan = planSmartleadBatch({
    leads: requestedIds ? leads.filter(lead => requestedIds.has(lead.id)) : leads,
    prospects,
    franchises,
    campaign,
    live: liveAllowed,
    retryHeld: options.retryHeld === true,
  });
  if (!liveAllowed) return { ...plan, dry_run: true, sent: false, reason: blockReason };

  const fetchImpl = options.fetchImpl || fetch;
  const limit = Math.min(50, Math.max(1, Number(options.limit) || 25));
  if (options.syncSequence === true) {
    await postSmartlead(fetchImpl, env.SMARTLEAD_API_KEY, `/campaigns/${campaign.campaignId}/sequences`, smartleadSequencePayload());
  }
  const delivered = [];
  let budget = limit;
  for (const item of plan.results) {
    if (item.action !== 'push') {
      delivered.push(item);
      continue;
    }
    if (budget <= 0) {
      delivered.push({ ...item, action: 'deferred', reason: 'batch_limit' });
      continue;
    }
    budget -= 1;
    const claimable = options.retryHeld === true
      ? 'smartlead_status.is.null,smartlead_status.eq.queued_for_smartlead,smartlead_status.eq.outreach_needs_review'
      : 'smartlead_status.is.null,smartlead_status.eq.queued_for_smartlead';
    const claim = await db.from('genesis_leads').update({
      smartlead_status: 'loading',
      updated_at: new Date().toISOString(),
    }).eq('id', item.id).is('smartlead_loaded_at', null).or(claimable).select('id');
    if (claim.error) {
      const message = claim.error.message || '';
      if (/column/i.test(message) && /smartlead/i.test(message)) {
        throw new Error('genesis_leads is missing Smartlead columns. Apply supabase/migrations/20261211190000_genesis_smartlead_bridge.sql before live sends.');
      }
      throw readError('genesis_leads', claim.error);
    }
    if (!claim.data?.length) {
      delivered.push({ ...item, action: 'skip', reason: 'already_loading' });
      continue;
    }
    try {
      await postSmartlead(fetchImpl, env.SMARTLEAD_API_KEY, `/campaigns/${campaign.campaignId}/leads`, {
        lead_list: [item.smartlead],
        settings: SMARTLEAD_LEAD_SETTINGS,
      });
      const loadedAt = new Date().toISOString();
      const saved = await db.from('genesis_leads').update({
        smartlead_status: 'loaded',
        smartlead_campaign_id: campaign.campaignId,
        smartlead_loaded_at: loadedAt,
        updated_at: loadedAt,
      }).eq('id', item.id).select('id');
      if (saved.error) throw readError('genesis_leads', saved.error);
      await markProspects(db, item);
      delivered.push({ ...item, action: 'loaded' });
    } catch (error) {
      await db.from('genesis_leads').update({
        smartlead_status: 'outreach_needs_review',
        smartlead_campaign_id: campaign.campaignId,
        updated_at: new Date().toISOString(),
      }).eq('id', item.id);
      delivered.push({ id: item.id, action: 'held', reason: 'outreach_needs_review', error: error.message });
    }
  }
  const count = action => delivered.filter(item => item.action === action).length;
  return {
    dry_run: false,
    sent: count('loaded') > 0,
    campaign_id: campaign.campaignId,
    reason: null,
    sequence_synced: options.syncSequence === true,
    sequence: plan.sequence,
    counts: { loaded: count('loaded'), held: count('held'), skip: count('skip'), deferred: count('deferred') },
    results: delivered.map(publicResult),
  };
}
