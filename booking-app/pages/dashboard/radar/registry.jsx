import Head from 'next/head';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import BrandLogo from '@/components/BrandLogo';
import SidebarUser from '@/components/SidebarUser';
import { visibleNav } from '@/lib/nav';
import { guardDashboardPage } from '@/lib/pageAccess';
import { getSupabaseAdmin } from '@/lib/supabase';
import { readGenesisRoom } from '@/lib/pipeline/genesisRoomQuery.mjs';
import { cleanSearch, cleanToken } from '@/lib/pipeline/radarRegistry.mjs';
import { mergeGaps, sequencePreview, SEQUENCE_URL } from '@/lib/pipeline/genesisSequencePreview.mjs';
import MasterRegistry from '@/components/radar/MasterRegistry';

const FALLBACK = {
  generated_at: null,
  warnings: [],
  kpis: { total_brands: 0, ready: 0, sent: 0, warm_replies: 0, excluded: 0 },
  source_agents: [],
  brands: [],
  replies: [],
  excluded: [],
};
const PAGE_SIZES = [25, 50, 100];
const STAGES = ['All', 'Ready / Enriched', 'Sent / Loaded', 'Replied', 'Staged / Queued', 'Hold', 'No Match'];
const EMAILS = ['All', 'Has Email', 'Verified', 'Freemail', 'Catch-all', 'No Email'];
const STAGE_RANK = { 'Ready / Enriched': 0, 'Sent / Loaded': 1, Replied: 2, 'Staged / Queued': 3, Hold: 4, 'No Match': 5 };
const EMAIL_RANK = { Verified: 0, Freemail: 1, 'Catch-all': 2, 'Has Email': 3, 'No Email': 4 };
const TONE = {
  'Ready / Enriched': 'good',
  'Sent / Loaded': 'info',
  Replied: 'warm',
  'Staged / Queued': 'wait',
  Hold: 'bad',
  'No Match': 'muted',
  Verified: 'good',
  Freemail: 'info',
  'Catch-all': 'wait',
  'Has Email': 'info',
  'No Email': 'muted',
  INTERESTED: 'good',
  NOT_NOW: 'wait',
  QUESTION: 'info',
  NOT_INTERESTED: 'bad',
  good: 'good',
  bad: 'bad',
  muted: 'muted',
};
const CLASS_LABEL = { INTERESTED: 'Interested', NOT_NOW: 'Not now', QUESTION: 'Question', NOT_INTERESTED: 'Not interested', UNCLASSIFIED: 'Unclassified' };
const GATE_REASON = {
  no_email: 'No email on the row',
  franchise: 'Blocked as a franchise',
  role_inbox: 'Role inbox, not a founder',
  missing_first_name: 'Missing a first name',
  unconfirmed_owner: 'Owner is not confirmed by two sources',
  not_usable: 'Email is not a usable founder inbox',
};

function formatWhen(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago',
  }).format(date);
}

function titleCase(value) {
  return String(value || '').replace(/[_-]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
}

function formatScore(value) {
  if (value == null) return '—';
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);
}

function compareValues(a, b, dir) {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  const result = typeof a === 'number' && typeof b === 'number'
    ? a - b
    : String(a).localeCompare(String(b), undefined, { sensitivity: 'base', numeric: true });
  return dir === 'asc' ? result : -result;
}

function brandValue(brand, key) {
  if (key === 'place') return brand.place || '';
  if (key === 'source') return `${sourceLabel(brand.source_group)} ${brand.source_agent || ''}`;
  if (key === 'stage') return STAGE_RANK[brand.stage] ?? 9;
  if (key === 'email_status') return EMAIL_RANK[brand.email_status] ?? 9;
  if (key === 'fit_score') return brand.fit_score;
  if (key === 'updated_at') return brand.updated_at || '';
  return brand.brand || '';
}

function matchesStage(brand, stage) {
  if (stage === 'All') return true;
  if (stage === 'Sent / Loaded') return brand.loaded;
  return brand.stage === stage;
}

function sourceLabel(group) {
  return group === 'Genesis' ? 'RADAR' : group;
}

function matchesSource(brand, source) {
  if (source === 'All') return true;
  if (source === 'Genesis' || source === 'Intake Queue' || source === 'Historical') return brand.source_group === source;
  return brand.source_agent === source;
}

function matchesEmail(brand, email) {
  if (email === 'All') return true;
  if (email === 'Has Email') return brand.email_status !== 'No Email';
  return brand.email_status === email;
}

function Pill({ children, tone = 'muted' }) {
  return <span className={`pill ${TONE[tone] || tone || 'muted'}`}>{children}</span>;
}

function EmailBody({ text }) {
  const parts = String(text || '').split(SEQUENCE_URL);
  return (
    <pre className="emailBody">
      {parts.map((part, index) => (
        <span key={index}>
          {part}
          {index < parts.length - 1 ? <a href={SEQUENCE_URL} target="_blank" rel="noreferrer">{SEQUENCE_URL}</a> : null}
        </span>
      ))}
    </pre>
  );
}

function SequencePreview({ lead, compact = false }) {
  const steps = useMemo(() => sequencePreview(lead), [lead]);
  const [day, setDay] = useState(0);
  const [variant, setVariant] = useState('A');
  const step = steps.find(item => item.day === day) || steps[0];
  const chosen = step?.variants.find(item => item.label === variant) || step?.variants[0];
  const gaps = mergeGaps(lead);
  if (!step || !chosen) return null;
  return (
    <div className={compact ? 'sequence compact' : 'sequence'}>
      <div className="dayTabs" role="tablist" aria-label="Sequence step">
        {steps.map(item => (
          <button key={item.step} type="button" role="tab" aria-selected={item.day === step.day} className={item.day === step.day ? 'on' : ''} onClick={() => { setDay(item.day); setVariant('A'); }}>
            Day {item.day}
          </button>
        ))}
      </div>
      <p className="delay">{step.delay_in_days ? `${step.delay_in_days} days after the previous email · day ${step.day}` : 'Sends immediately'}{step.step > 1 ? ' · same thread' : ''}</p>
      {step.variants.length > 1 && (
        <div className="variantTabs">
          {step.variants.map(item => (
            <button key={item.label} type="button" className={item.label === chosen.label ? 'on' : ''} onClick={() => setVariant(item.label)}>Subject {item.label} · 50%</button>
          ))}
        </div>
      )}
      <div className="subjectLine">
        <span>Subject</span>
        <strong>{chosen.subject || 'Blank in Smartlead, so this stays in the same thread'}</strong>
      </div>
      {step.thread_subject ? <p className="threadNote">The recipient still sees <strong>{step.thread_subject}</strong> on the thread.</p> : null}
      {gaps.length > 0 && <p className="gapNote">This lead is missing {gaps.join(', ')}. Those merge fields stay visible below.</p>}
      <EmailBody text={chosen.body} />
    </div>
  );
}

function Drawer({ brand, onClose }) {
  useEffect(() => {
    function onKey(event) { if (event.key === 'Escape') onClose(); }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const gate = brand.send_gate?.ok
    ? 'Passes the current send gate'
    : GATE_REASON[brand.send_gate?.reason] || 'Does not pass the current send gate';
  return (
    <div className="overlay" onClick={onClose}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={brand.brand} onClick={event => event.stopPropagation()}>
        <header>
          <div>
            <p className="eyebrow">{sourceLabel(brand.source_group)}{brand.source_agent ? ` · ${titleCase(brand.source_agent)}` : ''}</p>
            <h2>{brand.brand}</h2>
            <p className="where">{brand.place || 'Location not stored'}</p>
          </div>
          <button type="button" className="close" onClick={onClose} aria-label="Close details">Close</button>
        </header>
        <div className="drawerBody">
          <div className="badgeRow">
            <Pill tone={brand.stage}>{brand.stage}</Pill>
            <Pill tone={brand.email_status}>{brand.email_status}</Pill>
            {brand.loaded ? <Pill tone="info">Loaded</Pill> : null}
          </div>

          <section>
            <h3>Owner and contact</h3>
            <dl>
              <div><dt>Owner</dt><dd>{brand.owner || '—'}</dd></div>
              <div><dt>Role</dt><dd>{brand.owner_role || '—'}</dd></div>
              <div><dt>Confidence</dt><dd>{brand.owner_confidence ? titleCase(brand.owner_confidence) : '—'}</dd></div>
              <div><dt>Email</dt><dd>{brand.email || '—'}</dd></div>
              <div><dt>Email status</dt><dd>{[brand.email_status, brand.inbox_type, brand.verification].filter(Boolean).join(' · ')}</dd></div>
              <div><dt>Phone</dt><dd>{brand.owner_phone || '—'}</dd></div>
              <div><dt>Website</dt><dd>{brand.website ? <a href={brand.website} target="_blank" rel="noreferrer">{brand.domain || brand.website}</a> : '—'}</dd></div>
              <div><dt>City / state</dt><dd>{brand.place || '—'}</dd></div>
              <div><dt>Industry</dt><dd>{brand.industry || '—'}</dd></div>
            </dl>
          </section>

          <section>
            <h3>Why it fits</h3>
            <dl>
              <div><dt>Fit score</dt><dd>{formatScore(brand.fit_score)}</dd></div>
              <div><dt>Rating</dt><dd>{brand.rating == null ? '—' : Number(brand.rating).toFixed(1)}</dd></div>
              <div><dt>Reviews</dt><dd>{brand.review_count == null ? '—' : brand.review_count.toLocaleString('en-US')}</dd></div>
              <div><dt>Locations</dt><dd>{brand.locations == null ? '—' : brand.locations.toLocaleString('en-US')}</dd></div>
              <div><dt>Franchise gate</dt><dd>{brand.franchise_gate?.label || 'Not recorded'}{brand.franchise_gate?.detail ? ` · ${brand.franchise_gate.detail}` : ''}</dd></div>
              <div><dt>Send gate</dt><dd>{gate}</dd></div>
            </dl>
            <h4>Signal</h4>
            {brand.signal ? <blockquote>{brand.signal}</blockquote> : <p className="quiet">No signal quote is stored on this record.</p>}
            {brand.notes ? <><h4>Notes</h4><blockquote>{brand.notes}</blockquote></> : null}
            {brand.signal_urls?.length > 0 && (
              <>
                <h4>Sources</h4>
                <ul className="links">{brand.signal_urls.map(url => <li key={url}><a href={url} target="_blank" rel="noreferrer">{url}</a></li>)}</ul>
              </>
            )}
            {brand.owner_sources?.length > 0 && (
              <>
                <h4>Owner verification</h4>
                <ul className="links">{brand.owner_sources.map(source => <li key={`${source.label}-${source.url || ''}`}>{source.url ? <a href={source.url} target="_blank" rel="noreferrer">{source.label}</a> : source.label}</li>)}</ul>
              </>
            )}
          </section>

          <section>
            <h3>Pipeline</h3>
            <dl>
              <div><dt>Status</dt><dd>{brand.status_detail || '—'}</dd></div>
              <div><dt>Smartlead</dt><dd>{brand.smartlead_status || 'Not loaded'}</dd></div>
              <div><dt>Campaign</dt><dd>{brand.smartlead_campaign_id || '—'}</dd></div>
              <div><dt>Loaded at</dt><dd>{formatWhen(brand.smartlead_loaded_at)}</dd></div>
              <div><dt>Updated</dt><dd>{formatWhen(brand.updated_at)}</dd></div>
              {brand.hold_reason ? <div><dt>Hold</dt><dd>{brand.hold_reason}</dd></div> : null}
              {brand.last_error ? <div><dt>Last error</dt><dd>{brand.last_error}</dd></div> : null}
              {brand.attempts != null ? <div><dt>Attempts</dt><dd>{brand.attempts}</dd></div> : null}
            </dl>
          </section>

          <section>
            <h3>Messages</h3>
            {brand.loaded ? <p className="quiet">This row is marked loaded. The exact body Smartlead sent is not stored here. The sequence below is the active copy for new sends.</p> : <p className="quiet">The sequence below is the active copy. It is not a record of a past send unless this row is marked loaded.</p>}
            {brand.stored_draft ? (
              <div className="draft">
                <h4>{brand.stored_draft.retired_white_paper ? 'Stored draft · retired white paper' : 'Stored draft'}</h4>
                {brand.stored_draft.retired_white_paper ? <p className="retired">This draft is the retired white-paper sequence. It is not what the active sequence sends.</p> : null}
                {brand.stored_draft.steps.map((step, index) => (
                  <article key={index}>
                    <strong>{step.subject || `Email ${index + 1}`}</strong>
                    <pre>{step.body}</pre>
                  </article>
                ))}
              </div>
            ) : <p className="quiet">No outbound draft is stored on this row.</p>}
            <h4>Replies</h4>
            {brand.replies?.length ? brand.replies.map(reply => (
              <article key={reply.id} className="replyQuote">
                <div className="replyMeta">
                  <Pill tone={reply.classification}>{CLASS_LABEL[reply.classification] || titleCase(reply.classification)}</Pill>
                  {reply.auto ? <Pill tone="muted">Auto / test</Pill> : null}
                  <time>{formatWhen(reply.replied_at)}</time>
                </div>
                <p>{reply.email}</p>
                <blockquote>{reply.text || '—'}</blockquote>
              </article>
            )) : <p className="quiet">No reply is stored for this brand.</p>}
            <h4>Active sequence</h4>
            <SequencePreview lead={brand} compact />
          </section>
        </div>
      </aside>
    </div>
  );
}

const RADAR_TABS = new Set(['brands', 'replies', 'outbound', 'excluded', 'registry']);

function oneQuery(value) {
  return Array.isArray(value) ? value[0] : value;
}

export default function RadarDataRoom({
  perms, platformLogo, navOrder, room, loadError = '', registryTotal: registryTotalProp = null,
  initialTab = 'brands', initialStatus = '', initialQuery = '',
}) {
  const [data, setData] = useState(room || FALLBACK);
  const [error, setError] = useState(loadError);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState(RADAR_TABS.has(initialTab) ? initialTab : 'brands');
  const [registryTotal, setRegistryTotal] = useState(registryTotalProp);
  const [registryUpdated, setRegistryUpdated] = useState(null);
  const [registryRefresh, setRegistryRefresh] = useState(0);
  const [query, setQuery] = useState('');
  const [source, setSource] = useState('All');
  const [stage, setStage] = useState('All');
  const [email, setEmail] = useState('All');
  const [pageSize, setPageSize] = useState(25);
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState({ key: 'updated_at', dir: 'desc' });
  const [openId, setOpenId] = useState(null);
  const [hideAuto, setHideAuto] = useState(true);
  const [leadQuery, setLeadQuery] = useState('');
  const [leadId, setLeadId] = useState('');
  const [excludedQuery, setExcludedQuery] = useState('');
  const [excludedSort, setExcludedSort] = useState({ key: 'brand', dir: 'asc' });
  const [excludedPage, setExcludedPage] = useState(0);

  const brands = data.brands || [];
  const replies = data.replies || [];
  const excluded = data.excluded || [];
  const agents = data.source_agents || [];

  useEffect(() => { setPage(0); }, [query, source, stage, email, pageSize, sort.key, sort.dir]);
  useEffect(() => { setExcludedPage(0); }, [excludedQuery, excludedSort.key, excludedSort.dir]);
  useEffect(() => {
    if (leadId && brands.some(brand => brand.id === leadId)) return;
    const next = brands.find(brand => brand.owner_first) || brands[0];
    setLeadId(next?.id || '');
  }, [brands, leadId]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return brands.filter(brand => {
      if (needle && !brand.search?.includes(needle)) return false;
      return matchesSource(brand, source) && matchesStage(brand, stage) && matchesEmail(brand, email);
    });
  }, [brands, query, source, stage, email]);

  const sorted = useMemo(() => [...filtered].sort((a, b) => compareValues(brandValue(a, sort.key), brandValue(b, sort.key), sort.dir) || a.brand.localeCompare(b.brand)), [filtered, sort]);
  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const visible = sorted.slice(safePage * pageSize, safePage * pageSize + pageSize);
  const open = brands.find(brand => brand.id === openId) || null;

  const stageCounts = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const base = brands.filter(brand => (!needle || brand.search?.includes(needle)) && matchesSource(brand, source) && matchesEmail(brand, email));
    return Object.fromEntries(STAGES.map(name => [name, base.filter(brand => matchesStage(brand, name)).length]));
  }, [brands, query, source, email]);

  const visibleReplies = replies.filter(reply => !hideAuto || !reply.auto);
  const excludedFiltered = useMemo(() => {
    const needle = excludedQuery.trim().toLowerCase();
    const rows = excluded.filter(row => !needle || row.search?.includes(needle));
    return [...rows].sort((a, b) => compareValues(a[excludedSort.key] || '', b[excludedSort.key] || '', excludedSort.dir));
  }, [excluded, excludedQuery, excludedSort]);
  const excludedPages = Math.max(1, Math.ceil(excludedFiltered.length / 25));
  const excludedSafe = Math.min(excludedPage, excludedPages - 1);
  const excludedVisible = excludedFiltered.slice(excludedSafe * 25, excludedSafe * 25 + 25);
  const previewLead = brands.find(brand => brand.id === leadId) || null;
  const leadChoices = useMemo(() => {
    const needle = leadQuery.trim().toLowerCase();
    const rows = brands.filter(brand => !needle || brand.search?.includes(needle)).slice(0, 80);
    if (previewLead && !rows.some(brand => brand.id === previewLead.id)) rows.unshift(previewLead);
    return rows;
  }, [brands, leadQuery, previewLead]);

  function toggleSort(key) {
    setSort(current => current.key === key
      ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
      : { key, dir: key === 'updated_at' || key === 'fit_score' ? 'desc' : 'asc' });
  }
  function toggleExcluded(key) {
    setExcludedSort(current => current.key === key ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' });
  }

  async function refresh() {
    setRefreshing(true);
    setRegistryRefresh(current => current + 1);
    try {
      const response = await fetch('/api/dashboard/genesis-room');
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Could not refresh');
      setData(payload);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setRefreshing(false);
    }
  }

  function selectTab(next) {
    setTab(next);
    setOpenId(null);
  }

  function onRegistryMeta(meta) {
    if (typeof meta?.total === 'number') setRegistryTotal(meta.total);
    if (meta?.generatedAt) setRegistryUpdated(meta.generatedAt);
  }

  function openKpi(name) {
    setOpenId(null);
    if (name === 'warm') { setTab('replies'); return; }
    if (name === 'excluded') { setTab('excluded'); return; }
    setTab('brands');
    setStage(name === 'ready' ? 'Ready / Enriched' : name === 'sent' ? 'Sent / Loaded' : 'All');
  }

  const kpis = data.kpis || FALLBACK.kpis;

  return (
    <>
      <Head><title>RADAR Registry — KANSO</title></Head>
      <div className="genesis-room">
        <div className="shell">
          <aside className="sidebar">
            <div className="logo"><BrandLogo logo={platformLogo} /></div>
            <div className="section">AI Workflows</div>
            <nav>
              {visibleNav(perms, navOrder).map(item => (
                <Link key={item.href} href={item.href} className={item.href === '/dashboard/radar' ? 'active' : ''}>
                  <span className="navDot">{item.href === '/dashboard/radar' ? '◎' : '○'}</span>{item.label}
                </Link>
              ))}
            </nav>
            <div className="user"><SidebarUser /></div>
          </aside>
          <main>
            <header className="top">
              <div>
                <h1>RADAR Registry</h1>
                <p>{tab === 'registry'
                  ? 'Master registry of locked prospects and the outreach touches already logged.'
                  : 'Live data room. Read only — nothing here sends email or spends enrichment credits.'}</p>
              </div>
              <div className="topActions">
                <time>{tab === 'registry'
                  ? (registryUpdated ? `Updated ${formatWhen(registryUpdated)} CT` : 'Registry not loaded yet')
                  : (data.generated_at ? `Updated ${formatWhen(data.generated_at)} CT` : 'Not loaded yet')}</time>
                <button type="button" className="refresh" onClick={refresh} disabled={refreshing}>{refreshing ? 'Refreshing…' : 'Refresh'}</button>
              </div>
            </header>
            <div className="content">
              {error ? <div className="banner bad">{error}</div> : null}
              {data.warnings?.length > 0 ? <div className="banner wait">{data.warnings.join(' · ')}</div> : null}
              {tab !== 'registry' && <section className="kpis" aria-label="Live counts">
                <button type="button" onClick={() => openKpi('all')}><strong>{kpis.total_brands.toLocaleString('en-US')}</strong><span>Total brands tracked</span><em>Radar, intake, and history</em></button>
                <button type="button" onClick={() => openKpi('ready')}><strong>{kpis.ready.toLocaleString('en-US')}</strong><span>Qualified / ready to send</span><em>Enriched contacts not loaded</em></button>
                <button type="button" onClick={() => openKpi('sent')}><strong>{kpis.sent.toLocaleString('en-US')}</strong><span>Sent / loaded to Smartlead</span><em>Includes leads that later replied</em></button>
                <button type="button" onClick={() => openKpi('warm')}><strong>{kpis.warm_replies.toLocaleString('en-US')}</strong><span>Warm and interested replies</span><em>Interested, not-now, and real questions</em></button>
                <button type="button" onClick={() => openKpi('excluded')}><strong>{kpis.excluded.toLocaleString('en-US')}</strong><span>Excluded franchises</span><em>Pipeline list and catalog, deduped</em></button>
              </section>}

              <div className="tabs" role="tablist">
                <button type="button" role="tab" aria-selected={tab === 'brands'} className={tab === 'brands' ? 'on' : ''} onClick={() => selectTab('brands')}>All brands</button>
                <button type="button" role="tab" aria-selected={tab === 'replies'} className={tab === 'replies' ? 'on' : ''} onClick={() => selectTab('replies')}>Warm replies <em>{kpis.warm_replies}</em></button>
                <button type="button" role="tab" aria-selected={tab === 'outbound'} className={tab === 'outbound' ? 'on' : ''} onClick={() => selectTab('outbound')}>Outbound messages</button>
                <button type="button" role="tab" aria-selected={tab === 'excluded'} className={tab === 'excluded' ? 'on' : ''} onClick={() => selectTab('excluded')}>Excluded franchises <em>{kpis.excluded}</em></button>
                <button type="button" role="tab" aria-selected={tab === 'registry'} className={tab === 'registry' ? 'on' : ''} onClick={() => selectTab('registry')}>Master Registry{registryTotal != null ? <em>{registryTotal.toLocaleString('en-US')}</em> : null}</button>
              </div>

              {tab === 'brands' && (
                <section className="panel">
                  <div className="filters">
                    <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search brand, owner, city, email, notes, signal" aria-label="Search brands" />
                    <label>Source
                      <select value={source} onChange={event => setSource(event.target.value)} aria-label="Filter by source">
                        {['All', 'Genesis', 'Intake Queue', 'Historical', ...agents].map(option => <option key={option} value={option}>{option === 'All' ? 'All sources' : titleCase(sourceLabel(option))}</option>)}
                      </select>
                    </label>
                    <label>Email
                      <select value={email} onChange={event => setEmail(event.target.value)} aria-label="Filter by email status">
                        {EMAILS.map(option => <option key={option} value={option}>{option}</option>)}
                      </select>
                    </label>
                    <label>Rows
                      <select value={pageSize} onChange={event => setPageSize(Number(event.target.value))} aria-label="Rows per page">
                        {PAGE_SIZES.map(size => <option key={size} value={size}>{size}</option>)}
                      </select>
                    </label>
                  </div>
                  <div className="pills" role="toolbar" aria-label="Filter by stage">
                    {STAGES.map(name => (
                      <button key={name} type="button" className={stage === name ? 'on' : ''} onClick={() => setStage(name)}>
                        {name}<em>{stageCounts[name] || 0}</em>
                      </button>
                    ))}
                  </div>
                  <div className="tableWrap">
                    <table>
                      <thead>
                        <tr>
                          <Sortable label="Brand" sortKey="brand" sort={sort} onSort={toggleSort} />
                          <Sortable label="City / state" sortKey="place" sort={sort} onSort={toggleSort} />
                          <Sortable label="Source" sortKey="source" sort={sort} onSort={toggleSort} />
                          <Sortable label="Stage / status" sortKey="stage" sort={sort} onSort={toggleSort} />
                          <Sortable label="Score / fit" sortKey="fit_score" sort={sort} onSort={toggleSort} />
                          <Sortable label="Email status" sortKey="email_status" sort={sort} onSort={toggleSort} />
                          <Sortable label="Updated" sortKey="updated_at" sort={sort} onSort={toggleSort} />
                        </tr>
                      </thead>
                      <tbody>
                        {visible.map(brand => (
                          <tr key={brand.id} className={openId === brand.id ? 'open' : ''} tabIndex={0} onClick={() => setOpenId(brand.id)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setOpenId(brand.id); } }}>
                            <td><strong>{brand.brand}</strong><div className="sub">{brand.owner || 'Owner not stored'}</div></td>
                            <td>{brand.place || '—'}</td>
                            <td>{sourceLabel(brand.source_group)}{brand.source_agent ? <div className="sub">{titleCase(brand.source_agent)}</div> : null}</td>
                            <td><Pill tone={brand.stage}>{brand.stage}</Pill><div className="sub">{brand.status_detail || ''}</div></td>
                            <td className="num">{formatScore(brand.fit_score)}</td>
                            <td><Pill tone={brand.email_status}>{brand.email_status}</Pill>{brand.email ? <div className="sub">{brand.email}</div> : null}</td>
                            <td>{formatWhen(brand.updated_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!visible.length && <div className="empty">No brands match these filters.</div>}
                  <footer className="pager">
                    <span>Showing {sorted.length ? safePage * pageSize + 1 : 0}–{Math.min(sorted.length, safePage * pageSize + pageSize)} of {sorted.length.toLocaleString('en-US')}</span>
                    <div>
                      <button type="button" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>Previous</button>
                      <span>Page {safePage + 1} of {pageCount}</span>
                      <button type="button" disabled={safePage >= pageCount - 1} onClick={() => setPage(safePage + 1)}>Next</button>
                    </div>
                  </footer>
                </section>
              )}

              {tab === 'replies' && (
                <section className="panel inbox">
                  <div className="filters">
                    <label className="check"><input type="checkbox" checked={hideAuto} onChange={event => setHideAuto(event.target.checked)} /> Hide auto-replies and test rows</label>
                    <span className="countLabel">{visibleReplies.length} shown</span>
                  </div>
                  {visibleReplies.map(reply => (
                    <article key={reply.id} className={reply.classification === 'INTERESTED' ? 'reply interested' : 'reply'}>
                      <div className="replyMeta">
                        <Pill tone={reply.classification}>{CLASS_LABEL[reply.classification] || titleCase(reply.classification)}</Pill>
                        {reply.warm ? <Pill tone="warm">Warm</Pill> : null}
                        {reply.auto ? <Pill tone="muted">Auto / test</Pill> : null}
                        <time>{formatWhen(reply.replied_at)} CT</time>
                      </div>
                      <h3>{reply.brand || 'Unknown brand'}</h3>
                      <p className="who">{[reply.owner, reply.email, reply.city].filter(Boolean).join(' · ') || 'Sender not stored'}</p>
                      <blockquote>{reply.text || '—'}</blockquote>
                      {reply.drafted_response ? <details><summary>Drafted follow-up</summary><pre>{reply.drafted_response}</pre></details> : null}
                    </article>
                  ))}
                  {!visibleReplies.length && <div className="empty">{hideAuto ? 'No warm replies yet. Auto-replies are hidden.' : 'No replies stored yet.'}</div>}
                </section>
              )}

              {tab === 'outbound' && (
                <section className="panel outbound">
                  <div className="retiredBanner">
                    <strong>The white-paper sequence is retired.</strong>
                    <p>These three emails are the active send. They point at the 5-minute video on halloway.co/franchiseyourbusiness. Day 0 has two subjects. Day 3 and Day 8 leave the subject blank so they stay in the same thread. Older icebreaker drafts stored on a lead are the previous white-paper copy.</p>
                  </div>
                  <div className="previewLayout">
                    <div className="leadPick">
                      <h3>Preview as a live lead</h3>
                      <input value={leadQuery} onChange={event => setLeadQuery(event.target.value)} placeholder="Find a brand" aria-label="Find a lead to preview" />
                      <div className="leadList">
                        {leadChoices.map(brand => (
                          <button key={brand.id} type="button" className={brand.id === leadId ? 'on' : ''} onClick={() => setLeadId(brand.id)}>
                            <strong>{brand.brand}</strong>
                            <span>{[brand.owner_first || 'No first name', brand.city || 'No city'].join(' · ')}</span>
                          </button>
                        ))}
                        {!leadChoices.length && <p className="quiet">No leads match.</p>}
                      </div>
                    </div>
                    <SequencePreview lead={previewLead} />
                  </div>
                </section>
              )}

              {tab === 'excluded' && (
                <section className="panel">
                  <div className="filters">
                    <input value={excludedQuery} onChange={event => setExcludedQuery(event.target.value)} placeholder="Search franchise, domain, or city" aria-label="Search excluded franchises" />
                    <span className="countLabel">{excludedFiltered.length} blocked</span>
                  </div>
                  <div className="tableWrap">
                    <table>
                      <thead>
                        <tr>
                          <Sortable label="Brand" sortKey="brand" sort={excludedSort} onSort={toggleExcluded} />
                          <Sortable label="Domain" sortKey="domain" sort={excludedSort} onSort={toggleExcluded} />
                          <Sortable label="City" sortKey="city" sort={excludedSort} onSort={toggleExcluded} />
                          <Sortable label="Why excluded" sortKey="why" sort={excludedSort} onSort={toggleExcluded} />
                          <Sortable label="Updated" sortKey="updated_at" sort={excludedSort} onSort={toggleExcluded} />
                        </tr>
                      </thead>
                      <tbody>
                        {excludedVisible.map(row => (
                          <tr key={row.id}>
                            <td><strong>{row.brand}</strong></td>
                            <td>{row.domain || '—'}</td>
                            <td>{row.city || '—'}</td>
                            <td>{row.why}</td>
                            <td>{formatWhen(row.updated_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!excludedVisible.length && <div className="empty">No excluded franchises match.</div>}
                  <footer className="pager">
                    <span>Showing {excludedFiltered.length ? excludedSafe * 25 + 1 : 0}–{Math.min(excludedFiltered.length, excludedSafe * 25 + 25)} of {excludedFiltered.length}</span>
                    <div>
                      <button type="button" disabled={excludedSafe === 0} onClick={() => setExcludedPage(excludedSafe - 1)}>Previous</button>
                      <span>Page {excludedSafe + 1} of {excludedPages}</span>
                      <button type="button" disabled={excludedSafe >= excludedPages - 1} onClick={() => setExcludedPage(excludedSafe + 1)}>Next</button>
                    </div>
                  </footer>
                </section>
              )}
              <MasterRegistry active={tab === 'registry'} refreshKey={registryRefresh} onMeta={onRegistryMeta} initialStatus={initialStatus} initialQuery={initialQuery} />
            </div>
          </main>
        </div>
        {open ? <Drawer brand={open} onClose={() => setOpenId(null)} /> : null}
      </div>
      <style jsx global>{`
        .genesis-room{min-height:100vh;background:#F8FAFC;color:#0F172A;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
        .genesis-room *{box-sizing:border-box}
        .genesis-room .shell{display:flex;min-height:100vh}
        .genesis-room .sidebar{width:220px;background:#fff;border-right:1px solid #E2E8F0;display:flex;flex-direction:column;position:fixed;inset:0 auto 0 0;z-index:5}
        .genesis-room .logo{height:72px;padding:20px;border-bottom:1px solid #E2E8F0}
        .genesis-room .section{margin:20px 16px 7px;font-size:10px;font-weight:800;color:#94A3B8;letter-spacing:.12em;text-transform:uppercase}
        .genesis-room nav{padding:0 10px;display:flex;flex-direction:column;gap:3px;overflow:auto}
        .genesis-room nav a{padding:10px 12px;border-radius:8px;color:#64748B;font-size:13px;text-decoration:none;display:flex;gap:10px;align-items:center;font-weight:600}
        .genesis-room nav a.active{background:#EEF4FF;color:#0057FF}
        .genesis-room .navDot{font-size:17px}
        .genesis-room .user{margin-top:auto;border-top:1px solid #E2E8F0;padding:12px}
        .genesis-room main{margin-left:220px;min-width:0;flex:1}
        .genesis-room .top{min-height:72px;background:#fff;border-bottom:1px solid #E2E8F0;padding:14px 28px;display:flex;align-items:center;justify-content:space-between;gap:16px;position:sticky;top:0;z-index:4}
        .genesis-room h1{font-size:19px;margin:0;letter-spacing:-.02em}
        .genesis-room .top p{font-size:12px;color:#64748B;margin:3px 0 0}
        .genesis-room .topActions{display:flex;align-items:center;gap:12px}
        .genesis-room .topActions time{font-size:12px;color:#64748B;font-variant-numeric:tabular-nums}
        .genesis-room button,.genesis-room input,.genesis-room select{font:inherit;color:inherit}
        .genesis-room .refresh{border:0;border-radius:8px;background:#0D1B2E;color:#fff;padding:10px 14px;font-size:12px;font-weight:700;cursor:pointer}
        .genesis-room .refresh:disabled{opacity:.55;cursor:wait}
        .genesis-room .content{padding:22px 28px 48px;max-width:1440px}
        .genesis-room .banner{border-radius:10px;padding:12px 14px;margin-bottom:14px;font-size:13px}
        .genesis-room .banner.bad{background:#FEF2F2;color:#991B1B;border:1px solid #FECACA}
        .genesis-room .banner.wait{background:#FFFBEB;color:#92400E;border:1px solid #FDE68A}
        .genesis-room .kpis{display:grid;grid-template-columns:repeat(5,1fr);gap:10px}
        .genesis-room .kpis button{text-align:left;background:#fff;border:1px solid #E2E8F0;border-radius:12px;padding:14px 14px 12px;cursor:pointer}
        .genesis-room .kpis button:hover{border-color:#BFDBFE}
        .genesis-room .kpis strong{display:block;font-size:26px;letter-spacing:-.03em;font-variant-numeric:tabular-nums}
        .genesis-room .kpis span{display:block;margin-top:4px;font-size:12px;font-weight:700;color:#0F172A}
        .genesis-room .kpis em{display:block;margin-top:3px;font-style:normal;font-size:11px;color:#64748B}
        .genesis-room .tabs{display:flex;gap:6px;margin:16px 0;border-bottom:1px solid #E2E8F0}
        .genesis-room .tabs button{background:transparent;border:0;border-bottom:2px solid transparent;padding:10px 12px;margin-bottom:-1px;font-size:13px;font-weight:700;color:#64748B;cursor:pointer}
        .genesis-room .tabs button.on{color:#0057FF;border-bottom-color:#0057FF}
        .genesis-room .tabs em{font-style:normal;margin-left:6px;color:#94A3B8;font-variant-numeric:tabular-nums}
        .genesis-room .panel{background:#fff;border:1px solid #E2E8F0;border-radius:14px;overflow:hidden}
        .genesis-room .filters{display:flex;gap:10px;align-items:end;padding:14px;flex-wrap:wrap;border-bottom:1px solid #F1F5F9}
        .genesis-room .filters input,.genesis-room .filters select{border:1px solid #E2E8F0;border-radius:8px;padding:9px 10px;background:#fff;min-width:0}
        .genesis-room .filters input{flex:1;min-width:220px}
        .genesis-room .filters label{display:flex;flex-direction:column;gap:4px;font-size:10px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#64748B}
        .genesis-room .filters label.check{flex-direction:row;align-items:center;text-transform:none;letter-spacing:0;font-size:13px;font-weight:600;gap:8px}
        .genesis-room .countLabel{margin-left:auto;font-size:12px;color:#64748B}
        .genesis-room .pills{display:flex;gap:6px;flex-wrap:wrap;padding:12px 14px;border-bottom:1px solid #F1F5F9}
        .genesis-room .pills button{border:1px solid #E2E8F0;background:#fff;border-radius:999px;padding:6px 10px;font-size:12px;font-weight:700;color:#334155;cursor:pointer}
        .genesis-room .pills button.on{background:#0D1B2E;color:#fff;border-color:#0D1B2E}
        .genesis-room .pills em{font-style:normal;margin-left:6px;opacity:.7;font-variant-numeric:tabular-nums}
        .genesis-room .tableWrap{overflow:auto}
        .genesis-room table{width:100%;border-collapse:collapse;font-size:13px;min-width:860px}
        .genesis-room th,.genesis-room td{text-align:left;padding:0;border-bottom:1px solid #F1F5F9;vertical-align:top}
        .genesis-room td{padding:12px}
        .genesis-room th{position:sticky;top:0;background:#F8FAFC;z-index:1}
        .genesis-room .sort{width:100%;text-align:left;background:transparent;border:0;padding:12px;font-size:10px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;color:#64748B;cursor:pointer;display:flex;gap:6px;align-items:center}
        .genesis-room .sort.on{color:#0F172A}
        .genesis-room tbody tr{cursor:pointer}
        .genesis-room tbody tr:hover,.genesis-room tbody tr.open{background:#F8FAFC}
        .genesis-room .sub{color:#64748B;font-size:11px;margin-top:3px;word-break:break-all}
        .genesis-room .num{font-variant-numeric:tabular-nums;font-weight:700}
        .genesis-room .pill{display:inline-flex;border-radius:999px;padding:3px 8px;font-size:10px;font-weight:800;letter-spacing:.02em;border:1px solid #E2E8F0;color:#475569;background:#F8FAFC;white-space:nowrap}
        .genesis-room .pill.good{color:#166534;background:#F0FDF4;border-color:#BBF7D0}
        .genesis-room .pill.info{color:#1D4ED8;background:#EFF6FF;border-color:#BFDBFE}
        .genesis-room .pill.warm{color:#6D28D9;background:#F5F3FF;border-color:#DDD6FE}
        .genesis-room .pill.wait{color:#92400E;background:#FFFBEB;border-color:#FDE68A}
        .genesis-room .pill.bad{color:#991B1B;background:#FEF2F2;border-color:#FECACA}
        .genesis-room .pill.muted{color:#64748B;background:#F8FAFC;border-color:#E2E8F0}
        .genesis-room .pager{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:12px 14px;font-size:12px;color:#64748B}
        .genesis-room .pager div{display:flex;gap:8px;align-items:center}
        .genesis-room .pager button{border:1px solid #E2E8F0;background:#fff;border-radius:8px;padding:7px 10px;font-weight:700;cursor:pointer}
        .genesis-room .pager button:disabled{opacity:.4;cursor:not-allowed}
        .genesis-room .empty{padding:36px 16px;text-align:center;color:#94A3B8;font-size:13px}
        .genesis-room .inbox{padding-bottom:8px}
        .genesis-room .reply{padding:16px 18px;border-bottom:1px solid #F1F5F9}
        .genesis-room .reply.interested{background:#F0FDF4}
        .genesis-room .reply h3{margin:8px 0 2px;font-size:15px}
        .genesis-room .who{margin:0 0 8px;color:#64748B;font-size:12px}
        .genesis-room .replyMeta{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
        .genesis-room .replyMeta time{margin-left:auto;color:#64748B;font-size:12px}
        .genesis-room blockquote{margin:8px 0 0;padding:12px 14px;background:#F8FAFC;border-left:3px solid #CBD5E1;border-radius:0 8px 8px 0;white-space:pre-wrap;font-size:13px;line-height:1.5}
        .genesis-room .reply.interested blockquote{border-left-color:#16A34A;background:#fff}
        .genesis-room details{margin-top:8px}
        .genesis-room details summary{cursor:pointer;font-size:12px;font-weight:700;color:#334155}
        .genesis-room details pre,.genesis-room .draft pre{white-space:pre-wrap;font-family:inherit;font-size:13px;line-height:1.5;margin:8px 0 0}
        .genesis-room .retiredBanner{margin:16px;padding:14px 16px;border-radius:12px;background:#0D1B2E;color:#fff}
        .genesis-room .retiredBanner p{margin:6px 0 0;color:#CBD5E1;font-size:13px;line-height:1.5}
        .genesis-room .previewLayout{display:grid;grid-template-columns:280px 1fr;gap:16px;padding:0 16px 16px}
        .genesis-room .leadPick h3{margin:0 0 8px;font-size:13px}
        .genesis-room .leadPick input{width:100%;border:1px solid #E2E8F0;border-radius:8px;padding:9px 10px;margin-bottom:8px}
        .genesis-room .leadList{max-height:520px;overflow:auto;display:flex;flex-direction:column;gap:4px}
        .genesis-room .leadList button{text-align:left;border:1px solid transparent;background:#F8FAFC;border-radius:8px;padding:8px 10px;cursor:pointer}
        .genesis-room .leadList button.on{border-color:#BFDBFE;background:#EFF6FF}
        .genesis-room .leadList strong{display:block;font-size:13px}
        .genesis-room .leadList span{display:block;color:#64748B;font-size:11px;margin-top:2px}
        .genesis-room .sequence{border:1px solid #E2E8F0;border-radius:12px;padding:14px}
        .genesis-room .sequence.compact{margin-top:8px}
        .genesis-room .dayTabs,.genesis-room .variantTabs{display:flex;gap:6px;flex-wrap:wrap}
        .genesis-room .dayTabs button,.genesis-room .variantTabs button{border:1px solid #E2E8F0;background:#fff;border-radius:8px;padding:7px 10px;font-size:12px;font-weight:700;cursor:pointer}
        .genesis-room .dayTabs button.on,.genesis-room .variantTabs button.on{background:#0057FF;color:#fff;border-color:#0057FF}
        .genesis-room .delay,.genesis-room .threadNote,.genesis-room .gapNote,.genesis-room .quiet{font-size:12px;color:#64748B;margin:8px 0}
        .genesis-room .subjectLine{display:flex;flex-direction:column;gap:2px;margin-top:8px}
        .genesis-room .subjectLine span{font-size:10px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#94A3B8}
        .genesis-room .emailBody{white-space:pre-wrap;font-family:inherit;font-size:14px;line-height:1.55;background:#F8FAFC;border-radius:10px;padding:14px;margin:8px 0 0}
        .genesis-room .emailBody a{color:#0057FF}
        .genesis-room .overlay{position:fixed;inset:0;background:rgba(15,23,42,.35);z-index:20;display:flex;justify-content:flex-end}
        .genesis-room .drawer{width:min(520px,100%);height:100%;background:#fff;box-shadow:-12px 0 40px rgba(15,23,42,.12);display:flex;flex-direction:column}
        .genesis-room .drawer header{display:flex;justify-content:space-between;gap:12px;padding:18px 18px 12px;border-bottom:1px solid #E2E8F0}
        .genesis-room .drawer h2{margin:2px 0;font-size:20px;letter-spacing:-.02em}
        .genesis-room .eyebrow{margin:0;font-size:10px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#0057FF}
        .genesis-room .where{margin:0;color:#64748B;font-size:13px}
        .genesis-room .close{border:1px solid #E2E8F0;background:#fff;border-radius:8px;padding:8px 10px;font-weight:700;cursor:pointer;height:fit-content}
        .genesis-room .drawerBody{overflow:auto;padding:8px 18px 28px}
        .genesis-room .drawerBody section{padding:14px 0;border-bottom:1px solid #F1F5F9}
        .genesis-room .drawerBody h3{margin:0 0 10px;font-size:13px}
        .genesis-room .drawerBody h4{margin:12px 0 6px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#64748B}
        .genesis-room .badgeRow{display:flex;gap:6px;flex-wrap:wrap;padding-top:12px}
        .genesis-room dl{display:grid;grid-template-columns:1fr 1fr;gap:10px 12px;margin:0}
        .genesis-room dt{font-size:10px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;color:#94A3B8}
        .genesis-room dd{margin:2px 0 0;font-size:13px;word-break:break-word}
        .genesis-room .links{margin:0;padding-left:16px;font-size:12px}
        .genesis-room .links a,.genesis-room dd a{color:#0057FF}
        .genesis-room .draft{background:#FFFBEB;border:1px solid #FDE68A;border-radius:10px;padding:10px 12px}
        .genesis-room .retired{color:#92400E;font-size:12px}
        .genesis-room .replyQuote{margin-top:8px}
        @media(max-width:1100px){.genesis-room .kpis{grid-template-columns:repeat(2,1fr)}.genesis-room .previewLayout{grid-template-columns:1fr}}
        @media(max-width:720px){.genesis-room .sidebar{display:none}.genesis-room main{margin-left:0}.genesis-room .content{padding:14px}.genesis-room .top{padding:12px 14px;align-items:flex-start}.genesis-room dl{grid-template-columns:1fr}.genesis-room .kpis button:last-child:nth-child(odd){grid-column:1 / -1}}
      `}</style>
    </>
  );
}

function Sortable({ label, sortKey, sort, onSort }) {
  const active = sort.key === sortKey;
  return (
    <th aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className={active ? 'sort on' : 'sort'} onClick={() => onSort(sortKey)}>
        {label}<span aria-hidden="true">{active ? (sort.dir === 'asc' ? '↑' : '↓') : '↕'}</span>
      </button>
    </th>
  );
}

export async function getServerSideProps(context) {
  const gate = await guardDashboardPage(context, '/dashboard/radar/registry');
  if (gate.redirect) return gate;
  let room = null;
  let loadError = '';
  let registryTotal = null;
  const db = getSupabaseAdmin();
  try {
    room = JSON.parse(JSON.stringify(await readGenesisRoom(db)));
  } catch (error) {
    console.error('radar room', error?.code || error?.message);
    loadError = 'Radar could not be loaded. Refresh to try again.';
  }
  try {
    const { count, error } = await db.from('radar_registry').select('id', { count: 'exact', head: true });
    if (!error && typeof count === 'number') registryTotal = count;
  } catch (error) {
    console.error('radar registry count', error?.code || error?.message);
  }
  const tab = oneQuery(context.query.tab);
  return {
    props: {
      perms: gate.perms,
      platformLogo: gate.logo,
      navOrder: gate.navOrder,
      room,
      loadError,
      registryTotal,
      initialTab: RADAR_TABS.has(tab) ? tab : 'brands',
      initialStatus: cleanToken(oneQuery(context.query.status)),
      initialQuery: cleanSearch(oneQuery(context.query.q)),
    },
  };
}
