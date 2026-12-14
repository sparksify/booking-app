/**
 * Phone Hub pulse.
 *
 * RADAR counts come from the master registry, with trace, scout, and genesis
 * rows added only when that lead is not already registered (source_table +
 * source_record_id). radar_portfolio is a brand catalog, not a lead list, so
 * it is not counted.
 *
 * KANSO reads the kanso schema. An empty candidate table is "not connected":
 * there is nothing to count yet. Franchise Deal Flow and Wendbury have no
 * tables; their loaders stay disconnected until a loader is added below.
 *
 * Windows are America/Chicago calendar days. "This week" starts Monday.
 */

import { isMissingRelation } from '../pipeline/genesisRoom.mjs';
import { registryLabel } from '../pipeline/radarRegistry.mjs';

export const BUSINESS_DEFS = [
  { key: 'radar', name: 'RADAR', line: 'Franchise-prospect outreach' },
  { key: 'kanso', name: 'KANSO', line: 'Franchise sales revenue recovery' },
  { key: 'deal_flow', name: 'Franchise Deal Flow', line: 'Deal flow' },
  { key: 'wendbury', name: 'WENDBURY', line: 'E-commerce' },
];

export const METRICS = [
  { key: 'new_today', label: 'New today' },
  { key: 'new_week', label: 'This week' },
  { key: 'processed', label: 'Processed' },
  { key: 'outreach', label: 'Outreach sent' },
  { key: 'replies', label: 'Replies' },
];

const METRIC_KEYS = new Set(METRICS.map(metric => metric.key));
const CONTACTED = new Set(['contacted', 'replied', 'video_requested', 'booked']);
const SEND_ACTIONS = new Set(['invite_sent', 'dm_sent', 'email_sent', 'video_sent', 'call_booked']);
const REPLY_ACTIONS = new Set(['replied', 'reply', 'reply_received', 'inbound_reply']);
const FRESH_TRACE = new Set(['', 'new', 'discovered', 'raw']);
const TIME_ZONE = 'America/Chicago';
const WEEKDAY_FROM_MONDAY = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

export function prefersHub(userAgent) {
  const ua = String(userAgent || '');
  if (/iPad|Tablet|PlayBook/i.test(ua)) return false;
  return /iPhone|iPod|Android.+Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(ua);
}

export function businessByKey(key) {
  return BUSINESS_DEFS.find(business => business.key === key) || null;
}

export function metricByKey(key) {
  return METRICS.find(metric => metric.key === key) || null;
}

export function disconnectedPulse(reason = 'No data connected yet') {
  return {
    connected: false,
    reason,
    metrics: null,
    records: null,
    warning: '',
  };
}

function zoneOffsetMinutes(date, timeZone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date).map(part => [part.type, part.value]));
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return Math.round((asUtc - date.getTime()) / 60000);
}

export function zonedMidnightUtc(year, month, day, timeZone = TIME_ZONE) {
  const wall = Date.UTC(year, month - 1, day, 0, 0, 0);
  const nearNoon = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  let instant = wall - zoneOffsetMinutes(nearNoon, timeZone) * 60000;
  const atInstant = zoneOffsetMinutes(new Date(instant), timeZone);
  instant = wall - atInstant * 60000;
  return new Date(instant);
}

function chicagoParts(now) {
  return Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now).map(part => [part.type, part.value]));
}

function shiftCalendarDay(year, month, day, delta) {
  const utc = new Date(Date.UTC(year, month - 1, day));
  utc.setUTCDate(utc.getUTCDate() + delta);
  return { year: utc.getUTCFullYear(), month: utc.getUTCMonth() + 1, day: utc.getUTCDate() };
}

export function chicagoWindows(now = new Date()) {
  const parts = chicagoParts(now);
  const year = +parts.year;
  const month = +parts.month;
  const day = +parts.day;
  const todayStart = zonedMidnightUtc(year, month, day);
  const monday = shiftCalendarDay(year, month, day, -(WEEKDAY_FROM_MONDAY[parts.weekday] ?? 0));
  const weekStart = zonedMidnightUtc(monday.year, monday.month, monday.day);
  return { todayStart, weekStart, timeZone: TIME_ZONE };
}

function stamp(value) {
  const time = Date.parse(value || '');
  return Number.isFinite(time) ? time : null;
}

function inWindow(value, start) {
  const time = stamp(value);
  return time != null && time >= start.getTime();
}

function place(city, state) {
  const cityName = String(city || '').trim();
  const stateName = String(state || '').trim();
  if (cityName && stateName) return `${cityName}, ${stateName}`;
  return cityName || stateName;
}

function radarHref(row) {
  const title = String(row.brand_name || row.business_name || '').trim();
  const params = new URLSearchParams({ tab: 'registry' });
  if (row.status) params.set('status', String(row.status));
  if (title) params.set('q', title);
  return `/dashboard/radar?${params.toString()}`;
}

function record({ id, title, detail, when, href }) {
  return {
    id: String(id),
    title: String(title || '').trim() || 'Untitled',
    detail: detail || '',
    when: when || null,
    href: href || '',
  };
}

function registryRecord(row) {
  const title = String(row.brand_name || '').trim();
  const where = place(row.city, row.state);
  const status = row.status ? registryLabel(row.status) : '';
  return record({
    id: `registry:${row.id}`,
    title,
    detail: [where, status].filter(Boolean).join(' · '),
    when: row.created_at || null,
    href: radarHref(row),
  });
}

export function isSendAction(action) {
  const key = String(action || '').trim().toLowerCase();
  if (!key || REPLY_ACTIONS.has(key) || key === 'claimed' || key === 'disqualified') return false;
  if (SEND_ACTIONS.has(key)) return true;
  return key === 'sent' || key.endsWith('_sent');
}

export function isReplyAction(action) {
  const key = String(action || '').trim().toLowerCase();
  if (!key || key === 'claimed') return false;
  return REPLY_ACTIONS.has(key) || key.endsWith('_reply') || key.includes('replied');
}

function sourceKey(table, id) {
  if (!table || id == null || id === '') return '';
  return `${table}:${id}`;
}

function byWhen(a, b) {
  return (stamp(b.when) || 0) - (stamp(a.when) || 0) || a.title.localeCompare(b.title);
}

export function summarizeRadar(input = {}, now = new Date()) {
  const registry = input.registry || [];
  const outreach = input.outreach || [];
  const prospects = input.prospects || [];
  const replies = input.replies || [];
  const trace = input.trace || [];
  const scout = input.scout || [];
  const genesis = input.genesis || [];
  const { todayStart, weekStart } = chicagoWindows(now);

  const sourceIndex = new Map();
  for (const row of registry) {
    const key = sourceKey(row.source_table, row.source_record_id);
    if (key) sourceIndex.set(key, row);
  }

  const sendRegistryIds = new Set();
  const replyLogs = [];
  for (const log of outreach) {
    if (isSendAction(log.action)) sendRegistryIds.add(String(log.registry_id));
    if (isReplyAction(log.action)) replyLogs.push(log);
  }

  const records = {
    new_today: [],
    new_week: [],
    processed: [],
    outreach: [],
    replies: [],
  };

  function pushNew(rowWhen, item) {
    if (inWindow(rowWhen, weekStart)) records.new_week.push(item);
    if (inWindow(rowWhen, todayStart)) records.new_today.push(item);
  }

  for (const row of registry) {
    pushNew(row.created_at, registryRecord(row));
    if (row.status && row.status !== 'claimed') records.processed.push(registryRecord(row));
  }

  function pushUpstream(table, row, title, extra) {
    if (sourceIndex.has(sourceKey(table, row.id))) return;
    const item = record({
      id: `${table}:${row.id}`,
      title,
      detail: [place(row.city, row.state), extra].filter(Boolean).join(' · '),
      when: row.created_at || null,
      href: '/dashboard/radar',
    });
    pushNew(row.created_at, item);
    return item;
  }

  for (const row of trace) {
    const item = pushUpstream('trace_prospects', row, row.business_name, registryLabel(row.lifecycle_state));
    const state = String(row.lifecycle_state || '').trim().toLowerCase();
    if (item && !FRESH_TRACE.has(state)) records.processed.push(item);
  }
  for (const row of scout) {
    const item = pushUpstream('scout_candidates', row, row.business_name, row.processed_at ? 'Processed' : '');
    if (item && row.processed_at) records.processed.push(item);
  }
  for (const row of genesis) {
    const item = pushUpstream('genesis_leads', row, row.business_name, row.stage ? registryLabel(row.stage) : '');
    if (item && String(row.stage || '').toLowerCase() === 'done') records.processed.push(item);
  }

  const sent = new Set();
  function addSent(key, item) {
    if (!key || sent.has(key)) return;
    sent.add(key);
    records.outreach.push(item);
  }

  for (const row of registry) {
    if (CONTACTED.has(row.status) || sendRegistryIds.has(String(row.id))) {
      addSent(`registry:${row.id}`, registryRecord(row));
    }
  }
  for (const row of prospects) {
    if (row.loaded !== true) continue;
    const registered = sourceIndex.get(sourceKey('pipeline_prospects', row.id));
    if (registered) addSent(`registry:${registered.id}`, registryRecord(registered));
    else {
      addSent(`pipeline_prospects:${row.id}`, record({
        id: `pipeline_prospects:${row.id}`,
        title: row.business_name,
        detail: [place(row.city, null), 'Loaded to send'].filter(Boolean).join(' · '),
        when: row.created_at || null,
        href: '/dashboard/radar?tab=brands',
      }));
    }
  }
  for (const row of trace) {
    if (!row.smartlead_loaded_at) continue;
    const registered = sourceIndex.get(sourceKey('trace_prospects', row.id));
    if (registered) addSent(`registry:${registered.id}`, registryRecord(registered));
    else {
      addSent(`trace_prospects:${row.id}`, record({
        id: `trace_prospects:${row.id}`,
        title: row.business_name,
        detail: 'Loaded to send',
        when: row.smartlead_loaded_at,
        href: '/dashboard/radar',
      }));
    }
  }
  for (const row of genesis) {
    if (!row.smartlead_loaded_at) continue;
    const registered = sourceIndex.get(sourceKey('genesis_leads', row.id));
    if (registered) addSent(`registry:${registered.id}`, registryRecord(registered));
    else {
      addSent(`genesis_leads:${row.id}`, record({
        id: `genesis_leads:${row.id}`,
        title: row.business_name,
        detail: 'Loaded to send',
        when: row.smartlead_loaded_at,
        href: '/dashboard/radar',
      }));
    }
  }

  const repliedRegistry = new Set(registry.filter(row => row.status === 'replied').map(row => String(row.id)));
  for (const row of registry) {
    if (row.status === 'replied') records.replies.push(registryRecord(row));
  }
  for (const row of replies) {
    records.replies.push(record({
      id: `pipeline_replies:${row.id}`,
      title: row.business_name,
      detail: [place(row.city, null), row.classification ? registryLabel(row.classification) : ''].filter(Boolean).join(' · '),
      when: row.replied_at || null,
      href: '/dashboard/radar?tab=replies',
    }));
  }
  for (const log of replyLogs) {
    if (repliedRegistry.has(String(log.registry_id))) continue;
    const registered = registry.find(row => String(row.id) === String(log.registry_id));
    records.replies.push(registered
      ? { ...registryRecord(registered), id: `outreach:${log.id}`, when: log.created_at || registered.created_at || null }
      : record({
        id: `outreach:${log.id}`,
        title: 'Reply logged',
        detail: registryLabel(log.action),
        when: log.created_at || null,
        href: '/dashboard/radar?tab=registry',
      }));
  }

  for (const key of Object.keys(records)) records[key].sort(byWhen);

  const metrics = {
    new_today: records.new_today.length,
    new_week: records.new_week.length,
    processed: records.processed.length,
    outreach: records.outreach.length,
    replies: records.replies.length,
  };

  return {
    connected: true,
    reason: '',
    metrics,
    records,
    warning: input.warning || '',
  };
}

export function summarizeKanso(input = {}, now = new Date()) {
  const candidates = input.candidates || [];
  if (!candidates.length) return disconnectedPulse();
  const { todayStart, weekStart } = chicagoWindows(now);
  const progressed = new Set((input.progression || []).map(row => String(row.candidate_id)));
  const records = { new_today: [], new_week: [], processed: [], outreach: [], replies: [] };

  for (const row of candidates) {
    const active = row.status === 'active';
    const item = record({
      id: `candidate:${row.id}`,
      title: row.full_name || 'Untitled',
      detail: [place(row.city, row.state), row.status ? registryLabel(row.status) : ''].filter(Boolean).join(' · '),
      when: row.created_at || null,
      href: '',
    });
    if (active && inWindow(row.created_at, weekStart)) records.new_week.push(item);
    if (active && inWindow(row.created_at, todayStart)) records.new_today.push(item);
    if (progressed.has(String(row.id)) || row.status === 'merged') records.processed.push(item);
  }
  for (const row of input.engagements || []) {
    records.outreach.push(record({
      id: `engagement:${row.id}`,
      title: registryLabel(row.kind),
      detail: row.status ? registryLabel(row.status) : '',
      when: row.completed_at || row.scheduled_for || null,
      href: '',
    }));
  }
  for (const row of input.conversations || []) {
    records.replies.push(record({
      id: `conversation:${row.id}`,
      title: registryLabel(row.channel),
      detail: 'Conversation',
      when: row.last_message_at || row.started_at || null,
      href: '',
    }));
  }
  for (const key of Object.keys(records)) records[key].sort(byWhen);
  return {
    connected: true,
    reason: '',
    metrics: {
      new_today: records.new_today.length,
      new_week: records.new_week.length,
      processed: records.processed.length,
      outreach: records.outreach.length,
      replies: records.replies.length,
    },
    records,
    warning: '',
  };
}

export const DRILL_PAGE_SIZE = 40;

export function sliceRecords(records, page) {
  const list = records || [];
  const pages = Math.max(1, Math.ceil(list.length / DRILL_PAGE_SIZE) || 1);
  const safe = Math.min(Math.max(0, Number(page) || 0), pages - 1);
  const start = safe * DRILL_PAGE_SIZE;
  return {
    records: list.slice(start, start + DRILL_PAGE_SIZE),
    total: list.length,
    page: safe,
    pages,
  };
}

async function readPages(db, table, columns, order) {
  const rows = [];
  const size = 1000;
  for (let page = 0; page < 8; page += 1) {
    const from = page * size;
    let query = db.from(table).select(columns);
    if (order) query = query.order(order, { ascending: false });
    const { data, error } = await query.range(from, from + size - 1);
    if (error) {
      if (isMissingRelation(error)) return { rows: [], missing: true, capped: false };
      throw error;
    }
    const batch = data || [];
    rows.push(...batch);
    if (batch.length < size) return { rows, missing: false, capped: false };
  }
  return { rows, missing: false, capped: true };
}

export async function loadRadar(db, now = new Date()) {
  const [registry, outreach, prospects, replies, trace, scout, genesis] = await Promise.all([
    readPages(db, 'radar_registry', 'id,brand_name,city,state,status,created_at,source_table,source_record_id', 'created_at'),
    readPages(db, 'radar_outreach_log', 'id,registry_id,action,created_at', 'created_at'),
    readPages(db, 'pipeline_prospects', 'id,business_name,city,loaded,created_at', 'created_at'),
    readPages(db, 'pipeline_replies', 'id,business_name,city,classification,replied_at', 'replied_at'),
    readPages(db, 'trace_prospects', 'id,business_name,city,state,lifecycle_state,created_at,smartlead_loaded_at', 'created_at'),
    readPages(db, 'scout_candidates', 'id,business_name,city,state,created_at,processed_at', 'created_at'),
    readPages(db, 'genesis_leads', 'id,business_name,city,state,stage,created_at,smartlead_loaded_at', 'created_at'),
  ]);
  const capped = [registry, outreach, prospects, replies, trace, scout, genesis].some(page => page.capped);
  const missing = [registry, outreach, prospects, replies, trace, scout, genesis].filter(page => page.missing).length;
  return summarizeRadar({
    registry: registry.rows,
    outreach: outreach.rows,
    prospects: prospects.rows,
    replies: replies.rows,
    trace: trace.rows,
    scout: scout.rows,
    genesis: genesis.rows,
    warning: capped ? 'Showing the newest 8,000 rows from a source.' : (missing ? 'A source table was not available and was skipped.' : ''),
  }, now);
}

function kanso(db) {
  return typeof db.schema === 'function' ? db.schema('kanso') : db;
}

export function kansoUnreadable(error) {
  if (!error) return false;
  if (isMissingRelation(error)) return true;
  const code = String(error.code || '');
  if (code === '42501' || code === 'PGRST106' || code === '3F000') return true;
  const message = `${error.message || ''} ${error.details || ''}`;
  return /permission denied|invalid schema|schema must be one of/i.test(message);
}

export async function loadKanso(db, now = new Date()) {
  const client = kanso(db);
  const { count, error } = await client.from('candidate').select('id', { count: 'exact', head: true });
  if (error) {
    if (kansoUnreadable(error)) return disconnectedPulse();
    throw error;
  }
  if (!count) return disconnectedPulse();
  const [candidates, progression, engagements, conversations] = await Promise.all([
    readPages(client, 'candidate', 'id,status,full_name,city,state,created_at', 'created_at'),
    readPages(client, 'progression_event', 'id,candidate_id,stage,achieved_at', 'achieved_at'),
    readPages(client, 'engagement_event', 'id,kind,status,scheduled_for,completed_at', 'completed_at'),
    readPages(client, 'conversation', 'id,channel,started_at,last_message_at', 'last_message_at'),
  ]);
  return summarizeKanso({
    candidates: candidates.rows,
    progression: progression.rows,
    engagements: engagements.rows,
    conversations: conversations.rows,
  }, now);
}

export async function loadDisconnected() {
  return disconnectedPulse();
}

const LOADERS = {
  radar: loadRadar,
  kanso: loadKanso,
  deal_flow: loadDisconnected,
  wendbury: loadDisconnected,
};

export function publicBusiness(business, pulse) {
  return {
    key: business.key,
    name: business.name,
    line: business.line,
    connected: Boolean(pulse.connected),
    reason: pulse.connected ? '' : (pulse.reason || 'No data connected yet'),
    metrics: pulse.connected ? pulse.metrics : null,
    warning: pulse.warning || '',
  };
}

export async function loadBusinesses(db, now = new Date()) {
  return Promise.all(BUSINESS_DEFS.map(async business => {
    try {
      const pulse = await LOADERS[business.key](db, now);
      return publicBusiness(business, pulse);
    } catch (error) {
      console.error('hub pulse', business.key, error?.code || error?.message);
      return publicBusiness(business, disconnectedPulse('Could not be read'));
    }
  }));
}

export async function loadDrill(db, businessKey, metricKey, page, now = new Date()) {
  const business = businessByKey(businessKey);
  const metric = metricByKey(metricKey);
  if (!business || !METRIC_KEYS.has(metricKey)) return null;
  const pulse = await LOADERS[business.key](db, now);
  const sliced = sliceRecords(pulse.records?.[metricKey], page);
  return {
    business: publicBusiness(business, pulse),
    metric: { key: metric.key, label: metric.label },
    ...sliced,
  };
}
