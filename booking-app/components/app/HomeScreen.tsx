import Link from 'next/link';
import { useState } from 'react';
import AppScreen from '@/components/shell/AppScreen';
import Icon from '@/components/shell/icons';
import type { DecisionAction, Executive, HomeSnapshot, IncomeStage, NeedItem } from '@/lib/data/types';
import NeedCard from './NeedCard';
import { formatDay, formatDollars, formatMoney, greetingFor } from './format';
import { Empty, ExampleNote, HealthDot, Pill, Progress, Section, healthLabel, type ShellProps } from './ui';

interface Props extends ShellProps {
  snapshot: HomeSnapshot;
}

const STAGE_TONE: Record<IncomeStage, 'neutral' | 'accent' | 'warn' | 'good'> = {
  Planning: 'neutral',
  Experiment: 'warn',
  Development: 'accent',
  Live: 'good',
};

export default function HomeScreen({ snapshot, perms, navOrder, platformLogo }: Props) {
  const [needs, setNeeds] = useState<NeedItem[]>(snapshot.needs);
  const [showDone, setShowDone] = useState(false);

  const open = needs.filter(item => item.status === 'open');
  const done = needs.filter(item => item.status === 'done');
  const { executive } = snapshot;

  function act(id: string, action: DecisionAction) {
    setNeeds(current => current.map(item => (item.id === id ? { ...item, status: 'done', outcome: actionOutcome(action) } : item)));
  }

  function undo(id: string) {
    setNeeds(current => current.map(item => (item.id === id ? { ...item, status: 'open', outcome: null } : item)));
  }

  return (
    <AppScreen
      title={`${greetingFor(snapshot.generatedAt)}, Steve.`}
      subtitle={`Your executive briefing · ${formatDay(snapshot.generatedAt)}`}
      activeHref="/dashboard/hub"
      perms={perms}
      navOrder={navOrder}
      platformLogo={platformLogo}
    >
      <ExampleNote>Live numbers and decision records are not connected yet, so a tap only changes this screen.</ExampleNote>

      {executive ? (
        <div className="kx-kpis" aria-label="Key numbers">
          {executive.kpis.map(tile => (
            <div key={tile.key} className="kx-kpi">
              <span className="kx-kpi-label">{tile.label}</span>
              <strong>{tile.kind === 'money' ? formatDollarsOrCents(tile.value) : tile.value}</strong>
              <span className="kx-kpi-note">{tile.note}</span>
              {tile.progress !== null ? <Progress value={tile.progress} label={tile.label} /> : null}
            </div>
          ))}
        </div>
      ) : null}

      <div id="needs">
        <Section title="Needs Steve" count={open.length}>
          {open.length === 0 ? <Empty>Nothing needs you right now.</Empty> : null}
          <ul className="kx-stack">
            {open.map(item => (
              <NeedCard key={item.id} item={item} from={snapshot.generatedAt} onAct={act} onUndo={undo} />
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
                    <NeedCard key={item.id} item={item} from={snapshot.generatedAt} onAct={act} onUndo={undo} />
                  ))}
                </ul>
              ) : null}
            </>
          ) : null}
        </Section>
      </div>

      {executive ? <ExecutiveBlocks executive={executive} /> : null}

      <p className="kx-footnote">
        Looking for the live numbers? <Link href="/dashboard/hub/classic">Open the classic Hub</Link>.
      </p>
    </AppScreen>
  );
}

function actionOutcome(action: DecisionAction): string {
  const past: Record<string, string> = { approve: 'Approved', decline: 'Declined', reply: 'Reply queued', redirect: 'Redirected' };
  return past[action.key] || action.label;
}

function formatDollarsOrCents(value: number): string {
  return value >= 1000 || Number.isInteger(value) ? formatDollars(value) : formatMoney(value);
}

function ExecutiveBlocks({ executive }: { executive: Executive }) {
  const { income } = executive;
  const goalProgress = income.goalMonthly ? income.netThisMonth / income.goalMonthly : 0;
  const currentPhase = income.phases.find(phase => income.netThisMonth < phase.monthlyTarget) || income.phases[income.phases.length - 1];

  return (
    <>
      <Section title="Today’s Big Three">
        <ol className="kx-big-three kx-card">
          {executive.bigThree.map((item, index) => {
            const body = (
              <>
                <span className="kx-rank" aria-hidden="true">{index + 1}</span>
                <span className="kx-list-text">
                  <strong>{item.title}</strong>
                  <small>{item.why}</small>
                </span>
                {item.valueUsd ? <span className="kx-value">{formatDollars(item.valueUsd)}</span> : null}
              </>
            );
            return (
              <li key={item.id}>
                {item.href ? <Link href={item.href} className="kx-list-row kx-list-link">{body}</Link> : <div className="kx-list-row">{body}</div>}
              </li>
            );
          })}
        </ol>
      </Section>

      <Section title="Business health">
        <ul className="kx-list kx-card">
          {executive.health.map(row => (
            <li key={row.key}>
              <Link href={row.href} className="kx-list-row kx-list-link">
                <HealthDot status={row.status} />
                <span className="kx-list-text">
                  <strong>{row.name}</strong>
                  <small>{healthLabel(row.status)} · {row.line}</small>
                </span>
                <Icon name="chevron" size={18} className="kx-muted-icon" />
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Donna’s morning briefing">
        <div className="kx-card">
          <p className="kx-briefing">{executive.briefing.text}</p>
          <p className="kx-meta">
            {executive.briefing.readyForReview} ready for review · {executive.briefing.movingWithoutYou} moving without you
          </p>
        </div>
      </Section>

      <Section title="Independent Income Tracker">
        <div className="kx-card">
          <p className="kx-eyebrow">{income.monthLabel}, net</p>
          <p className="kx-big">{formatDollars(income.netThisMonth)} <span>of {formatDollars(income.goalMonthly)} a month</span></p>
          <Progress value={goalProgress} label="Progress to the monthly goal" />
          <ol className="kx-phases">
            {income.phases.map(phase => {
              const reached = income.netThisMonth >= phase.monthlyTarget;
              return (
                <li key={phase.id} data-reached={reached} data-current={phase.id === currentPhase.id && !reached}>
                  <span className="kx-phase-mark" aria-hidden="true">{reached ? <Icon name="check" size={14} /> : null}</span>
                  <span className="kx-list-text">
                    <strong>{phase.label} · {formatDollars(phase.monthlyTarget)} a month</strong>
                    <small>{phase.detail}</small>
                  </span>
                </li>
              );
            })}
          </ol>
          <h3 className="kx-subhead">Income engines</h3>
          <ul className="kx-list kx-inset">
            {income.engines.map(engine => (
              <li key={engine.id}>
                <div className="kx-list-row">
                  <span className="kx-list-text">
                    <strong>{engine.name}</strong>
                    <small>{engine.netThisMonth ? `${formatDollars(engine.netThisMonth)} net this month` : 'No income yet'}</small>
                  </span>
                  <Pill tone={STAGE_TONE[engine.stage]}>{engine.stage}</Pill>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </Section>
    </>
  );
}
