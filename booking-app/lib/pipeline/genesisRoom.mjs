/**
 * Read-only normalization for the Franchise Genesis data room.
 * No Smartlead calls, no enrichment, no database writes.
 */

import { usableEmail } from './smartleadGate.mjs';

const GENERIC_SOURCES = new Set(['manual', 'grok', 'genesis', 'pipeline', 'intake', 'historical', 'scout_candidate']);
const FRANCHISE_CHECKS = new Set(['keyword_match', 'sibling_page_match', 'claude_detected', 'franchise']);
const READY_STATUS = new Set(['enriched', 'accepted freemail', 'accepted catch-all']);
const READY_SMARTLEAD = new Set(['ready_for_review', 'draft_only', 'enriched_not_loaded', 'queued_for_smartlead', 'enriched']);
const QUEUED_STATUS = new Set(['queued', 'processing', 'pending', 'enriching']);
const OPEN_STAGES = new Set(['pending', 'discover', 'enrich', 'verify', 'save', 'filter', 'genesis']);
const WARM = new Set(['INTERESTED', 'NOT_NOW', 'QUESTION']);
const AUTO_CLASSIFICATIONS = new Set(['AUTO', 'AUTO_REPLY', 'OOO', 'BOUNCE', 'OUT_OF_OFFICE']);
const AUTO_TEXT = [
  /out of office/i,
  /automatic reply/i,
  /auto[\s-]?reply/i,
  /this is an automated/i,
  /mailer-daemon/i,
  /delivery status notification/i,
  /please type your reply above this line/i,
  /could(?: not|n't) find a magicpin account/i,
  /please copy\/paste the correct link based on which location/i,
  /do not reply to this (?:message|email)/i,
];
const STATE = /^(A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY])$/i;
const CHECK_LABELS = {
  keyword_match: 'Keyword match on the site',
  claude_detected: 'Classifier detected a franchise',
  sibling_page_match: 'A related page matched a franchise',
  franchise: 'Marked as a franchise',
};
const MAX_TEXT = 20000;

export function missingColumnName(message = '') {
  const cached = String(message).match(/Could not find the '([^']+)' column/i);
  if (cached) return cached[1];
  const postgres = String(message).match(/column "?([\w.]+)"? does not exist/i);
  if (!postgres) return null;
  const parts = postgres[1].split('.');
  return parts[parts.length - 1];
}

export function isMissingRelation(error) {
  const code = error?.code || '';
  if (code === '42P01' || code === 'PGRST205') return true;
  const message = `${error?.message || ''} ${error?.details || ''}`;
  return /could not find the table|relation ["\w.]* does not exist/i.test(message);
}

function clean(value) {
  if (value == null) return null;
  const text = String(value).trim();
  return text || null;
}

function objectOf(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function num(value) {
  if (value == null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function clip(value, max = 4000) {
  const text = clean(value);
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

export function httpUrl(value) {
  const text = clean(value);
  if (!text) return null;
  try {
    const url = new URL(text.includes('://') ? text : `https://${text}`);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.href;
  } catch {
    return null;
  }
}

export function domainOf(row) {
  const explicit = clean(row?.domain);
  if (explicit) return explicit.replace(/^www\./i, '').toLowerCase();
  const website = httpUrl(row?.website);
  if (!website) return null;
  try {
    return new URL(website).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return null;
  }
}

export function splitPlace(city, state) {
  let cityName = clean(city) || '';
  let stateName = clean(state) || '';
  if (!stateName && cityName) {
    const match = cityName.match(/^(.*?)[,\s]+([A-Za-z]{2})$/);
    if (match && STATE.test(match[2])) {
      cityName = match[1].replace(/,\s*$/, '').trim();
      stateName = match[2].toUpperCase();
    }
  }
  if (stateName.length === 2) stateName = stateName.toUpperCase();
  return { city: cityName || null, state: stateName || null, place: [cityName, stateName].filter(Boolean).join(', ') || null };
}

function agentOf(row) {
  const explicit = clean(row?.source_agent);
  if (explicit && /^[a-z][a-z0-9_-]{0,40}$/i.test(explicit)) return explicit.toLowerCase();
  const source = clean(row?.source);
  if (source && /^[a-z][a-z0-9_-]{0,40}$/i.test(source) && !GENERIC_SOURCES.has(source.toLowerCase())) return source.toLowerCase();
  return null;
}

export function isLoaded(row) {
  const status = String(row?.smartlead_status || '').toLowerCase();
  return row?.loaded === true || !!row?.smartlead_loaded_at || status === 'loaded' || status === 'loading' || row?.icebreaker_sent === true;
}

export function isHold(row) {
  const status = String(row?.smartlead_status || '').toLowerCase();
  const label = String(row?.status || '').toLowerCase();
  if (status.startsWith('held_') || status === 'outreach_needs_review' || status === 'skipped_duplicate') return true;
  if (clean(row?.hold_reason)) return true;
  if (FRANCHISE_CHECKS.has(String(row?.franchise_check || '').toLowerCase())) return true;
  return label === 'error' || label === 'failed' || label === 'needs founder';
}

export function isQueued(row) {
  const label = String(row?.status || '').toLowerCase();
  const stage = String(row?.stage || '').toLowerCase();
  if (QUEUED_STATUS.has(label)) return true;
  if (!OPEN_STAGES.has(stage)) return false;
  if (label === 'done' || label === 'complete' || stage === 'done' || stage === 'complete') return false;
  if (READY_STATUS.has(label) || label === 'no match') return false;
  return true;
}

export function isNoMatch(row) {
  const label = String(row?.status || '').toLowerCase();
  const status = String(row?.smartlead_status || '').toLowerCase();
  return label === 'no match' || status === 'no_email' || status === 'no_match';
}

export function isWithdrawnRow(row) {
  if (row?.withdrawn === true) return true;
  if (String(row?.status || '').toLowerCase() === 'withdrawn') return true;
  return String(row?.last_error || '').startsWith('withdrawn:');
}

export function isReady(row) {
  if (isLoaded(row) || isHold(row) || isNoMatch(row) || isQueued(row) || !clean(row?.email)) return false;
  const label = String(row?.status || '').toLowerCase();
  const status = String(row?.smartlead_status || '').toLowerCase();
  if (READY_STATUS.has(label) || READY_SMARTLEAD.has(status)) return true;
  const verification = String(row?.verification || '').toLowerCase();
  return verification === 'ok' || verification === 'skipped_verified_source' || verification === 'catch_all';
}

function stageFrom(flags, replies) {
  if ((replies || []).some(reply => !reply.auto)) return 'Replied';
  if (flags.loaded) return 'Sent / Loaded';
  if (flags.held) return 'Hold';
  if (flags.queued) return 'Staged / Queued';
  if (flags.noMatch || !flags.hasEmail) return 'No Match';
  if (flags.ready) return 'Ready / Enriched';
  return 'Staged / Queued';
}

export function emailStatus(row) {
  if (!clean(row?.email)) return 'No Email';
  const inbox = String(row?.inbox_type || '').toLowerCase();
  const verification = String(row?.verification || '').toLowerCase();
  const status = String(row?.status || '');
  if (inbox === 'freemail' || /freemail/i.test(status)) return 'Freemail';
  if (inbox === 'catch_all' || inbox === 'catch-all' || verification === 'catch_all' || /catch-all/i.test(status)) return 'Catch-all';
  if (verification === 'ok' || verification === 'skipped_verified_source' || verification === 'valid') return 'Verified';
  return 'Has Email';
}

function stripHtml(value) {
  return String(value)
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function readableReply(value, depth = 0) {
  if (value == null || depth > 3) return '';
  const text = String(value).trim();
  if (!text) return '';
  if ((text.startsWith('{') && text.endsWith('}')) || (text.startsWith('[') && text.endsWith(']'))) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const inner = parsed.text || parsed.reply_body || parsed.preview_text || parsed.body || parsed.reply_text || '';
        if (inner) return readableReply(inner, depth + 1);
        if (parsed.html) return readableReply(stripHtml(String(parsed.html)), depth + 1);
      }
    } catch { /* Keep the original text when it is not JSON. */ }
  }
  return /<[a-z][\s\S]*>/i.test(text) ? stripHtml(text) : text;
}

export function isAutoReply({ email, business_name, classification, text }) {
  const address = String(email || '').toLowerCase();
  const brand = String(business_name || '').trim().toLowerCase();
  const kind = String(classification || '').toUpperCase();
  if (AUTO_CLASSIFICATIONS.has(kind)) return true;
  if (/^(test|testing)@/i.test(address) || /[+]test@/i.test(address)) return true;
  if (brand === 'test' || brand === 'testing') return true;
  const body = String(text || '');
  return AUTO_TEXT.some(pattern => pattern.test(body) || pattern.test(address));
}

function ownerName(row) {
  const full = clean(row.owner_name);
  if (full) return full;
  const combined = [clean(row.owner_first), clean(row.owner_last)].filter(Boolean).join(' ');
  return combined || null;
}

function signalBits(row) {
  const texts = [];
  const urls = [];
  const pushText = value => {
    const text = clean(value);
    if (text && !/(@font-face|:root|--[a-z-]+:)/i.test(text)) texts.push(text);
  };
  pushText(row.signal);
  pushText(row.notes);
  const raw = Array.isArray(row.signals) ? row.signals : row.signals && typeof row.signals === 'object' ? Object.values(row.signals) : typeof row.signals === 'string' ? [row.signals] : [];
  for (const item of raw) {
    if (typeof item === 'string') pushText(item);
    else if (item && typeof item === 'object') {
      pushText(item.quote || item.text || item.signal || item.note);
      const url = httpUrl(item.url);
      if (url) urls.push(url);
    }
  }
  const scout = httpUrl(row.scout_source_url);
  if (scout) urls.push(scout);
  for (const url of urlsFrom(row.owner_source_urls)) urls.push(url);
  return { texts, urls: [...new Set(urls)] };
}

function isMetric(text) {
  return /^[\d,.]+\s*(stars?|reviews?|locations?)$/i.test(String(text || '').trim());
}

function metricNumber(texts, pattern) {
  for (const text of texts) {
    const match = String(text).match(pattern);
    if (match) return num(match[1].replace(/,/g, ''));
  }
  return null;
}

function urlsFrom(value) {
  const list = Array.isArray(value) ? value : [];
  return list.map(item => httpUrl(typeof item === 'string' ? item : item?.url)).filter(Boolean);
}

function ownerSources(row) {
  const list = Array.isArray(row.owner_sources) ? row.owner_sources : [];
  const sources = list.map(item => {
    if (typeof item === 'string') return { label: item, url: null };
    if (item && typeof item === 'object') return { label: clean(item.label || item.source || item.name || item.category) || 'Source', url: httpUrl(item.url) };
    return null;
  }).filter(Boolean);
  if (!sources.length && clean(row.owner_source)) sources.push({ label: clean(row.owner_source), url: null });
  return sources;
}

function franchiseGate(row) {
  const check = clean(row.franchise_check);
  if (!check) return { label: 'Not recorded', tone: 'muted', detail: null };
  const key = check.toLowerCase();
  if (key.includes('clear') || key === 'independent' || key === 'passed') return { label: 'Cleared as independent', tone: 'good', detail: check };
  if (FRANCHISE_CHECKS.has(key) || key.includes('franchise')) return { label: 'Flagged as a franchise', tone: 'bad', detail: CHECK_LABELS[key] || check };
  return { label: check, tone: 'muted', detail: check };
}

function storedDraft(icebreaker) {
  const draft = objectOf(icebreaker);
  const steps = ['email1', 'email2', 'email3'].map(key => draft[key]).filter(step => step && (step.subject || step.body)).map(step => ({
    subject: clean(step.subject) || '',
    body: clip(step.body, MAX_TEXT) || '',
  }));
  if (!steps.length) return null;
  const blob = steps.map(step => `${step.subject}\n${step.body}`).join('\n');
  return { retired_white_paper: /white paper/i.test(blob), steps };
}

function sendGate(row) {
  try {
    const decision = usableEmail(row);
    return { ok: !!decision.ok, kind: decision.kind || null, reason: decision.reason || null };
  } catch {
    return { ok: false, kind: null, reason: null };
  }
}

function statusDetail(row) {
  return clean(row.status) || clean(row.smartlead_status) || clean(row.stage) || null;
}

function brandFrom(row, sourceGroup, idPrefix) {
  const owner = ownerName(row);
  const place = splitPlace(row.city, row.state);
  const bits = signalBits(row);
  const quote = bits.texts.find(text => !isMetric(text)) || null;
  const rating = num(row.rating) ?? metricNumber(bits.texts, /([\d.]+)\s*stars?/i);
  const reviewCount = num(row.review_count) ?? metricNumber(bits.texts, /([\d,]+)\s*reviews?/i);
  const locations = num(row.locations ?? row.location_count) ?? metricNumber(bits.texts, /([\d,]+)\s*\+?\s*locations?/i);
  const fit = num(row.total_score) ?? num(row.franchise_score) ?? num(row.scout_score);
  const email = clean(row.email)?.toLowerCase() || null;
  const flags = {
    loaded: isLoaded(row),
    held: isHold(row),
    queued: isQueued(row),
    noMatch: isNoMatch(row),
    ready: isReady(row),
    hasEmail: !!email,
  };
  const updated = clean(row.updated_at) || clean(row.created_at) || clean(row.lookup_at);
  const agent = agentOf(row);
  const notes = clean(row.notes);
  const search = [row.business_name, owner, place.city, place.state, email, notes, quote, domainOf(row), row.industry, statusDetail(row), agent].filter(Boolean).join(' ').toLowerCase().slice(0, 4000);
  return {
    id: `${idPrefix}:${row.id || search.slice(0, 24)}`,
    record_id: clean(row.id),
    source_group: sourceGroup,
    source_agent: agent,
    source_detail: clean(row.source),
    brand: clean(row.business_name) || 'Untitled',
    owner,
    owner_first: clean(row.owner_first) || (owner ? owner.split(/\s+/)[0] : null),
    owner_role: clean(row.owner_role),
    owner_confidence: clean(row.owner_confidence),
    owner_phone: clean(row.owner_phone || row.phone),
    email,
    email_status: emailStatus(row),
    inbox_type: clean(row.inbox_type),
    verification: clean(row.verification),
    city: place.city,
    state: place.state,
    place: place.place,
    website: httpUrl(row.website),
    domain: domainOf(row),
    industry: clean(row.industry),
    fit_score: fit,
    signal: clip(quote, 4000),
    signal_urls: bits.urls,
    notes: notes && notes !== quote ? clip(notes, 4000) : null,
    rating,
    review_count: reviewCount,
    locations,
    owner_sources: ownerSources(row),
    franchise_gate: franchiseGate(row),
    hold_reason: clean(row.hold_reason),
    last_error: clean(row.last_error),
    attempts: num(row.attempts),
    status_detail: statusDetail(row),
    smartlead_status: clean(row.smartlead_status),
    smartlead_campaign_id: clean(row.smartlead_campaign_id),
    smartlead_loaded_at: clean(row.smartlead_loaded_at),
    loaded: flags.loaded,
    withdrawn: isWithdrawnRow(row),
    updated_at: updated,
    send_gate: sendGate(row),
    stored_draft: storedDraft(row.icebreaker),
    search,
    replies: [],
    _flags: flags,
  };
}

function intakeAsLead(row) {
  const payload = objectOf(row?.payload);
  const result = objectOf(row?.result);
  return {
    id: row?.id,
    business_name: payload.brand_name || payload.business_name || result.business_name,
    owner_name: result.owner_name || payload.owner_name,
    owner_first: result.owner_first || payload.owner_first_name,
    owner_last: result.owner_last || payload.owner_last_name,
    owner_role: result.owner_role,
    owner_confidence: result.owner_confidence,
    owner_sources: result.owner_sources,
    email: result.email || payload.email,
    phone: result.phone || payload.phone,
    city: result.city || payload.city,
    state: result.state || payload.state,
    website: result.website || payload.website,
    domain: result.domain || payload.domain,
    industry: result.industry || payload.industry,
    source: payload.source,
    source_agent: payload.source_agent || result.source_agent,
    status: row?.status,
    withdrawn: row?.withdrawn === true,
    stage: row?.stage,
    smartlead_status: result.outreach_status || result.smartlead_status || null,
    hold_reason: result.hold_reason || (row?.status === 'failed' ? row?.last_error : null),
    last_error: row?.last_error,
    signal: result.signal || payload.signal,
    notes: payload.research_notes,
    verification: result.verification,
    inbox_type: result.inbox_type,
    franchise_check: result.franchise_check,
    attempts: row?.attempts,
    rating: result.rating ?? payload.rating,
    review_count: result.review_count ?? payload.review_count,
    icebreaker: result.icebreaker || null,
    updated_at: row?.updated_at || row?.created_at,
    created_at: row?.created_at,
  };
}

function normalizeReply(row) {
  const text = readableReply(row?.reply_text);
  const clipped = text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text;
  const classification = clean(row?.classification)?.toUpperCase() || 'UNCLASSIFIED';
  const auto = isAutoReply({ email: row?.email, business_name: row?.business_name, classification, text: clipped });
  return {
    id: clean(row?.id) || `reply:${clipped.slice(0, 12)}`,
    prospect_id: clean(row?.prospect_id),
    brand: clean(row?.business_name),
    email: clean(row?.email)?.toLowerCase() || null,
    city: clean(row?.city),
    classification,
    text: clipped,
    truncated: text.length > MAX_TEXT,
    replied_at: clean(row?.replied_at),
    reviewed: row?.reviewed === true,
    auto,
    warm: !auto && WARM.has(classification),
    drafted_response: clip(row?.drafted_response, MAX_TEXT),
    owner: null,
  };
}

function attachReplies(brands, replies) {
  const byEmail = new Map();
  const byProspect = new Map();
  for (const reply of replies) {
    if (reply.email) {
      if (!byEmail.has(reply.email)) byEmail.set(reply.email, []);
      byEmail.get(reply.email).push(reply);
    }
    if (reply.prospect_id) {
      if (!byProspect.has(reply.prospect_id)) byProspect.set(reply.prospect_id, []);
      byProspect.get(reply.prospect_id).push(reply);
    }
  }
  const replyBrands = new Map(replies.map(reply => [reply.id, []]));
  for (const brand of brands) {
    const matched = new Map();
    for (const reply of byProspect.get(brand.record_id) || []) matched.set(reply.id, reply);
    if (brand.email) for (const reply of byEmail.get(brand.email) || []) matched.set(reply.id, reply);
    brand.replies = [...matched.values()].map(reply => ({
      id: reply.id,
      classification: reply.classification,
      text: reply.text,
      replied_at: reply.replied_at,
      email: reply.email,
      auto: reply.auto,
      warm: reply.warm,
      drafted_response: reply.drafted_response,
    }));
    brand.stage = stageFrom(brand._flags, brand.replies);
    delete brand._flags;
    for (const reply of matched.values()) replyBrands.get(reply.id).push(brand);
  }
  for (const brand of brands) {
    if (brand.withdrawn) brand.stage = 'Withdrawn';
    else if (!brand.stage) brand.stage = stageFrom(brand._flags || {}, brand.replies);
    delete brand._flags;
  }
  for (const reply of replies) {
    const matches = replyBrands.get(reply.id) || [];
    const best = matches.find(brand => brand.loaded) || matches[0];
    if (!best) continue;
    reply.brand = reply.brand || best.brand;
    reply.owner = best.owner;
    reply.city = reply.city || best.place;
  }
}

function exclusionReason(row, origin) {
  if (origin === 'catalog') {
    const kind = { classifier: 'Classifier', page: 'Franchise page', filing: 'Filing' }[row.evidence_kind] || clean(row.evidence_kind);
    return [kind, clean(row.evidence_detail), clean(row.confidence) ? `${clean(row.confidence)} confidence` : null].filter(Boolean).join(' · ') || 'Saved on the franchise list';
  }
  const check = clean(row.franchise_check);
  if (check && CHECK_LABELS[check]) return CHECK_LABELS[check];
  if (check) return check;
  return 'Excluded by the franchise gate';
}

function slug(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function dedupeExcluded(franchises = [], catalog = []) {
  const groups = [];
  const byDomain = new Map();
  const byId = new Map();
  const add = (row, origin) => {
    if (!row || typeof row !== 'object') return;
    if (origin === 'catalog' && (clean(row.override_reason) || row.overridden_at)) return;
    const domain = domainOf(row);
    const id = clean(row.id);
    let group = (domain && byDomain.get(domain)) || (id && byId.get(id)) || null;
    if (!group) {
      group = { rows: [] };
      groups.push(group);
    }
    group.rows.push({ row, origin });
    if (domain) byDomain.set(domain, group);
    if (id) byId.set(id, group);
  };
  for (const row of franchises || []) add(row, 'pipeline');
  for (const row of catalog || []) add(row, 'catalog');
  return groups.map(group => {
    const reasons = [];
    const origins = new Set();
    let brand = null;
    let domain = null;
    let city = null;
    let website = null;
    let updated = null;
    for (const item of group.rows) {
      origins.add(item.origin);
      const reason = exclusionReason(item.row, item.origin);
      if (reason && !reasons.includes(reason)) reasons.push(reason);
      brand = brand || clean(item.row.brand) || clean(item.row.brand_name) || clean(item.row.business_name);
      domain = domain || domainOf(item.row);
      city = city || clean(item.row.city);
      website = website || httpUrl(item.row.website) || httpUrl(item.row.evidence_url);
      const stamp = clean(item.row.detected_at) || clean(item.row.found_at) || clean(item.row.updated_at) || clean(item.row.created_at);
      if (stamp && (!updated || stamp > updated)) updated = stamp;
    }
    const place = splitPlace(city, null);
    const name = brand || domain || 'Untitled franchise';
    const recordId = group.rows.map(item => clean(item.row.id)).find(Boolean);
    return {
      id: `excluded:${domain || recordId || slug(name)}`,
      brand: name,
      domain,
      city: place.place || city,
      website,
      reasons,
      why: reasons.join(' · ') || 'Excluded by the franchise gate',
      origins: [...origins],
      updated_at: updated,
      search: [name, domain, city, reasons.join(' ')].filter(Boolean).join(' ').toLowerCase(),
    };
  });
}

const REPLY_RANK = { INTERESTED: 0, NOT_NOW: 1, QUESTION: 2, NOT_INTERESTED: 3 };

export function buildGenesisRoom(input = {}) {
  const warnings = Array.isArray(input.warnings) ? input.warnings.filter(Boolean) : [];
  const replies = (input.replies || []).filter(row => row && typeof row === 'object').map(normalizeReply);
  const brands = [];
  for (const row of input.leads || []) {
    if (!row || row.dry_run === true) continue;
    brands.push(brandFrom(row, 'Genesis', 'lead'));
  }
  for (const row of input.intake || []) {
    if (!row) continue;
    brands.push(brandFrom(intakeAsLead(row), 'Intake Queue', 'intake'));
  }
  for (const row of input.prospects || []) {
    if (!row) continue;
    brands.push(brandFrom(row, 'Historical', 'prospect'));
  }
  attachReplies(brands, replies);
  replies.sort((a, b) => (a.auto - b.auto) || ((REPLY_RANK[a.classification] ?? 9) - (REPLY_RANK[b.classification] ?? 9)) || String(b.replied_at || '').localeCompare(String(a.replied_at || '')));
  const excluded = dedupeExcluded(input.franchises, input.catalog);
  const sourceAgents = [...new Set(brands.map(brand => brand.source_agent).filter(Boolean))].sort();
  const activeBrands = brands.filter(brand => !brand.withdrawn);
  return {
    generated_at: input.generatedAt === undefined ? new Date().toISOString() : input.generatedAt,
    warnings,
    kpis: {
      total_brands: activeBrands.length,
      ready: activeBrands.filter(brand => brand.stage === 'Ready / Enriched').length,
      sent: activeBrands.filter(brand => brand.loaded).length,
      warm_replies: replies.filter(reply => reply.warm).length,
      excluded: excluded.length,
      withdrawn: brands.length - activeBrands.length,
    },
    source_agents: sourceAgents,
    brands,
    replies,
    excluded,
  };
}

export function emptyRoom() {
  return buildGenesisRoom({ generatedAt: null, leads: [], intake: [], prospects: [], replies: [], franchises: [], catalog: [] });
}
