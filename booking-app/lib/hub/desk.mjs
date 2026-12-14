/**
 * Needs Steve and business health.
 * Callers pass the service-role client. Both tables are locked to that role.
 */

import { isMissingRelation } from '../pipeline/genesisRoom.mjs';
import { BUSINESS_DEFS, loadBusinesses } from './pulse.mjs';

const NEED_COLUMNS = 'id,title,detail,business,status,due_at,link,created_at,updated_at,done_at';
const HEALTH_COLUMNS = 'business,status,reason,updated_at';

export function safeHref(value) {
  const raw = String(value || '').trim();
  if (!raw || raw.length > 2000) return '';
  if (raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\')) return raw;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return url.href;
  } catch {
    return '';
  }
}

export function presentNeed(row) {
  return {
    id: String(row.id),
    title: String(row.title || ''),
    detail: String(row.detail || ''),
    business: String(row.business || ''),
    status: row.status === 'done' ? 'done' : 'open',
    dueAt: row.due_at || null,
    href: safeHref(row.link),
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
    doneAt: row.done_at || null,
  };
}

export function presentHealth(rows) {
  const byBusiness = new Map((rows || []).map(row => [row.business, row]));
  return BUSINESS_DEFS.map(business => {
    const row = byBusiness.get(business.key);
    const status = row && ['green', 'yellow', 'red'].includes(row.status) ? row.status : '';
    return {
      business: business.key,
      name: business.name,
      status,
      reason: status ? String(row.reason || '') : '',
      updatedAt: status ? (row.updated_at || null) : null,
    };
  });
}

export function parseStatusUpdate(id, status) {
  if (status !== 'open' && status !== 'done') {
    const error = new Error('Status must be open or done');
    error.code = 'BAD_INPUT';
    throw error;
  }
  const key = String(id ?? '').trim();
  if (!/^[1-9]\d{0,17}$/.test(key)) {
    const error = new Error('Unknown item');
    error.code = 'BAD_INPUT';
    throw error;
  }
  return { id: key, status };
}

export async function loadNeedsSteve(db) {
  const { data, error } = await db
    .from('needs_steve')
    .select(NEED_COLUMNS)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) {
    if (isMissingRelation(error)) return { state: 'missing', items: [] };
    throw error;
  }
  return { state: 'ready', items: (data || []).map(presentNeed) };
}

export async function loadHealth(db) {
  const { data, error } = await db
    .from('business_health')
    .select(HEALTH_COLUMNS);
  if (error) {
    if (isMissingRelation(error)) return { state: 'missing', rows: presentHealth([]) };
    throw error;
  }
  return { state: 'ready', rows: presentHealth(data || []) };
}

export async function setNeedsSteveStatus(db, id, status) {
  const parsed = parseStatusUpdate(id, status);
  const patch = {
    status: parsed.status,
    done_at: parsed.status === 'done' ? new Date().toISOString() : null,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await db
    .from('needs_steve')
    .update(patch)
    .eq('id', parsed.id)
    .select(NEED_COLUMNS)
    .maybeSingle();
  if (error) throw error;
  return data ? presentNeed(data) : null;
}

export async function loadHub(db, now = new Date()) {
  const [businesses, needs, health] = await Promise.all([
    loadBusinesses(db, now),
    loadNeedsSteve(db).catch(error => {
      console.error('needs_steve', error?.code || error?.message);
      return { state: 'error', items: [] };
    }),
    loadHealth(db).catch(error => {
      console.error('business_health', error?.code || error?.message);
      return { state: 'error', rows: presentHealth([]) };
    }),
  ]);
  return { businesses, needs, health };
}
