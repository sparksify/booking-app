import Link from 'next/link';
import { useState } from 'react';
import AppScreen from '@/components/shell/AppScreen';
import Icon from '@/components/shell/icons';
import { totalSpend } from '@/lib/data/costMath.mjs';
import type { BusinessPulse, HomeSnapshot, NeedItem, Project, ProjectStatus } from '@/lib/data/types';
import { formatAgo, formatCount, formatDate, formatDay } from './format';
import { sumSplits } from './CostsScreen';
import { SplitBar } from './costUi';
import { formatMoney } from './format';
import { Empty, HealthDot, Pill, Section, healthLabel } from './ui';

interface Props {
  snapshot: HomeSnapshot;
  perms?: Record<string, boolean> | null;
  navOrder?: string[] | null;
  platformLogo?: string | null;
}

const BUSINESS_NAMES: Record<string, string> = { radar: 'RADAR', kanso: 'KANSO', deal_flow: 'Deal Flow' };

function metric(business: BusinessPulse | undefined, key: string): number {
  return business?.metrics.find(item => item.key === key)?.value ?? 0;
}

export default function HomeScreen({ snapshot, perms, navOrder, platformLogo }: Props) {
  const [needs, setNeeds] = useState<NeedItem[]>(snapshot.needs);
  const [showDone, setShowDone] = useState(false);

  const open = needs.filter(item => item.status === 'open');
  const done = needs.filter(item => item.status === 'done');
  const radar = snapshot.businesses.find(item => item.key === 'radar');
  const kanso = snapshot.businesses.find(item => item.key === 'kanso');
  const weekSpend = sumSplits((snapshot.costs?.teams || []).map(team => team.weekSpend));
  const mtdSpend = sumSplits((snapshot.costs?.teams || []).map(team => team.mtdSpend));

  function mark(id: string, status: 'open' | 'done') {
    setNeeds(current => current.map(item => (item.id === id ? { ...item, status } : item)));
  }

  return (
    <AppScreen title="Home" subtitle={formatDay(snapshot.generatedAt)} activeHref="/dashboard/hub" perms={perms} navOrder={navOrder} platformLogo={platformLogo}>
      <div className="kx-demo-note" role="note">Sample data. Live numbers are not connected to this screen yet.</div>

      <div className="kx-summary" aria-label="Today at a glance">
        <a className="kx-summary-item" href="#needs">
          <strong>{open.length}</strong>
          <span>{open.length === 1 ? 'needs you' : 'need you'}</span>
        </a>
        <Link className="kx-summary-item" href="/dashboard/radar?tab=replies">
          <strong>{formatCount(metric(radar, 'replies'))}</strong>
          <span>RADAR replies</span>
        </Link>
        <Link className="kx-summary-item" href="/dashboard/bookings">
          <strong>{formatCount(metric(kanso, 'booked'))}</strong>
          <span>Booked today</span>
        </Link>
      </div>

      <div id="needs">
        <Section title="Needs Steve" count={open.length}>
          {open.length === 0 ? <Empty>Nothing needs you right now.</Empty> : null}
          <ul className="kx-stack">
            {open.map(item => (
              <NeedCard key={item.id} item={item} from={snapshot.generatedAt} onMark={mark} />
            ))}
          </ul>
          {done.length > 0 ? (
            <>
              <button type="button" className="kx-text-btn" aria-expanded={showDone} onClick={() => setShowDone(value => !value)}>
                {showDone ? 'Hide done' : `Done · ${done.length}`}
              </button>
              {showDone ? (
                <ul className="kx-stack">
                  {done.map(item => (
                    <NeedCard key={item.id} item={item} from={snapshot.generatedAt} onMark={mark} />
                  ))}
                </ul>
              ) : null}
            </>
          ) : null}
        </Section>
      </div>

      <Section title="Projects" count={snapshot.projects.filter(project => project.status !== 'Done').length}>
        <ul className="kx-list kx-card">
          {snapshot.projects.map(project => (
            <ProjectRow key={project.id} project={project} />
          ))}
        </ul>
      </Section>

      {snapshot.costs ? (
        <Section title="Costs">
          <Link href="/dashboard/costs" className="kx-card kx-business">
            <div className="kx-business-head">
              <div>
                <p className="kx-eyebrow">This week, all teams</p>
                <p className="kx-big">{formatMoney(totalSpend(weekSpend))}</p>
              </div>
              <Icon name="chevron" size={18} className="kx-muted-icon" />
            </div>
            <SplitBar split={weekSpend} legend={false} />
            <p className="kx-meta">{snapshot.costs.monthLabel} to date: {formatMoney(totalSpend(mtdSpend))}. Tap for each team.</p>
          </Link>
        </Section>
      ) : null}

      <Section title="Businesses">
        <ul className="kx-stack">
          {snapshot.businesses.map(business => (
            <li key={business.key}>
              <BusinessCard business={business} from={snapshot.generatedAt} />
            </li>
          ))}
        </ul>
      </Section>

      <p className="kx-footnote">
        Looking for the live numbers? <Link href="/dashboard/hub/classic">Open the classic Hub</Link>.
      </p>
    </AppScreen>
  );
}

const STATUS_TONE: Record<ProjectStatus, 'neutral' | 'accent' | 'bad' | 'warn' | 'good'> = {
  'Not started': 'neutral',
  'In progress': 'accent',
  Blocked: 'bad',
  'In review': 'warn',
  Done: 'good',
};

function ProjectRow({ project }: { project: Project }) {
  const body = (
    <>
      <span className="kx-list-text kx-project">
        <strong>{project.name}</strong>
        <small>
          {project.eta ? `ETA ${project.eta}` : 'No ETA'}
          {project.blocker ? ` · Blocker: ${project.blocker}` : ''}
        </small>
      </span>
      <Pill tone={STATUS_TONE[project.status]}>{project.status}</Pill>
    </>
  );
  return (
    <li>
      {project.link ? <Link href={project.link} className="kx-list-row kx-list-link">{body}</Link> : <div className="kx-list-row">{body}</div>}
    </li>
  );
}

function NeedCard({ item, from, onMark }: { item: NeedItem; from: string; onMark: (id: string, status: 'open' | 'done') => void }) {
  const finished = item.status === 'done';
  return (
    <li className="kx-card kx-need" data-done={finished}>
      <Pill tone="accent">{BUSINESS_NAMES[item.business] || item.business}</Pill>
      <h3>{item.title}</h3>
      <p className="kx-detail">{item.detail}</p>
      <p className="kx-meta">
        Added {formatAgo(item.createdAt, from)}
        {item.dueAt ? ` · Due ${formatDate(item.dueAt)}` : ''}
      </p>
      <div className="kx-actions">
        {item.href ? <Link href={item.href} className="kx-btn kx-btn-quiet">Open</Link> : null}
        <button type="button" className={finished ? 'kx-btn kx-btn-quiet' : 'kx-btn kx-btn-primary'} onClick={() => onMark(item.id, finished ? 'open' : 'done')}>
          {finished ? 'Undo' : <><Icon name="check" size={18} />Done</>}
        </button>
      </div>
    </li>
  );
}

function BusinessCard({ business, from }: { business: BusinessPulse; from: string }) {
  return (
    <Link href={business.href} className="kx-card kx-business">
      <div className="kx-business-head">
        <div>
          <h3>{business.name}</h3>
          <p className="kx-line">{business.line}</p>
        </div>
        <Icon name="chevron" size={18} className="kx-muted-icon" />
      </div>
      {business.connected ? (
        <>
          <p className="kx-health">
            <HealthDot status={business.health.status} />
            <span><strong>{healthLabel(business.health.status)}</strong>{business.health.reason ? ` · ${business.health.reason}` : ''}</span>
          </p>
          <dl className="kx-metrics">
            {business.metrics.map(item => (
              <div key={item.key}>
                <dt>{item.label}</dt>
                <dd>{formatCount(item.value)}</dd>
              </div>
            ))}
          </dl>
          {business.health.updatedAt ? <p className="kx-meta">Updated {formatAgo(business.health.updatedAt, from)}</p> : null}
        </>
      ) : (
        <p className="kx-nodata">{business.reason || 'No data yet'}</p>
      )}
    </Link>
  );
}
