import { usableEmail } from './pipeline/smartleadGate.mjs';
import { openerFromInput, presentOpener } from './pipeline/opener.mjs';

export function intakeError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

export function usesGenesisPipeline(lead) {
  return !!(lead && (lead.source_agent || lead.brand_name));
}

export function normalizeIntake(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw intakeError('Send one business as a JSON object.');
  const str = (key, max = 250) => {
    if (body[key] == null) return null;
    if (typeof body[key] !== 'string' || body[key].length > max) throw intakeError(`${key} must be text, at most ${max} characters.`);
    return body[key].trim() || null;
  };
  const brand_name = str('brand_name');
  const business_name = str('business_name') || brand_name;
  if (!business_name) throw intakeError('business_name is required.');
  if (body.is_franchise === true) throw intakeError('Genesis intake is for independent businesses that are not already franchises.');
  const email = str('email', 254)?.toLowerCase() || null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw intakeError('Supply a valid email address or omit email to run discovery.');
  let website = str('website', 2000) || str('url', 2000);
  let domain = null;
  if (website) {
    try {
      const u = new URL(website.includes('://') ? website : `https://${website}`);
      if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.port || !u.hostname.includes('.')) throw new Error();
      domain = u.hostname.toLowerCase().replace(/^www\./, '');
      website = u.href;
    } catch { throw intakeError('website must be a public HTTP or HTTPS business URL.'); }
  }
  const owner_first_name = str('owner_first_name', 80);
  const owner_last_name = str('owner_last_name', 80);
  let owner_name = str('owner_name');
  if (!owner_name && owner_first_name && owner_last_name) owner_name = `${owner_first_name} ${owner_last_name}`;
  const phone = str('phone', 80);
  const city = str('city');
  const state = str('state', 40);
  const source_agent = str('source_agent', 40);
  if (!email && !website && !owner_name && !phone && !city) throw intakeError('Include email, website, owner_name, phone, or city to identify the business.');
  const research_notes = str('research_notes', 12000);
  const franchise_information = str('franchise_information', 12000);
  const payload = { business_name, owner_name, email, phone, website, domain, city,
    industry: str('industry'), research_notes, franchise_information,
    signal: str('signal', 4000) || franchise_information || research_notes,
    source: 'grok', is_franchise: false,
  };
  if (brand_name) payload.brand_name = brand_name;
  if (owner_first_name) payload.owner_first_name = owner_first_name;
  if (owner_last_name) payload.owner_last_name = owner_last_name;
  if (state) payload.state = state;
  if (source_agent) {
    payload.source_agent = source_agent;
    payload.source = source_agent;
  }
  if (body.finder_override === true) payload.finder_override = true;
  let opener;
  try {
    opener = openerFromInput({
      opener_type: body.opener_type,
      opener_quote: str('opener_quote', 4000),
      opener_url: str('opener_url', 2000),
      opener_date: str('opener_date', 80),
      opener_platform: str('opener_platform', 80),
      opener_verified: body.opener_verified,
      opener_captured_by: str('opener_captured_by', 80),
    }, { strict: true });
  } catch (error) {
    throw intakeError(error.message, error.status || 400);
  }
  Object.assign(payload, presentOpener(opener));
  return payload;
}

export const firstStage = lead => usesGenesisPipeline(lead) ? 'discover' : (lead.email ? 'verify' : 'discover');

export function intakeToGenesisBusiness(payload) {
  return {
    business_name: payload.business_name,
    website: payload.website,
    domain: payload.domain,
    city: payload.city,
    state: payload.state || null,
    industry: payload.industry,
    owner_name: payload.owner_name,
    owner_first: payload.owner_first_name || null,
    owner_last: payload.owner_last_name || null,
    phone: payload.phone,
    signal: payload.signal,
    website_email: payload.email || null,
    website_emails: payload.email ? [payload.email] : [],
    finder_override: payload.finder_override === true,
    source_agent: payload.source_agent || null,
    ...presentOpener(payload),
  };
}

export function genesisIntakeOutcome(lead) {
  if (!lead) return 'no_email';
  if (lead.deduped) return 'skipped_duplicate';
  if (lead.hold_reason === 'franchise') return 'franchise_blocked';
  const decision = usableEmail(lead);
  if (decision.ok) return 'queued_for_smartlead';
  if (decision.reason === 'franchise') return 'franchise_blocked';
  if (decision.reason === 'role_inbox') return 'held_not_founder';
  if (!lead.email || decision.reason === 'no_email') return 'no_email';
  if (lead.status === 'Needs Founder' || decision.reason === 'unconfirmed_owner' || decision.reason === 'missing_first_name') return 'needs_founder';
  return 'held_not_usable';
}

export function isMissingIntakeTable(error) {
  const code = error?.code || '';
  const message = `${error?.message || ''} ${error?.details || ''}`;
  return code === '42P01' || code === 'PGRST205' || (/genesis_intake/i.test(message) && /does not exist|schema cache|could not find the table/i.test(message));
}

export function verifiedResult(lead, verification) {
  return { ...lead, email_owner: lead.owner_name, email_source: 'grok', verification,
    enriched: !!lead.email, loadable: verification === 'ok',
    hold_reason: verification === 'ok' ? null : verification === 'catch_all' ? 'catch_all' : verification === 'reject' ? 'invalid_email' : 'verification_unavailable',
    enrichment_stages_tried: ['supplied_email_verification'],
  };
}

export function finalStatus(result) {
  if (!result.email) return 'no_email';
  if (result.inbox_type === 'role' || result.inbox_type === 'freemail') return 'held_not_founder';
  if (result.inbox_type === 'catch_all') return 'held_catch_all';
  if (result.verification === 'ok' || result.verification === 'skipped_verified_source') return 'ready_for_review';
  return result.verification === 'catch_all' ? 'held_catch_all' : result.verification === 'reject' ? 'held_invalid_email' : 'held_unverified';
}
