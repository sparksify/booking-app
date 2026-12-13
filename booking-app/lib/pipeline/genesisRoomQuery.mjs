/**
 * Read-only Supabase loads for the Franchise Genesis data room.
 * Missing tables and missing sort columns become empty sections, not a crashed page.
 */

import { buildGenesisRoom, isMissingRelation, missingColumnName } from './genesisRoom.mjs';

const PAGE = 1000;
const LIMIT = 2000;

const TABLES = [
  { key: 'leads', table: 'genesis_leads', order: 'updated_at', label: 'Genesis leads' },
  { key: 'intake', table: 'genesis_intake', order: 'updated_at', label: 'Intake queue' },
  { key: 'prospects', table: 'pipeline_prospects', order: 'created_at', label: 'Historical prospects' },
  { key: 'replies', table: 'pipeline_replies', order: 'replied_at', label: 'Replies' },
  { key: 'franchises', table: 'pipeline_franchises', order: 'detected_at', label: 'Excluded franchises' },
  { key: 'catalog', table: 'franchise_brands', order: 'found_at', label: 'Franchise catalog' },
];

function readError(error) {
  const wrapped = new Error(error?.message || 'Read failed');
  wrapped.code = error?.code;
  wrapped.details = error?.details;
  return wrapped;
}

async function pageThrough(db, table, order, limit) {
  const rows = [];
  for (let from = 0; from < limit; from += PAGE) {
    const to = Math.min(limit, from + PAGE) - 1;
    let query = db.from(table).select('*');
    if (order) query = query.order(order, { ascending: false });
    const { data, error } = await query.range(from, to);
    if (error) throw readError(error);
    const batch = data || [];
    rows.push(...batch);
    if (batch.length < (to - from + 1)) break;
  }
  return rows;
}

export async function readTable(db, table, { order = null, limit = LIMIT, label = table } = {}) {
  const warnings = [];
  try {
    const rows = await pageThrough(db, table, order, limit);
    if (rows.length >= limit) warnings.push(`${label} is showing the first ${limit} rows`);
    return { rows, warnings };
  } catch (error) {
    if (isMissingRelation(error)) {
      warnings.push(`${label} is not available`);
      return { rows: [], warnings };
    }
    const missing = missingColumnName(error?.message || '');
    if (order && missing === order) {
      warnings.push(`${label} has no ${order} column; loaded without that sort`);
      try {
        const rows = await pageThrough(db, table, null, limit);
        if (rows.length >= limit) warnings.push(`${label} is showing the first ${limit} rows`);
        return { rows, warnings };
      } catch (again) {
        if (isMissingRelation(again)) {
          warnings.push(`${label} is not available`);
          return { rows: [], warnings };
        }
      }
    }
    warnings.push(`${label} could not be read`);
    return { rows: [], warnings };
  }
}

export async function readGenesisRoom(db, now = new Date().toISOString()) {
  const loaded = await Promise.all(TABLES.map(spec => readTable(db, spec.table, spec)));
  const input = { warnings: [], generatedAt: now };
  TABLES.forEach((spec, index) => {
    input[spec.key] = loaded[index].rows;
    input.warnings.push(...loaded[index].warnings);
  });
  return buildGenesisRoom(input);
}
