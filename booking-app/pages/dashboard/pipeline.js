import { useState, useCallback, useEffect, useRef } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { guardDashboardPage } from '@/lib/pageAccess';
import { visibleNav } from '@/lib/nav';
import BrandLogo from '@/components/BrandLogo';
import SidebarUser from '@/components/SidebarUser';
import GenesisIntake from '@/components/GenesisIntake';
import { METROS, SCOUT_COST, PER_BUSINESS_COST, EST_CITY_COST } from '@/lib/metros';

// ── Shared pipeline helpers (used by both the single run and the metro sweep) ──

async function callStage(endpoint, body) {
  const r = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) { const err = await r.json().catch(() => ({ error: r.statusText })); throw new Error(err.error || r.statusText); }
  return r.json();
}

// Flatten a completed run into per-prospect rows so replies can be attributed
// back to city / email source / variant. Mirrors the DataTable status logic.
function buildProspectRows(results, city, industry) {
  const enriched = results.enrich?.results || [];
  const outreach = results.outreach?.results || [];
  const variantLabels = (results.outreach?.variant_labels || []).join(', ') || null;
  const outreachMap = {};
  outreach.forEach(b => { outreachMap[b.email || b.business_name] = b; });
  return enriched.map(b => {
    const out = outreachMap[b.email || b.business_name] || {};
    let status;
    if (out.outreach_status) status = out.outreach_status;
    else if (b.hold_reason === 'catch_all') status = 'held_catch_all';
    else if (b.hold_reason === 'duplicate_owner') status = 'held_duplicate_owner';
    else if (b.enriched) status = 'enriched_not_loaded';
    else status = 'no_email';
    return {
      business_name: b.business_name, city: b.city || city, industry: b.industry || industry,
      owner_name: b.email_owner || b.owner_name, email: b.email, domain: b.domain, website: b.website,
      email_source: b.email_source, verification: b.verification, phone: b.phone,
      variant_labels: status === 'loaded' ? variantLabels : null,
      rating: b.rating, review_count: b.review_count,
      franchise_score: b.franchise_score, ownership_score: b.ownership_score, total_score: b.total_score,
      ownership_candidate: b.ownership_candidate, signals: b.signals, enriched: b.enriched,
      outreach_status: status,
    };
  });
}

async function postRun(results, city, industry) {
  const prospects = buildProspectRows(results, city, industry);
  const loadedCount = prospects.filter(p => p.outreach_status === 'loaded').length;
  const ownershipCount = prospects.filter(p => p.ownership_candidate).length;
  const r = await fetch('/api/pipeline/runs', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      city, industry,
      found: results.scout?.count ?? 0,
      enriched_count: results.enrich?.enriched_count ?? 0,
      enrichment_rate: results.enrich?.hit_rate ?? 0,
      loaded: loadedCount, ownership_candidates: ownershipCount,
      prospects,
    }),
  });
  return r.json().catch(() => ({}));
}

export async function getServerSideProps(context) {
  const gate = await guardDashboardPage(context, '/dashboard/pipeline');
  if (gate.redirect) return gate;
  return { props: { perms: gate.perms, platformLogo: gate.logo, navOrder: gate.navOrder } };
}

const INDUSTRIES = [
  'Food & Beverage','Health & Wellness','Fitness','Beauty & Personal Care',
  'Pet Services','Auto Services','Home Services','Senior Care',
  'Cleaning Services',"Children's Education",'Real Estate Services','Marketing & Media',
];

const STAGE_LABELS = {
  idle:     { text: 'Ready',          color: '#94A3B8' },
  scout:    { text: 'Scouting...',    color: '#F59E0B' },
  filter:   { text: 'Filtering...',   color: '#F59E0B' },
  discover: { text: 'Discovering...', color: '#F59E0B' },
  enrich:   { text: 'Enriching...',   color: '#F59E0B' },
  outreach: { text: 'Loading...',     color: '#F59E0B' },
  done:     { text: 'Complete',       color: '#16A34A' },
  error:    { text: 'Error',          color: '#DC2626' },
};

const SOURCE_LABELS = {
  website_email:       'Website',
  anymail_person:      'Anymail',
  anymail_company:     'Anymail Co',
  enrow:               'Enrow',
  prospeo:             'Prospeo',
  fullenrich:          'FullEnrich',
  fullenrich_personal: 'FullEnrich (personal)',
  cross_domain_owner:  'Cross-domain',
  not_found:           '—',
};

function verifyChip(v) {
  switch (v) {
    case 'ok':
    case 'skipped_verified_source':
      return { label: 'Verified', color: '#16A34A', bg: '#DCFCE7' };
    case 'catch_all':
      return { label: 'Catch-all', color: '#F59E0B', bg: '#FEF3C7' };
    case 'unchecked':
      return { label: 'Unchecked', color: '#64748B', bg: '#F1F5F9' };
    default:
      return { label: v || '—', color: '#94A3B8', bg: '#F1F5F9' };
  }
}

function SideIcon({ name }) {
  const p = { width: 17, height: 17, fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round', viewBox: '0 0 24 24', style: { display: 'block' } };
  if (name === 'dashboard') return <svg {...p}><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>;
  if (name === 'ads')       return <svg {...p}><path d="M3 11l18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>;
  if (name === 'leads')     return <svg {...p}><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>;
  if (name === 'clients')   return <svg {...p}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>;
  if (name === 'meetings')  return <svg {...p}><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>;
  if (name === 'pipeline')  return <svg {...p}><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.22 4.22l2.12 2.12M17.66 17.66l2.12 2.12M2 12h3M19 12h3M4.22 19.78l2.12-2.12M17.66 6.34l2.12-2.12"/></svg>;
  if (name === 'nurture')   return <svg {...p}><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>;
  if (name === 'settings')  return <svg {...p}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>;
  if (name === 'inbox')     return <svg {...p}><rect x="3" y="5" width="18" height="14" rx="2"/><polyline points="3 7 12 13 21 7"/></svg>;
  if (name === 'cq')        return <svg {...p}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>;
  return null;
}

function Avatar({ name, size = 38 }) {
  const initials = name ? name.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase() : '?';
  const colors = ['#0057FF','#7C3AED','#16A34A','#EA580C','#0891B2','#DC2626'];
  const color = colors[initials.charCodeAt(0) % colors.length];
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', background: color, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.35, fontWeight: 700, flexShrink: 0 }}>
      {initials}
    </div>
  );
}

function Badge({ children, color, bg, border }) {
  return (
    <span style={{ fontSize: 10, fontWeight: 700, color, background: bg, border: `1px solid ${border}`, borderRadius: 10, padding: '1px 7px', whiteSpace: 'nowrap' }}>
      {children}
    </span>
  );
}

function StatusChip({ status }) {
  const map = {
    'loaded':              { label: 'Loaded',     color: '#16A34A', bg: '#DCFCE7' },
    'skipped_duplicate':   { label: 'Duplicate',  color: '#F59E0B', bg: '#FEF3C7' },
    'skipped_no_email':    { label: 'No Email',   color: '#94A3B8', bg: '#F1F5F9' },
    'no_email':            { label: 'No Email',   color: '#94A3B8', bg: '#F1F5F9' },
    'held_catch_all':      { label: 'Held',       color: '#F59E0B', bg: '#FEF3C7' },
    'held_duplicate_owner':{ label: 'Held',       color: '#7C3AED', bg: '#F3E8FF' },
    'enriched_not_loaded': { label: 'Not Loaded', color: '#64748B', bg: '#F8FAFC' },
    'failed_smartlead':    { label: 'Failed',     color: '#DC2626', bg: '#FEE2E2' },
  };
  const m = map[status] || { label: status || '—', color: '#94A3B8', bg: '#F1F5F9' };
  return <span style={{ fontSize: 11, fontWeight: 700, color: m.color, background: m.bg, borderRadius: 10, padding: '1px 7px' }}>{m.label}</span>;
}

function csvVal(v) {
  return '"' + String(v ?? '').replace(/"/g, '""') + '"';
}

function exportCSV(rows, filename, headers, rowFn) {
  const csv = [headers.join(','), ...rows.map(rowFn)].join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function ProspectCard({ biz }) {
  const [expanded, setExpanded]    = useState(false);
  const [phone, setPhone]          = useState(biz.phone || null);
  const [findingPhone, setFinding] = useState(false);
  const [phoneError, setPhoneError]= useState(null);

  async function findMobile() {
    if (!biz.email_owner || !biz.domain) return;
    setFinding(true);
    setPhoneError(null);
    try {
      const r = await fetch('/api/pipeline/find-mobile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ owner_name: biz.email_owner, domain: biz.domain, business_name: biz.business_name }),
      });
      const d = await r.json();
      if (d.phone) setPhone(d.phone);
      else setPhoneError('Not found');
    } catch (e) {
      setPhoneError('Error');
    }
    setFinding(false);
  }

  const statusColor  = biz.outreach_status === 'loaded' ? '#16A34A' : biz.outreach_status === 'skipped_duplicate' ? '#F59E0B' : '#94A3B8';
  const statusBg     = biz.outreach_status === 'loaded' ? '#DCFCE7' : biz.outreach_status === 'skipped_duplicate' ? '#FEF3C7' : '#F1F5F9';
  const statusBorder = biz.outreach_status === 'loaded' ? '#BBF7D0' : biz.outreach_status === 'skipped_duplicate' ? '#FDE68A' : '#E2E8F0';
  const statusLabel  = biz.outreach_status === 'loaded' ? 'Loaded' : biz.outreach_status === 'skipped_duplicate' ? 'Duplicate' : biz.outreach_status === 'skipped_no_email' ? 'No Email' : biz.outreach_status || 'Pending';

  const vc = verifyChip(biz.verification);

  return (
    <div style={cs.card}>
      <div style={cs.cardMain}>
        <Avatar name={biz.email_owner || biz.business_name} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#0F172A', marginBottom: 1 }}>{biz.business_name}</div>
          {biz.email_owner && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
              <span style={{ fontSize: 13, color: '#475569' }}>{biz.email_owner}</span>
              <Badge color="#0057FF" bg="#EFF6FF" border="#BFDBFE">✓ Validated</Badge>
            </div>
          )}
          {biz.email && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, color: '#64748B' }}>{biz.email}</span>
              <Badge color={vc.color} bg={vc.bg} border={vc.bg}>{vc.label}</Badge>
              <span style={{ fontSize: 10, color: '#94A3B8' }}>· {SOURCE_LABELS[biz.email_source] || biz.email_source}</span>
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
            {phone ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <span style={{ fontSize: 11, color: '#0057FF' }}>☎</span>
                <span style={{ fontSize: 12, color: '#64748B' }}>{phone}</span>
              </div>
            ) : biz.email_owner && biz.domain ? (
              <button
                onClick={findMobile}
                disabled={findingPhone}
                style={{ display: 'flex', alignItems: 'center', gap: 5, background: 'none', border: '1px solid #E2E8F0', borderRadius: 5, padding: '2px 8px', fontSize: 11, color: findingPhone ? '#94A3B8' : '#0057FF', cursor: findingPhone ? 'not-allowed' : 'pointer', fontFamily: 'inherit' }}
              >
                {findingPhone
                  ? <><span style={{ width: 9, height: 9, border: '1.5px solid #CBD5E1', borderTopColor: '#0057FF', borderRadius: '50%', display: 'inline-block', animation: 'spin .8s linear infinite' }} />Finding mobile...</>
                  : <>☎ Find Mobile</>
                }
              </button>
            ) : null}
            {phoneError && <span style={{ fontSize: 11, color: '#94A3B8' }}>{phoneError}</span>}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6, flexShrink: 0 }}>
          <Badge color={statusColor} bg={statusBg} border={statusBorder}>{statusLabel}</Badge>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            {biz.rating && <span style={{ fontSize: 12, color: '#F59E0B', fontWeight: 700 }}>★ {biz.rating}</span>}
            {biz.review_count && <span style={{ fontSize: 12, color: '#64748B' }}>{biz.review_count} reviews</span>}
          </div>
          {biz.sequence && (
            <button onClick={() => setExpanded(e => !e)} style={{ fontSize: 11, color: '#0057FF', background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontFamily: 'inherit' }}>
              {expanded ? '▲ Hide emails' : '▼ View emails'}
            </button>
          )}
        </div>
      </div>
      {biz.signal && <div style={cs.signal}>"{biz.signal}"</div>}
      {expanded && biz.sequence && (
        <div style={cs.emails}>
          {[{ label: 'Email 1', data: biz.sequence.email1 }, { label: 'Email 2 — day 4', data: biz.sequence.email2 }].map(({ label, data }) => (
            <div key={label} style={cs.emailBlock}>
              <div style={cs.emailLabel}>{label}</div>
              <div style={cs.emailSubject}>{data.subject}</div>
              <div style={cs.emailBody}>{data.body}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const cs = {
  card:        { background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 10, marginBottom: 8, overflow: 'hidden', boxShadow: '0 1px 3px rgba(15,23,42,.04)' },
  cardMain:    { display: 'flex', alignItems: 'flex-start', gap: 14, padding: '14px 18px' },
  signal:      { fontSize: 12, color: '#64748B', fontStyle: 'italic', background: '#F8FAFC', borderTop: '1px solid #F1F5F9', padding: '8px 18px' },
  emails:      { borderTop: '1px solid #F1F5F9', padding: '14px 18px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 },
  emailBlock:  { background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 8, padding: '12px 14px' },
  emailLabel:  { fontSize: 10, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 4 },
  emailSubject:{ fontSize: 12, fontWeight: 600, color: '#0F172A', marginBottom: 6 },
  emailBody:   { fontSize: 12, color: '#475569', lineHeight: 1.7, whiteSpace: 'pre-wrap' },
};

function DataTable({ allResults }) {
  if (!allResults) return null;

  const enriched   = allResults.enrich?.results || [];
  const outreach   = allResults.outreach?.results || [];
  const franchises = allResults.filter?.filtered_businesses || [];

  const outreachMap = {};
  outreach.forEach(b => { outreachMap[b.email || b.business_name] = b; });

  const enrichRows = enriched.map(b => {
    const out = outreachMap[b.email || b.business_name] || {};
    let status;
    if (out.outreach_status) status = out.outreach_status;
    else if (b.hold_reason === 'catch_all') status = 'held_catch_all';
    else if (b.hold_reason === 'duplicate_owner') status = 'held_duplicate_owner';
    else if (b.enriched) status = 'enriched_not_loaded';
    else status = 'no_email';
    return { ...b, outreach_status: status };
  });

  const PROSPECT_HEADERS  = ['Business','Owner','Email','Verification','Phone','Rating','Reviews','Source','Status'];
  const FRANCHISE_HEADERS = ['Business','City','Industry','Website','Phone','Rating','Reviews','Detected As'];

  function prospectRow(b) {
    return [b.business_name, b.email_owner || b.owner_name, b.email, b.verification, b.phone, b.rating, b.review_count, SOURCE_LABELS[b.email_source] || b.email_source, b.outreach_status].map(csvVal).join(',');
  }

  function franchiseRow(b) {
    return [b.business_name, b.city, b.industry, b.website, b.phone, b.rating, b.review_count, b.franchise_check].map(csvVal).join(',');
  }

  function ExportBtn({ onClick }) {
    return (
      <button onClick={onClick} style={{ fontSize: 11, color: '#0057FF', background: 'none', border: '1px solid #BFDBFE', borderRadius: 5, padding: '3px 10px', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 600 }}>
        ↓ Export CSV
      </button>
    );
  }

  function SectionHeader({ title, count, color, bg, onExport, note }) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ width: 8, height: 8, borderRadius: '50%', background: color }} />
          <span style={{ fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.07em' }}>{title}</span>
          <span style={{ fontSize: 11, background: bg, color, borderRadius: 10, padding: '1px 7px', fontWeight: 700 }}>{count}</span>
          {note && <span style={{ fontSize: 11, color: '#94A3B8' }}>{note}</span>}
        </div>
        <ExportBtn onClick={onExport} />
      </div>
    );
  }

  function ProspectTable({ rows }) {
    return (
      <div style={{ overflowX: 'auto' }}>
        <table style={ts.table}>
          <thead>
            <tr>{PROSPECT_HEADERS.map(c => <th key={c} style={ts.th}>{c}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((b, i) => {
              const vc = verifyChip(b.verification);
              return (
                <tr key={i} style={{ background: i % 2 ? '#fff' : '#FAFBFD' }}>
                  <td style={ts.td}><span style={{ fontWeight: 600, color: '#0F172A' }}>{b.business_name}</span></td>
                  <td style={ts.td}>{b.email_owner || b.owner_name || '—'}</td>
                  <td style={ts.td}>{b.email || '—'}</td>
                  <td style={ts.td}>{b.email ? <span style={{ fontSize: 11, fontWeight: 700, color: vc.color, background: vc.bg, borderRadius: 10, padding: '1px 7px' }}>{vc.label}</span> : '—'}</td>
                  <td style={ts.td}>{b.phone || '—'}</td>
                  <td style={ts.td}>{b.rating ? `★ ${b.rating}` : '—'}</td>
                  <td style={ts.td}>{b.review_count || '—'}</td>
                  <td style={ts.td}>{SOURCE_LABELS[b.email_source] || b.email_source || '—'}</td>
                  <td style={ts.td}><StatusChip status={b.outreach_status} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  const loaded        = enrichRows.filter(b => b.outreach_status === 'loaded');
  const smartleadDupes= enrichRows.filter(b => b.outreach_status === 'skipped_duplicate');
  const heldCatchAll  = enrichRows.filter(b => b.outreach_status === 'held_catch_all');
  const heldDuplicate = enrichRows.filter(b => b.outreach_status === 'held_duplicate_owner');
  const notLoaded     = enrichRows.filter(b => b.outreach_status === 'enriched_not_loaded');
  const noEmail       = enrichRows.filter(b => b.outreach_status === 'no_email');

  const today = new Date().toISOString().slice(0, 10);

  function exportAll() {
    const ALL_HEADERS = ['Section','Business','City','Industry','Owner','Email','Verification','Phone','Rating','Reviews','Email Source','Status','Website'];
    const allRows = [
      ...enrichRows.map(b => ['prospect', b.business_name, b.city, b.industry, b.email_owner || b.owner_name, b.email, b.verification, b.phone, b.rating, b.review_count, b.email_source, b.outreach_status, b.website].map(csvVal).join(',')),
      ...franchises.map(b => ['franchise', b.business_name, b.city, b.industry, '', '', '', b.phone, b.rating, b.review_count, '', b.franchise_check, b.website].map(csvVal).join(',')),
    ];
    const csv  = [ALL_HEADERS.join(','), ...allRows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = 'full-run-' + today + '.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div style={{ marginTop: 32 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, paddingBottom: 10, borderBottom: '2px solid #E2E8F0' }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: '#0F172A' }}>Full Run Data</div>
        <button onClick={exportAll} style={{ fontSize: 12, fontWeight: 600, color: '#0057FF', background: '#EFF6FF', border: '1px solid #BFDBFE', borderRadius: 6, padding: '6px 16px', cursor: 'pointer', fontFamily: 'inherit' }}>
          ↓ Export All Data
        </button>
      </div>

      {loaded.length > 0 && (
        <div style={{ marginBottom: 24 }}>
          <SectionHeader title="Loaded to Smartlead" count={loaded.length} color="#16A34A" bg="#DCFCE7" onExport={() => exportCSV(loaded, 'loaded-' + today + '.csv', PROSPECT_HEADERS, prospectRow)} />
          <ProspectTable rows={loaded} />
        </div>
      )}

      {heldCatchAll.length > 0 && (
        <div style={{ marginBottom: 24 }}>
          <SectionHeader title="Held — Catch-All" count={heldCatchAll.length} color="#F59E0B" bg="#FEF3C7" note="email found but server accepts everything — risky to send, excluded from campaign" onExport={() => exportCSV(heldCatchAll, 'held-catch-all-' + today + '.csv', PROSPECT_HEADERS, prospectRow)} />
          <ProspectTable rows={heldCatchAll} />
        </div>
      )}

      {heldDuplicate.length > 0 && (
        <div style={{ marginBottom: 24 }}>
          <SectionHeader title="Held — Same Owner" count={heldDuplicate.length} color="#7C3AED" bg="#F3E8FF" note="same person already contacted via another business in this run" onExport={() => exportCSV(heldDuplicate, 'held-duplicate-' + today + '.csv', PROSPECT_HEADERS, prospectRow)} />
          <ProspectTable rows={heldDuplicate} />
        </div>
      )}

      {smartleadDupes.length > 0 && (
        <div style={{ marginBottom: 24 }}>
          <SectionHeader title="Skipped — Already in Smartlead" count={smartleadDupes.length} color="#F59E0B" bg="#FEF3C7" onExport={() => exportCSV(smartleadDupes, 'smartlead-dupes-' + today + '.csv', PROSPECT_HEADERS, prospectRow)} />
          <ProspectTable rows={smartleadDupes} />
        </div>
      )}

      {notLoaded.length > 0 && (
        <div style={{ marginBottom: 24 }}>
          <SectionHeader title="Email Found — Not Loaded" count={notLoaded.length} color="#64748B" bg="#F8FAFC" onExport={() => exportCSV(notLoaded, 'not-loaded-' + today + '.csv', PROSPECT_HEADERS, prospectRow)} />
          <ProspectTable rows={notLoaded} />
        </div>
      )}

      {noEmail.length > 0 && (
        <div style={{ marginBottom: 24 }}>
          <SectionHeader title="Email Not Found" count={noEmail.length} color="#94A3B8" bg="#F1F5F9" onExport={() => exportCSV(noEmail, 'no-email-' + today + '.csv', PROSPECT_HEADERS, prospectRow)} />
          <ProspectTable rows={noEmail} />
        </div>
      )}

      {franchises.length > 0 && (
        <div style={{ marginBottom: 24 }}>
          <SectionHeader title="Franchises Detected" count={franchises.length} color="#DC2626" bg="#FEE2E2" onExport={() => exportCSV(franchises, 'franchises-' + today + '.csv', FRANCHISE_HEADERS, franchiseRow)} />
          <div style={{ overflowX: 'auto' }}>
            <table style={ts.table}>
              <thead>
                <tr>{FRANCHISE_HEADERS.map(c => <th key={c} style={ts.th}>{c}</th>)}</tr>
              </thead>
              <tbody>
                {franchises.map((b, i) => (
                  <tr key={i} style={{ background: i % 2 ? '#fff' : '#FAFBFD' }}>
                    <td style={ts.td}><span style={{ fontWeight: 600, color: '#0F172A' }}>{b.business_name}</span></td>
                    <td style={ts.td}>{b.city}</td>
                    <td style={ts.td}>{b.industry}</td>
                    <td style={ts.td}>{b.website ? <a href={b.website} target="_blank" rel="noopener noreferrer" style={{ color: '#0057FF', fontSize: 12 }}>{b.domain || b.website}</a> : '—'}</td>
                    <td style={ts.td}>{b.phone || '—'}</td>
                    <td style={ts.td}>{b.rating ? `★ ${b.rating}` : '—'}</td>
                    <td style={ts.td}>{b.review_count || '—'}</td>
                    <td style={ts.td}><span style={{ fontSize: 11, color: '#DC2626', fontWeight: 600 }}>{b.franchise_check}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

const ts = {
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 12 },
  th:    { fontSize: 10, fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.05em', padding: '8px 12px', background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', textAlign: 'left', whiteSpace: 'nowrap' },
  td:    { padding: '10px 12px', borderBottom: '1px solid #F1F5F9', color: '#475569', verticalAlign: 'middle' },
};

const CLASSIFICATION = {
  INTERESTED:     { label: 'Interested',      color: '#16A34A', bg: '#DCFCE7', border: '#BBF7D0' },
  QUESTION:       { label: 'Question',        color: '#0057FF', bg: '#EFF6FF', border: '#BFDBFE' },
  NOT_NOW:        { label: 'Not Now',         color: '#F59E0B', bg: '#FEF3C7', border: '#FDE68A' },
  NOT_INTERESTED: { label: 'Not Interested',  color: '#64748B', bg: '#F1F5F9', border: '#E2E8F0' },
};

function ReplyCard({ reply, onReviewed }) {
  const [copied, setCopied] = useState(false);
  const [marking, setMarking] = useState(false);
  const c = CLASSIFICATION[reply.classification] || { label: reply.classification || '—', color: '#64748B', bg: '#F1F5F9', border: '#E2E8F0' };
  const when = reply.replied_at ? new Date(reply.replied_at).toLocaleString() : '';
  const isOwner = reply.ownership_candidate;

  async function copyDraft() {
    try { await navigator.clipboard.writeText(reply.drafted_response || ''); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch (e) {}
  }
  async function markReviewed() {
    setMarking(true);
    try {
      await fetch('/api/pipeline/runs', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reply_id: reply.id }) });
      onReviewed(reply.id);
    } catch (e) { setMarking(false); }
  }

  return (
    <div style={{ ...cs.card, borderLeft: `3px solid ${c.color}`, ...(isOwner ? { boxShadow: '0 0 0 1px #FDE68A, 0 1px 3px rgba(15,23,42,.04)' } : {}) }}>
      <div style={{ padding: '14px 18px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            {isOwner && <span title="Ownership candidate" style={{ fontSize: 13 }}>🏆</span>}
            <span style={{ fontSize: 14, fontWeight: 700, color: '#0F172A' }}>{reply.business_name || 'Unknown'}</span>
            <Badge color={c.color} bg={c.bg} border={c.border}>{c.label}</Badge>
          </div>
          <span style={{ fontSize: 11, color: '#94A3B8', whiteSpace: 'nowrap' }}>{when}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <span style={{ fontSize: 12, color: '#64748B' }}>{reply.email}</span>
          {reply.city && <span style={{ fontSize: 11, color: '#94A3B8' }}>· {reply.city}</span>}
          {reply.email_source && <span style={{ fontSize: 11, color: '#94A3B8' }}>· {SOURCE_LABELS[reply.email_source] || reply.email_source}</span>}
          {reply.variant_labels && <span style={{ fontSize: 11, color: '#94A3B8' }}>· variant: {reply.variant_labels}</span>}
        </div>
        <div style={{ background: '#F8FAFC', border: '1px solid #F1F5F9', borderRadius: 8, padding: '10px 14px', fontSize: 13, color: '#334155', lineHeight: 1.6, whiteSpace: 'pre-wrap', marginBottom: reply.drafted_response ? 10 : 0 }}>
          {reply.reply_text}
        </div>
        {reply.drafted_response && (
          <div style={{ border: '1px dashed #BFDBFE', background: '#F8FBFF', borderRadius: 8, padding: '10px 14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <span style={cs.emailLabel}>AI-Drafted Reply</span>
              <button onClick={copyDraft} style={{ fontSize: 11, color: '#0057FF', background: 'none', border: '1px solid #BFDBFE', borderRadius: 5, padding: '2px 10px', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 600 }}>
                {copied ? '✓ Copied' : 'Copy'}
              </button>
            </div>
            <div style={{ fontSize: 13, color: '#475569', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{reply.drafted_response}</div>
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
          <button onClick={markReviewed} disabled={marking} style={{ fontSize: 12, fontWeight: 600, color: marking ? '#94A3B8' : '#16A34A', background: marking ? '#F1F5F9' : '#DCFCE7', border: '1px solid #BBF7D0', borderRadius: 6, padding: '5px 14px', cursor: marking ? 'not-allowed' : 'pointer', fontFamily: 'inherit' }}>
            {marking ? 'Saving…' : '✓ Mark reviewed'}
          </button>
        </div>
      </div>
    </div>
  );
}

function RepliesPanel() {
  const [replies, setReplies]   = useState([]);
  const [loading, setLoading]   = useState(true);
  const [showAll, setShowAll]   = useState(false);
  const [error, setError]       = useState(null);

  const load = useCallback(async (all) => {
    setLoading(true); setError(null);
    try {
      const r = await fetch('/api/pipeline/runs?type=replies' + (all ? '&all=1' : ''));
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Failed to load');
      setReplies(d.replies || []);
    } catch (e) { setError(e.message); }
    setLoading(false);
  }, []);

  useEffect(() => { load(showAll); }, [load, showAll]);

  function handleReviewed(id) {
    setReplies(prev => showAll ? prev.map(x => x.id === id ? { ...x, reviewed: true } : x) : prev.filter(x => x.id !== id));
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#0F172A' }}>Replies from Smartlead</span>
          <span style={{ fontSize: 11, background: '#EFF6FF', color: '#0057FF', borderRadius: 10, padding: '1px 8px', fontWeight: 700 }}>{replies.filter(x => !x.reviewed).length} to review</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button onClick={() => setShowAll(s => !s)} style={{ fontSize: 12, color: '#0057FF', background: 'none', border: '1px solid #BFDBFE', borderRadius: 6, padding: '5px 12px', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 600 }}>
            {showAll ? 'Show unreviewed only' : 'Show reviewed too'}
          </button>
          <button onClick={() => load(showAll)} style={{ fontSize: 12, color: '#64748B', background: 'none', border: '1px solid #E2E8F0', borderRadius: 6, padding: '5px 12px', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 600 }}>↻ Refresh</button>
        </div>
      </div>

      {loading && <div style={{ fontSize: 13, color: '#94A3B8', padding: '20px 0' }}>Loading replies…</div>}
      {error && <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 8, padding: '12px 16px', color: '#DC2626', fontSize: 13 }}>{error}</div>}

      {!loading && !error && replies.length === 0 && (
        <div style={{ ...s.card, textAlign: 'center', padding: '40px 20px' }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: '#0F172A', marginBottom: 6 }}>No replies yet</div>
          <div style={{ fontSize: 13, color: '#64748B', lineHeight: 1.6, maxWidth: 460, margin: '0 auto' }}>
            Replies appear here in real time once Smartlead is configured to send reply events to
            <span style={{ fontFamily: 'monospace', fontSize: 12, background: '#F1F5F9', borderRadius: 4, padding: '1px 6px', margin: '0 4px' }}>/api/webhooks/pipeline-reply</span>.
            Each reply is auto-classified and gets an AI-drafted response.
          </div>
        </div>
      )}

      {!loading && !error && replies.map(r => <ReplyCard key={r.id} reply={r} onReviewed={handleReviewed} />)}
    </div>
  );
}

const SWEEP_STATUS = {
  pending: { label: 'Queued',   color: '#94A3B8', bg: '#F1F5F9' },
  running: { label: 'Running',  color: '#F59E0B', bg: '#FEF3C7' },
  done:    { label: 'Done',     color: '#16A34A', bg: '#DCFCE7' },
  empty:   { label: 'No results', color: '#94A3B8', bg: '#F1F5F9' },
  skipped: { label: 'Skipped',  color: '#64748B', bg: '#F8FAFC' },
  error:   { label: 'Error',    color: '#DC2626', bg: '#FEE2E2' },
};

function MetroSweep() {
  const [metroId, setMetroId]       = useState(METROS[0].id);
  const [industry, setIndustry]     = useState(INDUSTRIES[0]);
  const [budget, setBudget]         = useState(1500);
  const [running, setRunning]       = useState(false);
  const [cityStates, setCityStates] = useState([]);
  const [searchesUsed, setSearches] = useState(0);
  const [allLoaded, setAllLoaded]   = useState([]);
  const [stopReason, setStopReason] = useState(null);
  const stopRef = useRef(false);

  const metro = METROS.find(m => m.id === metroId) || METROS[0];

  function updateCity(i, patch) {
    setCityStates(prev => prev.map((s, idx) => idx === i ? { ...s, ...patch } : s));
  }

  async function runSweep() {
    stopRef.current = false;
    setRunning(true); setSearches(0); setAllLoaded([]); setStopReason(null);
    const cities = metro.cities;
    setCityStates(cities.map(c => ({ city: c, status: 'pending' })));
    const seenEmails = new Set();
    const loadedAgg = [];
    let spent = 0;

    for (let i = 0; i < cities.length; i++) {
      const city = cities[i];
      if (stopRef.current) {
        setCityStates(prev => prev.map((s, idx) => idx >= i && s.status === 'pending' ? { ...s, status: 'skipped' } : s));
        setStopReason(`Stopped manually after ${i} of ${cities.length} cities.`);
        break;
      }
      if (spent + EST_CITY_COST > budget) {
        setCityStates(prev => prev.map((s, idx) => idx >= i && s.status === 'pending' ? { ...s, status: 'skipped' } : s));
        setStopReason(`Budget guard: stopped before ${city}. ~${spent} searches used; a full city (~${EST_CITY_COST}) would exceed the ${budget} budget. ${i} of ${cities.length} cities completed.`);
        break;
      }
      updateCity(i, { status: 'running' });
      try {
        const scout = await callStage('/api/pipeline/scout', { city, industry });
        spent += SCOUT_COST; setSearches(spent);
        if (!scout.businesses?.length) { updateCity(i, { status: 'empty', found: 0 }); continue; }

        const filter = await callStage('/api/pipeline/filter', { businesses: scout.businesses });
        if (!filter.businesses?.length) { updateCity(i, { status: 'done', found: scout.count, independent: 0, emails: 0, loaded: 0, skipped_dupe: 0 }); continue; }

        const discover = await callStage('/api/pipeline/discover', { businesses: filter.businesses });
        spent += PER_BUSINESS_COST * filter.businesses.length; setSearches(spent);

        const enrich = await callStage('/api/pipeline/enrich', { businesses: discover.businesses });
        let loadable = (enrich.results || []).filter(b => b.enriched && b.loadable && b.email);

        let skippedDupe = 0;
        if (loadable.length) {
          const dedup = await callStage('/api/pipeline/dedup-check', { prospects: loadable })
            .catch(() => ({ duplicate_emails: [], duplicate_owner_keys: [] }));
          const dupEmails = new Set(dedup.duplicate_emails || []);
          const dupOwners = new Set(dedup.duplicate_owner_keys || []);
          const before = loadable.length;
          loadable = loadable.filter(b => {
            const email = (b.email || '').trim().toLowerCase();
            const ownerKey = (b.email_owner || b.owner_name || '').trim().toLowerCase() + '|' + (b.domain || '').trim().toLowerCase();
            if (!email || dupEmails.has(email) || seenEmails.has(email) || dupOwners.has(ownerKey)) return false;
            seenEmails.add(email);
            return true;
          });
          skippedDupe = before - loadable.length;
        }

        let outreach = null;
        if (loadable.length) outreach = await callStage('/api/pipeline/outreach', { businesses: loadable });

        await postRun({ scout, filter, discover, enrich, outreach }, city, industry).catch(() => {});
        loadable.forEach(b => loadedAgg.push({ ...b, city }));
        setAllLoaded([...loadedAgg]);
        updateCity(i, { status: 'done', found: scout.count, independent: filter.passed, emails: enrich.enriched_count, loaded: loadable.length, skipped_dupe: skippedDupe });
      } catch (e) {
        updateCity(i, { status: 'error', error: e.message });
      }
    }
    setRunning(false);
  }

  const totals = cityStates.reduce((a, s) => ({
    found: a.found + (s.found || 0),
    loaded: a.loaded + (s.loaded || 0),
    dupes: a.dupes + (s.skipped_dupe || 0),
    done: a.done + (s.status === 'done' ? 1 : 0),
  }), { found: 0, loaded: 0, dupes: 0, done: 0 });

  function exportSweep() {
    if (!allLoaded.length) return;
    const HEADERS = ['City', 'Business', 'Owner', 'Email', 'Verification', 'Phone', 'Rating', 'Reviews', 'Source'];
    exportCSV(allLoaded, `metro-${metro.id}-${new Date().toISOString().slice(0, 10)}.csv`, HEADERS, b =>
      [b.city, b.business_name, b.email_owner || b.owner_name, b.email, b.verification, b.phone, b.rating, b.review_count, SOURCE_LABELS[b.email_source] || b.email_source].map(csvVal).join(','));
  }

  const budgetPct = Math.min(100, Math.round((searchesUsed / (budget || 1)) * 100));

  return (
    <div>
      <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <select value={metroId} onChange={e => setMetroId(e.target.value)} disabled={running} style={{ ...s.select, flex: 'none', minWidth: 240 }}>
          {METROS.map(m => <option key={m.id} value={m.id}>{m.label} ({m.cities.length} cities)</option>)}
        </select>
        <select value={industry} onChange={e => setIndustry(e.target.value)} disabled={running} style={{ ...s.select, flex: 'none', minWidth: 190 }}>
          {INDUSTRIES.map(i => <option key={i}>{i}</option>)}
        </select>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <label style={{ fontSize: 12, color: '#64748B', fontWeight: 600 }}>Search budget</label>
          <input type="number" value={budget} min={EST_CITY_COST} step={100} onChange={e => setBudget(parseInt(e.target.value, 10) || 0)} disabled={running} style={{ ...s.input, flex: 'none', width: 110, minWidth: 0 }} />
        </div>
        {!running
          ? <button onClick={runSweep} style={s.btn}>Run Metro Sweep</button>
          : <button onClick={() => { stopRef.current = true; }} style={{ ...s.btn, background: '#DC2626' }}>■ Stop after current city</button>}
      </div>

      <div style={{ fontSize: 12, color: '#64748B', marginBottom: 16, lineHeight: 1.6 }}>
        Runs each city in <b>{metro.label}</b> sequentially through the full pipeline, deduping owners across cities so no one is loaded twice.
        Each city is saved to history the moment it finishes — closing this tab keeps completed cities. Est. ~{EST_CITY_COST} searches/city.
      </div>

      {(running || cityStates.length > 0) && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 16 }}>
          {[
            { label: 'Cities Done', value: `${totals.done}/${cityStates.length || metro.cities.length}`, color: '#0057FF' },
            { label: 'Found', value: totals.found, color: '#0891B2' },
            { label: 'Loaded (deduped)', value: totals.loaded, color: '#16A34A' },
            { label: 'Dupes Skipped', value: totals.dupes, color: '#7C3AED' },
          ].map(({ label, value, color }) => (
            <div key={label} style={s.statCard}>
              <div style={{ fontSize: 24, fontWeight: 800, color, lineHeight: 1 }}>{value}</div>
              <div style={{ fontSize: 10, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.06em', marginTop: 4 }}>{label}</div>
            </div>
          ))}
        </div>
      )}

      {(running || searchesUsed > 0) && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#64748B', marginBottom: 4 }}>
            <span>Estimated searches used</span>
            <span>~{searchesUsed} / {budget}</span>
          </div>
          <div style={{ height: 6, background: '#F1F5F9', borderRadius: 4, overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${budgetPct}%`, background: budgetPct > 85 ? '#DC2626' : '#0057FF', transition: 'width .3s' }} />
          </div>
        </div>
      )}

      {stopReason && (
        <div style={{ background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 8, padding: '10px 14px', marginBottom: 16, color: '#92400E', fontSize: 13 }}>{stopReason}</div>
      )}

      {cityStates.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.07em' }}>City Queue</span>
          {allLoaded.length > 0 && (
            <button onClick={exportSweep} style={{ fontSize: 12, fontWeight: 600, color: '#0057FF', background: '#EFF6FF', border: '1px solid #BFDBFE', borderRadius: 6, padding: '5px 14px', cursor: 'pointer', fontFamily: 'inherit' }}>
              ↓ Export {allLoaded.length} loaded
            </button>
          )}
        </div>
      )}

      {cityStates.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table style={ts.table}>
            <thead>
              <tr>{['City', 'Status', 'Found', 'Independent', 'Emails', 'Loaded', 'Dupes Skipped'].map(c => <th key={c} style={ts.th}>{c}</th>)}</tr>
            </thead>
            <tbody>
              {cityStates.map((cs2, i) => {
                const st = SWEEP_STATUS[cs2.status] || SWEEP_STATUS.pending;
                return (
                  <tr key={cs2.city} style={{ background: i % 2 ? '#fff' : '#FAFBFD' }}>
                    <td style={ts.td}><span style={{ fontWeight: 600, color: '#0F172A' }}>{cs2.city}</span></td>
                    <td style={ts.td}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 700, color: st.color, background: st.bg, borderRadius: 10, padding: '2px 9px' }}>
                        {cs2.status === 'running' && <span style={{ width: 8, height: 8, border: '1.5px solid #FDE68A', borderTopColor: '#F59E0B', borderRadius: '50%', display: 'inline-block', animation: 'spin .8s linear infinite' }} />}
                        {st.label}
                      </span>
                      {cs2.status === 'error' && cs2.error && <span style={{ fontSize: 11, color: '#DC2626', marginLeft: 6 }}>{cs2.error}</span>}
                    </td>
                    <td style={ts.td}>{cs2.found != null ? cs2.found : '—'}</td>
                    <td style={ts.td}>{cs2.independent != null ? cs2.independent : '—'}</td>
                    <td style={ts.td}>{cs2.emails != null ? cs2.emails : '—'}</td>
                    <td style={ts.td}>{cs2.loaded != null ? <span style={{ fontWeight: 700, color: '#16A34A' }}>{cs2.loaded}</span> : '—'}</td>
                    <td style={ts.td}>{cs2.skipped_dupe ? <span style={{ color: '#7C3AED', fontWeight: 600 }}>{cs2.skipped_dupe}</span> : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function PipelinePage({ perms = {}, platformLogo = null, navOrder = null }) {
  const [city, setCity]         = useState('');
  const [industry, setIndustry] = useState(INDUSTRIES[0]);
  const [stage, setStage]       = useState('idle');
  const [log, setLog]           = useState([]);
  const [logOpen, setLogOpen]   = useState(false);
  const [results, setResults]   = useState(null);
  const [error, setError]       = useState(null);
  const [view, setView]         = useState('run');

  const addLog = useCallback((msg) => {
    setLog(prev => [...prev, new Date().toLocaleTimeString() + ' — ' + msg]);
  }, []);

  async function persistRun(results) {
    try {
      const d = await postRun(results, city, industry);
      if (d.prospects_saved != null) addLog('Saved ' + d.prospects_saved + ' prospects to history (reply attribution enabled)');
    } catch (e) {
      addLog('Note: run not saved to history — ' + e.message);
    }
  }

  async function runPipeline() {
    if (!city.trim()) return;
    setStage('idle'); setLog([]); setLogOpen(false); setResults(null); setError(null);

    try {
      setStage('scout');
      addLog('Scouting ' + industry + ' businesses in ' + city + '...');
      const scoutData = await callStage('/api/pipeline/scout', { city, industry });
      addLog('Found ' + scoutData.count + ' businesses');
      if (!scoutData.businesses?.length) throw new Error('No businesses found.');

      setStage('filter');
      addLog('Checking ' + scoutData.businesses.length + ' for franchise status...');
      const filterData = await callStage('/api/pipeline/filter', { businesses: scoutData.businesses });
      addLog(filterData.filtered + ' franchises removed — ' + filterData.passed + ' independents remaining');
      if (!filterData.businesses?.length) throw new Error('All businesses were franchises.');

      setStage('discover');
      addLog('Hunting owner names for ' + filterData.businesses.length + ' businesses...');
      const discoverData = await callStage('/api/pipeline/discover', { businesses: filterData.businesses });
      const src = discoverData.sources || {};
      addLog('Owner names found: ' + discoverData.owner_found + ' of ' + discoverData.total + ' (' + discoverData.hit_rate + '%) — Maps: ' + (src.google_maps_field||0) + ' · Website: ' + (src.website||0) + ' · Search: ' + ((src.google_search||0)+(src.google_search_retry||0)+(src.google_search_bare||0)) + ' · Not found: ' + (src.not_found||0));
      if (discoverData.website_emails_found != null) {
        addLog('Website emails harvested: ' + discoverData.website_emails_found + ' (free source, gets verified before sending)');
      }

      setStage('enrich');
      addLog('Enriching emails for ' + discoverData.businesses.length + ' businesses...');
      const enrichData = await callStage('/api/pipeline/enrich', { businesses: discoverData.businesses });
      const v = enrichData.verification || {};
      addLog(
        'Emails found: ' + enrichData.enriched_count + ' of ' + enrichData.total + ' (' + enrichData.hit_rate + '%)'
      );
      addLog(
        'Deliverable now: ' + (enrichData.loadable_count ?? enrichData.enriched_count) +
        ' · Catch-all held: ' + (v.catch_all_held || 0) +
        ' · Same-owner held: ' + (v.duplicate_held || 0) +
        ' · Unchecked: ' + (v.unchecked || 0) +
        ' · Verifier: ' + (v.verifier || 'none')
      );

      const loadable = enrichData.results.filter(b => b.enriched && b.loadable && b.email);
      if (!loadable.length) {
        addLog('Nothing deliverable to load — pipeline complete (see held/not-found buckets below)');
        setStage('done');
        const noLoadResults = { scout: scoutData, filter: filterData, discover: discoverData, enrich: enrichData, outreach: null };
        setResults(noLoadResults);
        await persistRun(noLoadResults);
        return;
      }

      setStage('outreach');
      addLog('Writing sequences and loading ' + loadable.length + ' deliverable contacts...');
      const outreachData = await callStage('/api/pipeline/outreach', { businesses: loadable });
      addLog('Loaded: ' + outreachData.loaded + ' | Skipped: ' + outreachData.skipped + ' | Failed: ' + outreachData.failed);

      setStage('done');
      addLog('Pipeline complete ✓');
      const finalResults = { scout: scoutData, filter: filterData, discover: discoverData, enrich: enrichData, outreach: outreachData };
      setResults(finalResults);
      await persistRun(finalResults);

    } catch (err) {
      const msg = err?.message || (typeof err === 'string' ? err : JSON.stringify(err)) || 'Unknown error';
      setStage('error'); setError(msg); addLog('Error: ' + msg);
    }
  }

  const stageInfo = STAGE_LABELS[stage] || STAGE_LABELS.idle;
  const isRunning = !['idle', 'done', 'error'].includes(stage);
  const isDone    = stage === 'done';

  const statCards = results ? [
    { label: 'Scouted',      value: results.scout?.count ?? 0,           pct: null,                          color: '#0057FF' },
    { label: 'Independent',  value: results.filter?.passed ?? 0,         pct: results.scout?.count ? Math.round((results.filter.passed / results.scout.count) * 100) : null, color: '#0891B2' },
    { label: 'Names Found',  value: results.discover?.owner_found ?? 0,  pct: results.discover?.hit_rate,    color: '#F59E0B' },
    { label: 'Emails Found', value: results.enrich?.enriched_count ?? 0, pct: results.enrich?.hit_rate,      color: '#7C3AED' },
    { label: 'Deliverable',  value: results.enrich?.loadable_count ?? results.enrich?.enriched_count ?? 0, pct: results.enrich?.total ? Math.round(((results.enrich?.loadable_count ?? results.enrich?.enriched_count ?? 0) / results.enrich.total) * 100) : null, color: '#0EA5E9' },
    { label: 'Loaded',       value: results.outreach?.loaded ?? 0,        pct: (results.enrich?.loadable_count ?? results.enrich?.enriched_count) ? Math.round(((results.outreach?.loaded ?? 0) / (results.enrich?.loadable_count ?? results.enrich?.enriched_count)) * 100) : null, color: '#16A34A' },
  ] : [];

  const loadedProspects = results?.outreach?.results?.filter(r => r.outreach_status === 'loaded') || [];

  return (
    <>
      <Head><title>RADAR Pipeline — KANSO</title></Head>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}*{box-sizing:border-box}`}</style>
      <div style={s.page}>
        <aside style={s.sidebar}>
          <div style={s.sideLogoWrap}><div style={s.sideLogoRow}><BrandLogo logo={platformLogo} /></div></div>
          <nav style={s.sideNav}>
            {visibleNav(perms, navOrder).map(({ href, label, icon }) => {
              const active = href === '/dashboard/radar';
              return (
                <Link key={label} href={href} style={{ ...s.sideNavItem, ...(active ? s.sideNavItemActive : {}) }}>
                  <span style={{ color: active ? '#0057FF' : '#9CA3AF', display: 'flex', alignItems: 'center' }}><SideIcon name={icon} /></span>
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>
          <div style={s.sideBottom}><SidebarUser /></div>
        </aside>

        <div style={s.mainCol}>
          <div style={s.topBar}>
            <div>
              <div style={s.topTitle}>RADAR · Pipeline runs</div>
              <div style={s.topDate}>Scout → Filter → Discover → Enrich → Outreach</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: stageInfo.color, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{stageInfo.text}</span>
              <span style={{ fontSize: 11, background: '#F1F5F9', border: '1px solid #E2E8F0', borderRadius: 4, padding: '2px 8px', color: '#64748B' }}>v4.1</span>
            </div>
          </div>

          <main style={s.main}>
            <div style={{ display: 'inline-flex', background: '#F1F5F9', border: '1px solid #E2E8F0', borderRadius: 8, padding: 3, marginBottom: 20 }}>
              {[{ k: 'run', label: 'Pipeline Run' }, { k: 'metro', label: 'Metro Sweep' }, { k: 'intake', label: 'Incoming Leads' }, { k: 'replies', label: 'Replies' }].map(({ k, label }) => (
                <button key={k} onClick={() => setView(k)} style={{ fontSize: 13, fontWeight: 600, fontFamily: 'inherit', border: 'none', cursor: 'pointer', borderRadius: 6, padding: '6px 16px', background: view === k ? '#FFFFFF' : 'transparent', color: view === k ? '#0057FF' : '#64748B', boxShadow: view === k ? '0 1px 2px rgba(15,23,42,.08)' : 'none' }}>
                  {label}
                </button>
              ))}
            </div>

            {view === 'intake' ? <GenesisIntake /> : view === 'replies' ? <RepliesPanel /> : view === 'metro' ? <MetroSweep /> : (
            <>
            <div style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap' }}>
              <input value={city} onChange={e => setCity(e.target.value)} onKeyDown={e => e.key === 'Enter' && !isRunning && city.trim() && runPipeline()} placeholder="City (e.g. Dallas, TX)" disabled={isRunning} style={s.input} />
              <select value={industry} onChange={e => setIndustry(e.target.value)} disabled={isRunning} style={s.select}>
                {INDUSTRIES.map(i => <option key={i}>{i}</option>)}
              </select>
              <button onClick={runPipeline} disabled={isRunning || !city.trim()} style={{ ...s.btn, ...(isRunning || !city.trim() ? s.btnDisabled : {}) }}>
                {isRunning ? <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span style={s.spinner} />Running...</span> : 'Run Pipeline'}
              </button>
            </div>

            {log.length > 0 && (
              <div style={{ ...s.card, marginBottom: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: logOpen ? 10 : 0 }}>
                  <div style={s.cardLabel}>Pipeline Log</div>
                  <button onClick={() => setLogOpen(o => !o)} style={{ fontSize: 11, color: '#0057FF', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}>
                    {logOpen ? '▲ Collapse' : '▼ ' + log.length + ' entries'}
                  </button>
                </div>
                {(!isDone || logOpen)
                  ? log.map((line, i) => <div key={i} style={{ fontSize: 13, color: i === log.length - 1 ? '#0F172A' : '#64748B', lineHeight: 1.9, fontWeight: i === log.length - 1 ? 500 : 400 }}>{line}</div>)
                  : <div style={{ fontSize: 13, color: '#16A34A', fontWeight: 600 }}>{log[log.length - 1]}</div>
                }
              </div>
            )}

            {error && <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 8, padding: '12px 16px', marginBottom: 20, color: '#DC2626', fontSize: 13, fontWeight: 500 }}>{error}</div>}

            {results && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 10, marginBottom: 24 }}>
                {statCards.map(({ label, value, pct, color }) => (
                  <div key={label} style={s.statCard}>
                    <div style={{ fontSize: 26, fontWeight: 800, color, lineHeight: 1 }}>{value}</div>
                    {pct != null && <div style={{ fontSize: 11, fontWeight: 700, color, marginTop: 2 }}>{pct}%</div>}
                    <div style={{ fontSize: 10, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.06em', marginTop: 4 }}>{label}</div>
                  </div>
                ))}
              </div>
            )}

            {loadedProspects.length > 0 && (
              <>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10 }}>
                  {loadedProspects.length} prospect{loadedProspects.length !== 1 ? 's' : ''} loaded — click to expand emails
                </div>
                {loadedProspects.map((biz, i) => <ProspectCard key={i} biz={biz} />)}
              </>
            )}

            {results && <DataTable allResults={results} />}
            </>
            )}
          </main>
        </div>
      </div>
    </>
  );
}

const s = {
  page:             { display: 'flex', minHeight: '100vh', background: '#FAFBFD', fontFamily: "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif" },
  sidebar:          { width: 210, flexShrink: 0, background: '#FFFFFF', borderRight: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', position: 'sticky', top: 0, height: '100vh' },
  sideLogoWrap:     { padding: '20px 16px 16px', borderBottom: '1px solid #E2E8F0' },
  sideLogoRow:      { display: 'flex', alignItems: 'center', gap: 9 },
  sideNav:          { flex: 1, padding: '10px 8px', display: 'flex', flexDirection: 'column', gap: 1, overflowY: 'auto' },
  sideNavItem:      { display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', borderRadius: 7, fontSize: 13, fontWeight: 500, color: '#475569', textDecoration: 'none', transition: 'all .15s' },
  sideNavItemActive:{ background: '#EFF6FF', color: '#0057FF', fontWeight: 600 },
  sideBottom:       { borderTop: '1px solid #E2E8F0', padding: '8px 8px 16px' },
  mainCol:          { flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, overflow: 'hidden' },
  topBar:           { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 24px', background: '#FFFFFF', borderBottom: '1px solid #E2E8F0', flexShrink: 0, gap: 16 },
  topTitle:         { fontSize: 20, fontWeight: 700, color: '#0F172A' },
  topDate:          { fontSize: 13, color: '#64748B', fontWeight: 400, marginTop: 2 },
  main:             { flex: 1, padding: '20px 24px', overflowY: 'auto' },
  card:             { background: '#FFFFFF', borderRadius: 10, border: '1px solid #E2E8F0', padding: '18px 20px', boxShadow: '0 1px 3px rgba(15,23,42,.04)' },
  cardLabel:        { fontSize: 10, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.08em', margin: 0 },
  statCard:         { background: '#FFFFFF', borderRadius: 10, border: '1px solid #E2E8F0', padding: '16px 16px', boxShadow: '0 1px 3px rgba(15,23,42,.04)' },
  input:            { flex: 1, minWidth: 200, padding: '9px 14px', background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 7, color: '#0F172A', fontSize: 13, fontFamily: 'inherit', outline: 'none' },
  select:           { flex: 1, minWidth: 200, padding: '9px 14px', background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 7, color: '#0F172A', fontSize: 13, fontFamily: 'inherit', outline: 'none' },
  btn:              { padding: '9px 24px', background: '#0057FF', color: '#FFFFFF', border: 'none', borderRadius: 7, fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' },
  btnDisabled:      { background: '#E2E8F0', color: '#94A3B8', cursor: 'not-allowed' },
  spinner:          { width: 13, height: 13, border: '2px solid rgba(255,255,255,.3)', borderTopColor: '#fff', borderRadius: '50%', animation: 'spin .8s linear infinite', display: 'inline-block' },
};
// redeploy trigger Tue Jun 30 08:16:00 CDT 2026
