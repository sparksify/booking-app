import { domainOf } from './ownerNames.mjs';
import { existingOpener } from './opener.mjs';

/**
 * Read-only queries for the RADAR master registry.
 * Callers must pass the service-role client. The tables have RLS on and no
 * anon/authenticated policies, so the browser key cannot read them.
 */

export const KNOWN_AGENTS = ['trace', 'claire', 'hank', 'donna', 'legacy_pipeline'];
export const KNOWN_STATUSES = [
  'claimed', 'queued_qa', 'approved', 'contacted', 'replied',
  'video_requested', 'booked', 'already_franchise', 'disqualified', 'do_not_contact',
];
export const KNOWN_CHANNELS = ['linkedin', 'email', 'smartlead', 'facebook', 'already_franchise', 'unassigned'];

const SORTS = new Set([
  'claimed_at', 'last_touch_at', 'brand_name', 'owner_full_name',
  'owner_agent', 'primary_channel', 'status', 'readiness_score', 'source_signal',
]);
const PAGE_SIZES = new Set([25, 50, 100]);
const SUMMARY_PAGE = 1000;
const SEARCH_COLUMNS = ['brand_name', 'owner_full_name', 'normalized_domain', 'owner_email', 'city', 'state'];

const LIST_COLUMNS = [
  'id', 'brand_name', 'website_url', 'normalized_domain',
  'owner_full_name', 'owner_first_name', 'owner_last_name',
  'linkedin_url', 'owner_email', 'city', 'state',
  'owner_agent', 'primary_channel', 'status',
  'readiness_score', 'intent_score', 'source_signal',
  'claimed_at', 'last_touch_at',
].join(',');

const DETAIL_COLUMNS = [
  'id', 'brand_name', 'website_url', 'normalized_domain',
  'owner_first_name', 'owner_last_name', 'owner_full_name',
  'linkedin_url', 'normalized_linkedin', 'owner_email', 'normalized_email',
  'normalized_brand_owner', 'city', 'state', 'category', 'unit_count',
  'owner_agent', 'primary_channel', 'status', 'readiness_score', 'intent_score',
  'source_signal', 'source_url', 'source_table', 'source_record_id', 'notes',
  'claimed_at', 'last_touch_at', 'created_at', 'updated_at',
].join(',');

const LOG_COLUMNS = 'id,agent_name,channel,action,message_preview,metadata,created_at';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const LABELS = {
  queued_qa: 'Queued QA',
  do_not_contact: 'Do not contact',
  already_franchise: 'Already franchise',
  video_requested: 'Video requested',
  legacy_pipeline: 'Legacy pipeline',
  invite_sent: 'Invite sent',
  dm_sent: 'DM sent',
  email_sent: 'Email sent',
  video_sent: 'Video sent',
  call_booked: 'Call booked',
};

export function registryLabel(value) {
  const key = String(value || '').trim();
  if (!key) return '—';
  if (LABELS[key]) return LABELS[key];
  return key.replace(/[_-]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
}

export function isRegistryId(value) {
  return UUID.test(String(value || ''));
}

export function cleanSearch(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u001F%_,()*\\"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

export function cleanToken(value) {
  const raw = String(value ?? '').trim().toLowerCase();
  if (!raw || raw === 'all') return '';
  if (!/^[a-z0-9_-]{1,64}$/.test(raw)) return '';
  return raw;
}

export function parseRegistryQuery(query = {}) {
  const pageSize = PAGE_SIZES.has(Number(query.pageSize)) ? Number(query.pageSize) : 25;
  const pageRaw = String(query.page ?? '0');
  const page = /^\d+$/.test(pageRaw) ? Math.min(5000, Number(pageRaw)) : 0;
  const sort = SORTS.has(query.sort) ? query.sort : 'claimed_at';
  const dir = query.dir === 'asc' ? 'asc' : 'desc';
  return {
    q: cleanSearch(query.q),
    owner: cleanToken(query.owner),
    channel: cleanToken(query.channel),
    status: cleanToken(query.status),
    page,
    pageSize,
    sort,
    dir,
  };
}

export function searchOrFilter(q) {
  if (!q) return '';
  const pattern = `"%${q}%"`;
  return SEARCH_COLUMNS.map(column => `${column}.ilike.${pattern}`).join(',');
}

export function tally(rows, key, known) {
  const counts = new Map(known.map(name => [name, 0]));
  for (const row of rows) {
    const value = String(row?.[key] || '').trim() || 'unknown';
    counts.set(value, (counts.get(value) || 0) + 1);
  }
  const knownSet = new Set(known);
  const head = known.map(name => ({ key: name, count: counts.get(name) || 0 }));
  const extra = [...counts.entries()]
    .filter(([name]) => !knownSet.has(name))
    .map(([name, count]) => ({ key: name, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  return [...head, ...extra];
}

export function externalHref(value) {
  const raw = String(value || '').trim();
  if (!raw || /^javascript:/i.test(raw) || /^data:/i.test(raw)) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('//')) return `https:${raw}`;
  if (/^[\w.-]+\.[a-z]{2,}([/:?#].*)?$/i.test(raw)) return `https://${raw}`;
  return '';
}

export function ownerLabel(row) {
  const full = String(row?.owner_full_name || '').trim();
  if (full) return full;
  return [row?.owner_first_name, row?.owner_last_name].filter(Boolean).join(' ').trim();
}

export function placeLabel(row) {
  const city = String(row?.city || '').trim();
  const state = String(row?.state || '').trim();
  if (!city) return state;
  if (!state) return city;
  if (city.toLowerCase().includes(state.toLowerCase())) return city;
  return `${city}, ${state}`;
}

const OPENER_COLUMNS = 'opener_type, opener_quote, opener_url, opener_date, opener_platform, opener_verified, opener_captured_by';

/**
 * Opener captured on the RADAR registry for this domain.
 * A miss, or a registry that does not have the columns yet, leaves the lead unchanged.
 */
export async function readRegistryOpenerByDomain(db, domain) {
  const normalized = domainOf(domain);
  if (!db || !normalized) return null;
  const exact = normalized.replace(/[\\%_]/g, char => `\\${char}`);
  try {
    const { data, error } = await db
      .from('radar_registry')
      .select(OPENER_COLUMNS)
      .ilike('normalized_domain', exact)
      .order('updated_at', { ascending: false })
      .limit(1);
    if (error || !Array.isArray(data) || !data.length) return null;
    return existingOpener(data[0]);
  } catch {
    return null;
  }
}

export async function readRegistrySummary(db) {
  const rows = [];
  for (let page = 0; page < 20; page += 1) {
    const from = page * SUMMARY_PAGE;
    const { data, error } = await db
      .from('radar_registry')
      .select('owner_agent,status,primary_channel')
      .order('id', { ascending: true })
      .range(from, from + SUMMARY_PAGE - 1);
    if (error) throw error;
    const batch = data || [];
    rows.push(...batch);
    if (batch.length < SUMMARY_PAGE) break;
  }

  const { count, error: touchError } = await db
    .from('radar_outreach_log')
    .select('id', { count: 'exact', head: true });
  if (touchError) throw touchError;

  return {
    total: rows.length,
    touches: count ?? 0,
    agents: tally(rows, 'owner_agent', KNOWN_AGENTS),
    statuses: tally(rows, 'status', KNOWN_STATUSES),
    channels: tally(rows, 'primary_channel', KNOWN_CHANNELS),
  };
}

export async function readRadarRegistry(db, params) {
  const parsed = params?.pageSize ? params : parseRegistryQuery(params);
  let query = db.from('radar_registry').select(LIST_COLUMNS, { count: 'exact' });
  if (parsed.owner) query = query.eq('owner_agent', parsed.owner);
  if (parsed.channel) query = query.eq('primary_channel', parsed.channel);
  if (parsed.status) query = query.eq('status', parsed.status);
  const orFilter = searchOrFilter(parsed.q);
  if (orFilter) query = query.or(orFilter);

  const from = parsed.page * parsed.pageSize;
  const to = from + parsed.pageSize - 1;
  const { data, error, count } = await query
    .order(parsed.sort, { ascending: parsed.dir === 'asc', nullsFirst: false })
    .order('id', { ascending: true })
    .range(from, to);
  if (error) throw error;

  const summary = await readRegistrySummary(db);
  return {
    rows: data || [],
    total: count ?? 0,
    page: parsed.page,
    pageSize: parsed.pageSize,
    summary,
    generated_at: new Date().toISOString(),
  };
}

export async function readRadarRegistryDetail(db, id) {
  if (!isRegistryId(id)) return null;
  const { data, error } = await db
    .from('radar_registry')
    .select(DETAIL_COLUMNS)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const { data: touches, error: logError } = await db
    .from('radar_outreach_log')
    .select(LOG_COLUMNS)
    .eq('registry_id', id)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true });
  if (logError) throw logError;
  return { row: data, touches: touches || [] };
}
