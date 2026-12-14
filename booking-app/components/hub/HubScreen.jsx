import { useEffect, useState } from 'react';
import BrandLogo from '@/components/BrandLogo';
import { businessByKey, METRICS } from '@/lib/hub/pulse.mjs';
import { visibleNav } from '@/lib/nav';

const HEALTH_LABEL = { green: 'Green', yellow: 'Yellow', red: 'Red' };

function formatWhen(iso, withTime = true) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    month: 'short',
    day: 'numeric',
    ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  }).format(date);
}

function formatUpdated(iso) {
  if (!iso) return 'Not updated yet';
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return 'Not updated yet';
  const mins = Math.round((Date.now() - then) / 60000);
  if (mins < 1) return 'Updated just now';
  if (mins < 60) return `Updated ${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `Updated ${hours}h ago`;
  return `Updated ${formatWhen(iso, false)}`;
}

function dayLabel(iso) {
  const date = iso ? new Date(iso) : new Date();
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

function drillHref(business, metric, page) {
  const params = new URLSearchParams({ business, metric });
  if (page) params.set('page', String(page));
  return `/dashboard/hub/drill?${params.toString()}`;
}

export default function HubScreen({
  perms = {},
  navOrder = null,
  platformLogo = null,
  businesses = [],
  needs = { state: 'ready', items: [] },
  health = { state: 'ready', rows: [] },
  generatedAt = null,
  drill = null,
}) {
  const [menu, setMenu] = useState(false);
  const [items, setItems] = useState(needs.items || []);
  const [pendingId, setPendingId] = useState('');
  const [actionError, setActionError] = useState('');
  const [showDone, setShowDone] = useState(false);
  const healthBy = Object.fromEntries((health.rows || []).map(row => [row.business, row]));
  const openItems = items.filter(item => item.status !== 'done');
  const doneItems = items.filter(item => item.status === 'done');
  const nav = visibleNav(perms, navOrder);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return undefined;
    navigator.serviceWorker.register('/dashboard/hub-sw.js').catch(() => {});
    return undefined;
  }, []);

  async function mark(item, status) {
    const previous = items;
    setItems(current => current.map(row => (row.id === item.id ? { ...row, status, doneAt: status === 'done' ? new Date().toISOString() : null } : row)));
    setPendingId(item.id);
    setActionError('');
    try {
      const response = await fetch('/api/dashboard/hub', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ id: item.id, status }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.item) throw new Error(payload.error || 'Could not update that item');
      setItems(current => current.map(row => (row.id === item.id ? payload.item : row)));
    } catch (error) {
      setItems(previous);
      setActionError(error.message || 'Could not update that item');
    } finally {
      setPendingId('');
    }
  }

  return (
    <div className="hub-app">
      <aside className={menu ? 'sidebar open' : 'sidebar'}>
        <div className="logo"><BrandLogo logo={platformLogo} /></div>
        <div className="section">Menu</div>
        <nav>
          {nav.map(item => (
            <a key={item.href} href={item.href} className={item.href === '/dashboard/hub' ? 'active' : ''}>
              {item.label}
            </a>
          ))}
        </nav>
        <a className="signout" href="/api/auth/signout">Sign out</a>
      </aside>
      {menu ? <button type="button" className="scrim" aria-label="Close menu" onClick={() => setMenu(false)} /> : null}

      <div className="main">
        <header className="top">
          <div className="topRow">
            {drill ? <a className="iconBtn" href="/dashboard/hub/classic">Back</a> : (
              <button type="button" className="iconBtn menuBtn" aria-expanded={menu} onClick={() => setMenu(true)}>Menu</button>
            )}
            <div className="titles">
              <h1>{drill ? drill.business.name : 'Hub'}</h1>
              <p>{drill ? `${drill.metric.label} · ${drill.business.connected ? drill.total.toLocaleString('en-US') : 'not connected'}` : dayLabel(generatedAt)}</p>
            </div>
            <a className="iconBtn" href={drill ? drillHref(drill.business.key, drill.metric.key, drill.page) : '/dashboard/hub/classic'}>Refresh</a>
          </div>
          {!drill && openItems.length > 0 ? <a className="jump" href="#needs">{openItems.length} need you</a> : null}
        </header>

        <div className="content">
          {drill ? (
            <Drill drill={drill} />
          ) : (
            <>
              <section aria-label="Pulse">
                <h2>Pulse</h2>
                {businesses.map(business => (
                  <BusinessCard key={business.key} business={business} health={healthBy[business.key]} />
                ))}
                {health.state === 'missing' ? <p className="note">Health lights are not on this database yet.</p> : null}
                {health.state === 'error' ? <p className="note">Health could not be read.</p> : null}
              </section>

              <section id="needs" aria-label="Needs Steve">
                <h2>Needs Steve</h2>
                {needs.state === 'missing' ? <p className="empty">Not on this database yet.</p> : null}
                {needs.state === 'error' ? <p className="empty">Could not be read.</p> : null}
                {needs.state === 'ready' && openItems.length === 0 ? <p className="empty">Nothing needs you right now.</p> : null}
                {actionError ? <p className="note bad">{actionError}</p> : null}
                {openItems.map(item => (
                  <NeedCard key={item.id} item={item} pending={pendingId === item.id} onMark={mark} />
                ))}
                {doneItems.length > 0 ? (
                  <>
                    <button type="button" className="showDone" aria-expanded={showDone} onClick={() => setShowDone(value => !value)}>
                      {showDone ? 'Hide done' : `Done · ${doneItems.length}`}
                    </button>
                    {showDone ? doneItems.map(item => (
                      <NeedCard key={item.id} item={item} pending={pendingId === item.id} onMark={mark} />
                    )) : null}
                  </>
                ) : null}
              </section>
            </>
          )}
        </div>
      </div>
      <style dangerouslySetInnerHTML={{ __html: HUB_CSS }} />
    </div>
  );
}

function BusinessCard({ business, health }) {
  const status = health?.status || '';
  const label = HEALTH_LABEL[status] || 'Not set';
  return (
    <article className="card">
      <div className="cardHead">
        <div>
          <h3>{business.name}</h3>
          <p className="line">{business.line}</p>
        </div>
      </div>
      <p className="health">
        <span className={`light ${status || 'unset'}`} aria-hidden="true" />
        <span><strong>{label}</strong>{status && health?.reason ? ` · ${health.reason}` : ''}</span>
      </p>
      <p className="updated">{status ? formatUpdated(health?.updatedAt) : 'Not updated yet'}</p>
      {business.connected ? (
        <>
          <div className="metrics">
            {METRICS.map(metric => (
              <a key={metric.key} className="metric" href={drillHref(business.key, metric.key)}>
                <strong>{Number(business.metrics?.[metric.key] || 0).toLocaleString('en-US')}</strong>
                <span>{metric.label}</span>
              </a>
            ))}
          </div>
          {business.key === 'radar' ? <p className="fine">Central time. New leads are the registry, plus trace, scout, and genesis rows not already in it.</p> : null}
          {business.warning ? <p className="fine">{business.warning}</p> : null}
        </>
      ) : (
        <p className="empty inCard">{business.reason || 'No data connected yet'}</p>
      )}
    </article>
  );
}

function NeedCard({ item, pending, onMark }) {
  const business = businessByKey(item.business);
  const done = item.status === 'done';
  return (
    <article className="card need">
      <p className="pill">{business?.name || item.business}</p>
      <h3>{item.title}</h3>
      <p className="detail">{item.detail}</p>
      <p className="meta">
        {item.createdAt ? `Added ${formatWhen(item.createdAt, false)}` : ''}
        {item.dueAt ? ` · Due ${formatWhen(item.dueAt, false)}` : ''}
      </p>
      {item.href ? <a className="openLink" href={item.href}>Open</a> : null}
      <button
        type="button"
        className={done ? 'action undo' : 'action'}
        disabled={pending}
        onClick={() => onMark(item, done ? 'open' : 'done')}
      >
        {pending ? 'Saving…' : (done ? 'Undo' : 'Done')}
      </button>
    </article>
  );
}

function Drill({ drill }) {
  if (!drill.business.connected) {
    return <p className="empty">{drill.business.reason || 'No data connected yet'}</p>;
  }
  const radarHref = drill.metric.key === 'replies' ? '/dashboard/radar?tab=replies' : '/dashboard/radar?tab=registry';
  return (
    <section aria-label={drill.metric.label}>
      {drill.business.key === 'radar' ? <a className="openLink block" href={radarHref}>Open in Radar</a> : null}
      {drill.records.length === 0 ? <p className="empty">Nothing in this list.</p> : null}
      <ul className="rows">
        {drill.records.map(row => {
          const body = (
            <>
              <strong>{row.title}</strong>
              {row.detail ? <span>{row.detail}</span> : null}
              {row.when ? <time>{formatWhen(row.when)}</time> : null}
            </>
          );
          return (
            <li key={row.id}>
              {row.href ? <a className="row" href={row.href}>{body}</a> : <div className="row">{body}</div>}
            </li>
          );
        })}
      </ul>
      {drill.pages > 1 ? (
        <div className="pager">
          {drill.page > 0 ? <a href={drillHref(drill.business.key, drill.metric.key, drill.page - 1)}>Previous</a> : <span>Previous</span>}
          <em>{drill.page + 1} / {drill.pages}</em>
          {drill.page < drill.pages - 1 ? <a href={drillHref(drill.business.key, drill.metric.key, drill.page + 1)}>Next</a> : <span>Next</span>}
        </div>
      ) : null}
    </section>
  );
}

const HUB_CSS = `
.hub-app{min-height:100vh;background:#F3F4F6;color:#0F172A;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
.hub-app *{box-sizing:border-box}
.hub-app a{color:inherit}
.hub-app .sidebar{position:fixed;inset:0 auto 0 0;width:min(280px,86vw);background:#fff;border-right:1px solid #E6E8EC;z-index:30;display:flex;flex-direction:column;transform:translateX(-105%);transition:transform .18s ease;padding-bottom:env(safe-area-inset-bottom)}
.hub-app .sidebar.open{transform:none}
.hub-app .logo{padding:20px 16px 12px;border-bottom:1px solid #E6E8EC}
.hub-app .section{margin:16px 16px 6px;font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#94A3B8}
.hub-app nav{display:flex;flex-direction:column;gap:4px;padding:0 10px;overflow:auto}
.hub-app nav a{display:flex;align-items:center;min-height:48px;padding:0 12px;border-radius:12px;text-decoration:none;font-weight:650;font-size:16px;color:#334155}
.hub-app nav a.active{background:#EEF4FF;color:#0057FF}
.hub-app .signout{margin-top:auto;min-height:48px;display:flex;align-items:center;padding:0 22px;text-decoration:none;color:#64748B;font-weight:700;border-top:1px solid #E6E8EC}
.hub-app .scrim{position:fixed;inset:0;border:0;background:rgba(15,23,42,.4);z-index:20}
.hub-app .main{min-width:0}
.hub-app .top{position:sticky;top:0;z-index:10;background:#0D1B2E;color:#fff;padding:calc(10px + env(safe-area-inset-top)) 14px 12px}
.hub-app .topRow{display:flex;align-items:center;gap:8px}
.hub-app .titles{flex:1;min-width:0}
.hub-app h1{margin:0;font-size:22px;letter-spacing:-.03em;line-height:1.1}
.hub-app .titles p{margin:2px 0 0;color:#CBD5E1;font-size:13px}
.hub-app .iconBtn{min-width:48px;min-height:44px;border-radius:12px;border:1px solid rgba(255,255,255,.18);background:transparent;color:#fff;font:inherit;font-size:14px;font-weight:700;text-decoration:none;display:inline-flex;align-items:center;justify-content:center;padding:0 10px}
.hub-app .jump{display:inline-flex;margin-top:10px;background:#0057FF;color:#fff;text-decoration:none;font-weight:800;border-radius:999px;padding:8px 12px;font-size:14px}
.hub-app .content{width:min(480px,100%);margin:0 auto;padding:16px 14px calc(28px + env(safe-area-inset-bottom))}
.hub-app h2{margin:6px 0 10px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#64748B}
.hub-app .card{background:#fff;border:1px solid #E6E8EC;border-radius:18px;padding:16px;margin:0 0 12px}
.hub-app .cardHead h3,.hub-app .need h3{margin:0;font-size:20px;letter-spacing:-.02em}
.hub-app .line{margin:2px 0 0;color:#64748B;font-size:14px}
.hub-app .health{display:flex;gap:8px;align-items:flex-start;margin:12px 0 0;font-size:15px;line-height:1.35}
.hub-app .light{width:12px;height:12px;border-radius:99px;margin-top:4px;flex:none}
.hub-app .light.green{background:#16A34A}
.hub-app .light.yellow{background:#EAB308}
.hub-app .light.red{background:#DC2626}
.hub-app .light.unset{background:#CBD5E1}
.hub-app .updated,.hub-app .fine,.hub-app .meta{color:#64748B;font-size:13px;margin:4px 0 0}
.hub-app .metrics{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px}
.hub-app .metric{display:flex;flex-direction:column;justify-content:center;min-height:76px;padding:10px 12px;border-radius:14px;background:#F8FAFC;text-decoration:none;border:1px solid #E6E8EC}
.hub-app .metric:active{background:#EEF4FF;border-color:#BFDBFE}
.hub-app .metric strong{font-size:30px;letter-spacing:-.04em;font-variant-numeric:tabular-nums;line-height:1}
.hub-app .metric span{margin-top:4px;font-size:13px;font-weight:700;color:#475569}
.hub-app .metric:last-child{grid-column:1 / -1}
.hub-app .empty{margin:0;padding:18px 8px;text-align:center;color:#64748B;font-size:16px;background:#F8FAFC;border-radius:14px}
.hub-app .empty.inCard{margin-top:14px}
.hub-app .note{margin:0 0 12px;color:#64748B;font-size:14px}
.hub-app .note.bad{color:#991B1B}
.hub-app .pill{display:inline-flex;margin:0 0 8px;padding:4px 10px;border-radius:999px;background:#EEF4FF;color:#1D4ED8;font-size:12px;font-weight:800}
.hub-app .detail{margin:6px 0 0;font-size:16px;line-height:1.4}
.hub-app .openLink{display:inline-flex;min-height:44px;align-items:center;font-weight:800;color:#0057FF;text-decoration:none}
.hub-app .openLink.block{margin-bottom:8px}
.hub-app .action{width:100%;min-height:52px;margin-top:12px;border:0;border-radius:14px;background:#0D1B2E;color:#fff;font:inherit;font-size:17px;font-weight:800}
.hub-app .action.undo{background:#fff;color:#0F172A;border:1px solid #CBD5E1}
.hub-app .action:disabled{opacity:.6}
.hub-app .showDone{width:100%;min-height:48px;border:0;background:transparent;color:#334155;font:inherit;font-weight:800;font-size:15px}
.hub-app .rows{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.hub-app .row{display:flex;flex-direction:column;gap:2px;min-height:64px;justify-content:center;padding:12px 14px;background:#fff;border:1px solid #E6E8EC;border-radius:16px;text-decoration:none}
.hub-app .row:active{background:#F8FAFC}
.hub-app .row strong{font-size:16px}
.hub-app .row span,.hub-app .row time{color:#64748B;font-size:13px}
.hub-app .pager{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:12px}
.hub-app .pager a,.hub-app .pager span{min-height:48px;min-width:108px;display:inline-flex;align-items:center;justify-content:center;border-radius:12px;background:#fff;border:1px solid #E6E8EC;text-decoration:none;font-weight:800}
.hub-app .pager span{color:#94A3B8}
.hub-app .pager em{font-style:normal;color:#64748B;font-variant-numeric:tabular-nums}
@media (min-width:880px){
  .hub-app .sidebar{transform:none;width:220px}
  .hub-app .scrim,.hub-app .menuBtn{display:none}
  .hub-app .main{margin-left:220px}
}
`;
