import { useEffect, useMemo, useRef, useState } from 'react';
import {
  KNOWN_AGENTS,
  KNOWN_CHANNELS,
  KNOWN_STATUSES,
  externalHref,
  ownerLabel,
  placeLabel,
  registryLabel,
} from '@/lib/pipeline/radarRegistry.mjs';

const STATUS_TONE = {
  claimed: 'info',
  queued_qa: 'wait',
  approved: 'good',
  contacted: 'info',
  replied: 'warm',
  video_requested: 'warm',
  booked: 'good',
  already_franchise: 'muted',
  withdrawn: 'muted',
  disqualified: 'bad',
  do_not_contact: 'bad',
};
const AGENT_TONE = {
  trace: 'info',
  claire: 'warm',
  hank: 'wait',
  donna: 'good',
  legacy_pipeline: 'muted',
};

function formatWhen(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago',
  }).format(date);
}

function Pill({ children, tone = 'muted' }) {
  return <span className={`pill ${tone}`}>{children}</span>;
}

function metadataLine(metadata) {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return '';
  return Object.entries(metadata)
    .filter(([, value]) => ['string', 'number', 'boolean'].includes(typeof value))
    .map(([key, value]) => `${registryLabel(key)}: ${value}`)
    .join(' · ')
    .slice(0, 240);
}

function optionKeys(known, items, current) {
  const keys = [];
  const seen = new Set();
  for (const key of [...known, ...(items || []).map(item => item.key)]) {
    if (!key || seen.has(key)) continue;
    seen.add(key);
    keys.push(key);
  }
  if (current && !seen.has(current)) keys.push(current);
  return keys;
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

function RegistryDrawer({ record, touches, loading, error, full, onClose }) {
  useEffect(() => {
    function onKey(event) { if (event.key === 'Escape') onClose(); }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const website = externalHref(record.website_url);
  const linkedin = externalHref(record.linkedin_url);
  const sourceUrl = externalHref(record.source_url);
  const owner = ownerLabel(record);
  const place = placeLabel(record);

  return (
    <div className="overlay" onClick={onClose}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={record.brand_name} onClick={event => event.stopPropagation()}>
        <header>
          <div>
            <p className="eyebrow">{registryLabel(record.owner_agent)} · {registryLabel(record.primary_channel)}</p>
            <h2>{record.brand_name}</h2>
            <p className="where">{place || 'Location not stored'}</p>
          </div>
          <button type="button" className="close" onClick={onClose} aria-label="Close details">Close</button>
        </header>
        <div className="drawerBody">
          <div className="badgeRow">
            <Pill tone={STATUS_TONE[record.status] || 'muted'}>{registryLabel(record.status)}</Pill>
            <Pill tone={AGENT_TONE[record.owner_agent] || 'info'}>{registryLabel(record.owner_agent)}</Pill>
            <Pill tone="muted">{registryLabel(record.primary_channel)}</Pill>
          </div>

          <section>
            <h3>Owner and contact</h3>
            <dl>
              <div><dt>Owner</dt><dd>{linkedin ? <a href={linkedin} target="_blank" rel="noreferrer">{owner || 'LinkedIn profile'}</a> : (owner || '—')}</dd></div>
              <div><dt>Email</dt><dd>{record.owner_email || '—'}</dd></div>
              <div><dt>Website</dt><dd>{website ? <a href={website} target="_blank" rel="noreferrer">{record.normalized_domain || record.website_url}</a> : '—'}</dd></div>
              <div><dt>City / state</dt><dd>{place || '—'}</dd></div>
              <div><dt>Category</dt><dd>{record.category || '—'}</dd></div>
              <div><dt>Units</dt><dd>{record.unit_count == null ? '—' : Number(record.unit_count).toLocaleString('en-US')}</dd></div>
            </dl>
          </section>

          <section>
            <h3>Score and signal</h3>
            <dl>
              <div><dt>Readiness</dt><dd>{record.readiness_score == null ? '—' : record.readiness_score}</dd></div>
              <div><dt>Intent</dt><dd>{record.intent_score ? registryLabel(record.intent_score) : '—'}</dd></div>
              <div><dt>Claimed</dt><dd>{formatWhen(record.claimed_at)}</dd></div>
              <div><dt>Last touch</dt><dd>{formatWhen(record.last_touch_at)}</dd></div>
            </dl>
            <h4>Source signal</h4>
            {record.source_signal ? <blockquote>{record.source_signal}</blockquote> : <p className="quiet">No source signal is stored on this prospect.</p>}
            {sourceUrl ? <p className="quiet"><a href={sourceUrl} target="_blank" rel="noreferrer">{sourceUrl}</a></p> : null}
            {record.notes ? <><h4>Notes</h4><blockquote>{record.notes}</blockquote></> : null}
          </section>

          <section>
            <h3>Lock keys</h3>
            {!full ? <p className="quiet">{loading ? 'Loading lock keys…' : 'Lock keys could not be loaded.'}</p> : (
              <dl>
                <div><dt>Domain</dt><dd>{record.normalized_domain || '—'}</dd></div>
                <div><dt>LinkedIn</dt><dd>{record.normalized_linkedin || '—'}</dd></div>
                <div><dt>Email</dt><dd>{record.normalized_email || '—'}</dd></div>
                <div><dt>Brand + owner</dt><dd>{record.normalized_brand_owner || '—'}</dd></div>
              </dl>
            )}
          </section>

          <section>
            <h3>Provenance</h3>
            <dl>
              <div><dt>Source table</dt><dd>{record.source_table ? registryLabel(record.source_table) : '—'}</dd></div>
              <div><dt>Source record</dt><dd>{record.source_record_id || '—'}</dd></div>
              <div><dt>Updated</dt><dd>{formatWhen(record.updated_at)}</dd></div>
              <div><dt>Registry id</dt><dd>{record.id}</dd></div>
            </dl>
          </section>

          <section>
            <h3>Touch history</h3>
            {error ? <p className="quiet">{error}</p> : null}
            {loading && !touches.length ? <p className="quiet">Loading touch history…</p> : null}
            {touches.map(touch => {
              const extra = metadataLine(touch.metadata);
              return (
                <article key={touch.id} className="touch">
                  <div className="replyMeta">
                    <Pill tone={touch.action === 'disqualified' ? 'bad' : touch.action === 'replied' ? 'warm' : 'info'}>{registryLabel(touch.action)}</Pill>
                    <Pill tone="muted">{registryLabel(touch.channel)}</Pill>
                    <span className="who">{registryLabel(touch.agent_name)}</span>
                    <time>{formatWhen(touch.created_at)}</time>
                  </div>
                  {touch.message_preview ? <blockquote>{touch.message_preview}</blockquote> : <p className="quiet">No message preview stored.</p>}
                  {extra ? <p className="metaLine">{extra}</p> : null}
                </article>
              );
            })}
            {!loading && !error && !touches.length ? <p className="quiet">No outreach touches logged yet.</p> : null}
          </section>
        </div>
      </aside>
    </div>
  );
}

export default function MasterRegistry({ active, refreshKey = 0, onMeta, initialStatus = '', initialQuery = '' }) {
  const [summary, setSummary] = useState(null);
  const [rows, setRows] = useState([]);
  const [matchCount, setMatchCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState(initialQuery);
  const [debounced, setDebounced] = useState(initialQuery);
  const [owner, setOwner] = useState('');
  const [channel, setChannel] = useState('');
  const [status, setStatus] = useState(initialStatus);
  const [pageSize, setPageSize] = useState(25);
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState({ key: 'claimed_at', dir: 'desc' });
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const onMetaRef = useRef(onMeta);
  onMetaRef.current = onMeta;

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => { setPage(0); }, [debounced, owner, channel, status, pageSize, sort.key, sort.dir]);

  useEffect(() => {
    if (!active) setSelected(null);
  }, [active]);

  useEffect(() => {
    if (!active) return undefined;
    const controller = new AbortController();
    const params = new URLSearchParams({
      q: debounced,
      owner: owner || 'all',
      channel: channel || 'all',
      status: status || 'all',
      page: String(page),
      pageSize: String(pageSize),
      sort: sort.key,
      dir: sort.dir,
    });
    setLoading(true);
    fetch(`/api/dashboard/radar-registry?${params}`, { signal: controller.signal })
      .then(async response => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Could not load the registry');
        setSummary(payload.summary);
        setRows(payload.rows || []);
        setMatchCount(payload.total || 0);
        setError('');
        onMetaRef.current?.({ total: payload.summary?.total, generatedAt: payload.generated_at });
      })
      .catch(err => {
        if (err.name === 'AbortError') return;
        setError(err.message || 'Could not load the registry');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [active, debounced, owner, channel, status, page, pageSize, sort.key, sort.dir, refreshKey]);

  useEffect(() => {
    if (!active || !selected?.id) return undefined;
    const controller = new AbortController();
    setDetailLoading(true);
    setDetailError('');
    fetch(`/api/dashboard/radar-registry?id=${encodeURIComponent(selected.id)}`, { signal: controller.signal })
      .then(async response => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Could not load this prospect');
        setDetail(payload);
      })
      .catch(err => {
        if (err.name === 'AbortError') return;
        setDetail(null);
        setDetailError(err.message || 'Could not load this prospect');
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailLoading(false);
      });
    return () => controller.abort();
  }, [active, selected?.id, refreshKey]);

  useEffect(() => {
    if (matchCount <= 0) return;
    const last = Math.max(0, Math.ceil(matchCount / pageSize) - 1);
    if (page > last) setPage(last);
  }, [matchCount, page, pageSize]);

  const agents = summary?.agents || KNOWN_AGENTS.map(key => ({ key, count: null }));
  const statuses = summary?.statuses || KNOWN_STATUSES.map(key => ({ key, count: null }));
  const owners = useMemo(() => optionKeys(KNOWN_AGENTS, summary?.agents, owner), [summary, owner]);
  const channels = useMemo(() => optionKeys(KNOWN_CHANNELS, summary?.channels, channel), [summary, channel]);
  const statusOptions = useMemo(() => optionKeys(KNOWN_STATUSES, summary?.statuses, status), [summary, status]);
  const pageCount = Math.max(1, Math.ceil(matchCount / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const record = detail?.row || selected;

  function toggleSort(key) {
    setSort(current => current.key === key
      ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
      : { key, dir: key === 'brand_name' || key === 'owner_full_name' ? 'asc' : 'desc' });
  }

  function showAll() {
    setOwner('');
    setChannel('');
    setStatus('');
    setPage(0);
  }

  function openRow(row) {
    setSelected(row);
    setDetail(null);
    setDetailError('');
    setDetailLoading(true);
  }

  return (
    <>
      <div hidden={!active}>
        {error ? <div className="banner bad">{error}</div> : null}
        <section className="regKpis" aria-label="Registry summary">
          <button type="button" className={!owner && !channel && !status ? 'on' : ''} onClick={showAll}>
            <strong>{summary ? summary.total.toLocaleString('en-US') : '—'}</strong>
            <span>Locked prospects</span>
          </button>
          <div className="stat">
            <strong>{summary ? summary.touches.toLocaleString('en-US') : '—'}</strong>
            <span>Outreach touches</span>
          </div>
          {agents.map(item => (
            <button key={`agent-${item.key}`} type="button" className={owner === item.key ? 'on' : ''} aria-pressed={owner === item.key} onClick={() => { setOwner(owner === item.key ? '' : item.key); setPage(0); }}>
              <strong>{item.count == null ? '—' : item.count.toLocaleString('en-US')}</strong>
              <span>Agent · {registryLabel(item.key)}</span>
            </button>
          ))}
          {statuses.map(item => (
            <button key={`status-${item.key}`} type="button" className={status === item.key ? 'on' : ''} aria-pressed={status === item.key} onClick={() => { setStatus(status === item.key ? '' : item.key); setPage(0); }}>
              <strong>{item.count == null ? '—' : item.count.toLocaleString('en-US')}</strong>
              <span>Status · {registryLabel(item.key)}</span>
            </button>
          ))}
        </section>

        <section className="panel" aria-busy={loading}>
          <div className="filters">
            <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search brand, owner, domain, email, city" aria-label="Search the registry" />
            <label>Claimed by
              <select value={owner || 'all'} onChange={event => { setOwner(event.target.value === 'all' ? '' : event.target.value); setPage(0); }} aria-label="Filter by claimed by">
                <option value="all">All agents</option>
                {owners.map(key => <option key={key} value={key}>{registryLabel(key)}</option>)}
              </select>
            </label>
            <label>Channel
              <select value={channel || 'all'} onChange={event => { setChannel(event.target.value === 'all' ? '' : event.target.value); setPage(0); }} aria-label="Filter by channel">
                <option value="all">All channels</option>
                {channels.map(key => <option key={key} value={key}>{registryLabel(key)}</option>)}
              </select>
            </label>
            <label>Status
              <select value={status || 'all'} onChange={event => { setStatus(event.target.value === 'all' ? '' : event.target.value); setPage(0); }} aria-label="Filter by status">
                <option value="all">All statuses</option>
                {statusOptions.map(key => <option key={key} value={key}>{registryLabel(key)}</option>)}
              </select>
            </label>
            <label>Rows
              <select value={pageSize} onChange={event => { setPageSize(Number(event.target.value)); setPage(0); }} aria-label="Rows per page">
                {[25, 50, 100].map(size => <option key={size} value={size}>{size}</option>)}
              </select>
            </label>
            <span className="countLabel">{loading ? 'Loading…' : `${matchCount.toLocaleString('en-US')} match`}</span>
          </div>
          <div className={loading ? 'tableWrap isLoading' : 'tableWrap'}>
            <table className="wide">
              <thead>
                <tr>
                  <Sortable label="Brand" sortKey="brand_name" sort={sort} onSort={toggleSort} />
                  <Sortable label="Owner" sortKey="owner_full_name" sort={sort} onSort={toggleSort} />
                  <Sortable label="Claimed by" sortKey="owner_agent" sort={sort} onSort={toggleSort} />
                  <Sortable label="Channel" sortKey="primary_channel" sort={sort} onSort={toggleSort} />
                  <Sortable label="Status" sortKey="status" sort={sort} onSort={toggleSort} />
                  <Sortable label="Readiness / intent" sortKey="readiness_score" sort={sort} onSort={toggleSort} />
                  <Sortable label="Source signal" sortKey="source_signal" sort={sort} onSort={toggleSort} />
                  <Sortable label="Claimed at" sortKey="claimed_at" sort={sort} onSort={toggleSort} />
                  <Sortable label="Last touch" sortKey="last_touch_at" sort={sort} onSort={toggleSort} />
                </tr>
              </thead>
              <tbody>
                {rows.map(row => {
                  const website = externalHref(row.website_url);
                  const linkedin = externalHref(row.linkedin_url);
                  const ownerName = ownerLabel(row);
                  const place = placeLabel(row);
                  return (
                    <tr key={row.id} className={selected?.id === row.id ? 'open' : ''} tabIndex={0} onClick={() => openRow(row)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openRow(row); } }}>
                      <td>
                        <strong>{website ? <a href={website} target="_blank" rel="noreferrer" onClick={event => event.stopPropagation()}>{row.brand_name}</a> : row.brand_name}</strong>
                        <div className="sub">{[row.normalized_domain, place].filter(Boolean).join(' · ') || '—'}</div>
                      </td>
                      <td>
                        {linkedin ? <a href={linkedin} target="_blank" rel="noreferrer" onClick={event => event.stopPropagation()}>{ownerName || 'LinkedIn profile'}</a> : <strong>{ownerName || '—'}</strong>}
                        {row.owner_email ? <div className="sub">{row.owner_email}</div> : null}
                      </td>
                      <td><Pill tone={AGENT_TONE[row.owner_agent] || 'info'}>{registryLabel(row.owner_agent)}</Pill></td>
                      <td><Pill tone="muted">{registryLabel(row.primary_channel)}</Pill></td>
                      <td><Pill tone={STATUS_TONE[row.status] || 'muted'}>{registryLabel(row.status)}</Pill></td>
                      <td className="num">
                        {row.readiness_score == null ? '—' : row.readiness_score}
                        <div className="sub">{row.intent_score ? registryLabel(row.intent_score) : '—'}</div>
                      </td>
                      <td className="signal" title={row.source_signal || undefined}><span>{row.source_signal || '—'}</span></td>
                      <td>{formatWhen(row.claimed_at)}</td>
                      <td>{formatWhen(row.last_touch_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!rows.length && <div className="empty">{loading ? 'Loading the registry…' : 'No prospects match these filters.'}</div>}
          <footer className="pager">
            <span>Showing {matchCount ? safePage * pageSize + 1 : 0}–{Math.min(matchCount, safePage * pageSize + rows.length)} of {matchCount.toLocaleString('en-US')}</span>
            <div>
              <button type="button" disabled={safePage === 0 || loading} onClick={() => setPage(safePage - 1)}>Previous</button>
              <span>Page {safePage + 1} of {pageCount}</span>
              <button type="button" disabled={safePage >= pageCount - 1 || loading} onClick={() => setPage(safePage + 1)}>Next</button>
            </div>
          </footer>
        </section>
      </div>
      {active && record ? (
        <RegistryDrawer
          record={record}
          touches={detail?.touches || []}
          loading={detailLoading}
          error={detailError}
          full={Boolean(detail?.row)}
          onClose={() => { setSelected(null); setDetail(null); }}
        />
      ) : null}
      <style jsx>{`
        .regKpis{display:grid;grid-template-columns:repeat(auto-fill,minmax(148px,1fr));gap:10px;margin-bottom:12px}
        .regKpis button,.regKpis .stat{text-align:left;background:#fff;border:1px solid #E2E8F0;border-radius:12px;padding:12px 14px 11px}
        .regKpis button{cursor:pointer}
        .regKpis button:hover{border-color:#BFDBFE}
        .regKpis button.on{border-color:#0057FF;box-shadow:inset 0 0 0 1px #0057FF}
        .regKpis strong{display:block;font-size:22px;letter-spacing:-.03em;font-variant-numeric:tabular-nums}
        .regKpis span{display:block;margin-top:3px;font-size:11px;font-weight:700;color:#334155}
        .isLoading{opacity:.55}
        .wide{min-width:1180px}
        .signal{max-width:260px}
        .signal span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
        a{color:#0057FF;font-weight:700;text-decoration:none}
        a:hover{text-decoration:underline}
        .touch{padding:12px 0;border-bottom:1px solid #F1F5F9}
        .touch:last-child{border-bottom:0}
        .metaLine{margin:6px 0 0;color:#64748B;font-size:12px}
        .who{font-size:12px;color:#64748B}
      `}</style>
    </>
  );
}
