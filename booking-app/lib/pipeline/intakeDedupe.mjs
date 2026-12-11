import { brandKey } from './ownerNames.mjs';
import { classifyIntakeDuplicate } from './smartleadGate.mjs';

function failed(table, error) {
  const wrapped = new Error(error?.message || `Could not read ${table}`);
  wrapped.code = error?.code;
  wrapped.details = error?.details;
  return wrapped;
}

async function rows(db, table, columns, apply) {
  let query = db.from(table).select(columns).limit(20);
  query = apply(query);
  const { data, error } = await query;
  if (error) throw failed(table, error);
  return data || [];
}

function unique(list) {
  const seen = new Set();
  return list.filter(row => {
    if (!row?.id || seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
}

export async function findIntakeDuplicate(db, payload) {
  const domain = payload.domain || null;
  const email = payload.email || null;
  const key = brandKey(payload.business_name);
  const cityKey = String(payload.city || '').toLowerCase().trim();
  const franchiseColumns = 'id, brand, brand_key, domain, override_reason, overridden_at';
  const leadColumns = 'id, external_id, business_name, brand_key, city_key, domain, email, status, hold_reason, dry_run';
  const prospectColumns = 'id, business_name, domain, email, loaded, smartlead_status';
  const [byDomain, byBrand, leadsByDomain, leadsByEmail, leadsByBrand, prospectsByDomain, prospectsByEmail] = await Promise.all([
    domain ? rows(db, 'franchise_brands', franchiseColumns, query => query.ilike('domain', domain)) : [],
    key ? rows(db, 'franchise_brands', franchiseColumns, query => query.eq('brand_key', key)) : [],
    domain ? rows(db, 'genesis_leads', leadColumns, query => query.ilike('domain', domain)) : [],
    email ? rows(db, 'genesis_leads', leadColumns, query => query.ilike('email', email)) : [],
    key ? rows(db, 'genesis_leads', leadColumns, query => query.eq('brand_key', key).eq('city_key', cityKey)) : [],
    domain ? rows(db, 'pipeline_prospects', prospectColumns, query => query.ilike('domain', domain)) : [],
    email ? rows(db, 'pipeline_prospects', prospectColumns, query => query.ilike('email', email)) : [],
  ]);
  return classifyIntakeDuplicate(payload, {
    franchises: unique([...byDomain, ...byBrand]),
    leads: unique([...leadsByDomain, ...leadsByEmail, ...leadsByBrand]),
    prospects: unique([...prospectsByDomain, ...prospectsByEmail]),
  });
}
