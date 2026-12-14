import { useState } from 'react';
import AppScreen from '@/components/shell/AppScreen';
import type { Experiment, ExperimentDecision, ExperimentsSnapshot } from '@/lib/data/types';
import { formatDate, formatDollars } from './format';
import { ExampleNote, Pill, Progress, type ShellProps } from './ui';

interface Props extends ShellProps {
  snapshot: ExperimentsSnapshot;
}

const DECISIONS: Array<{ key: ExperimentDecision; label: string; done: string }> = [
  { key: 'scale', label: 'Scale', done: 'Scale it' },
  { key: 'continue', label: 'Continue', done: 'Keep going' },
  { key: 'kill', label: 'Kill', done: 'Killed' },
];

export default function ExperimentsScreen({ snapshot, perms, navOrder, platformLogo }: Props) {
  const [chosen, setChosen] = useState<Record<string, ExperimentDecision | undefined>>({});

  return (
    <AppScreen title="Business Experiments" subtitle="Every bet has a budget, a test and a deadline" activeHref="/dashboard/experiments" perms={perms} navOrder={navOrder} platformLogo={platformLogo}>
      <ExampleNote>Experiments are not stored yet, so a decision only changes this screen.</ExampleNote>
      <ul className="kx-stack">
        {snapshot.experiments.map(item => (
          <ExperimentCard
            key={item.id}
            item={item}
            generatedAt={snapshot.generatedAt}
            decision={chosen[item.id]}
            onDecide={decision => setChosen(current => ({ ...current, [item.id]: decision }))}
          />
        ))}
      </ul>
    </AppScreen>
  );
}

function ExperimentCard({ item, generatedAt, decision, onDecide }: { item: Experiment; generatedAt: string; decision: ExperimentDecision | undefined; onDecide: (decision: ExperimentDecision | undefined) => void }) {
  const daysLeft = Math.max(0, Math.round((new Date(item.deadline).getTime() - new Date(generatedAt).getTime()) / 86400000));
  const recommended = DECISIONS.find(option => option.key === item.recommendation);
  return (
    <li className="kx-card">
      <div className="kx-need-top">
        <h3>{item.name}</h3>
        <Pill tone={item.stage === 'Planning' ? 'neutral' : item.stage === 'Development' ? 'accent' : 'warn'}>{item.stage}</Pill>
      </div>
      <p className="kx-detail"><strong>Hypothesis.</strong> {item.hypothesis}</p>
      <p className="kx-detail"><strong>Success.</strong> {item.successCriteria}</p>
      <div className="kx-spend">
        <Progress value={item.spent / item.budget} label={`${item.name} budget used`} />
        <p className="kx-meta">{formatDollars(item.spent)} of {formatDollars(item.budget)} budget · deadline {formatDate(item.deadline)} ({daysLeft} days)</p>
      </div>
      {recommended ? <p className="kx-meta">Donna recommends: <strong>{recommended.label}</strong></p> : null}
      {decision ? (
        <div className="kx-actions">
          <span className="kx-outcome">{DECISIONS.find(option => option.key === decision)?.done}</span>
          <button type="button" className="kx-btn kx-btn-quiet" onClick={() => onDecide(undefined)}>Undo</button>
        </div>
      ) : (
        <div className="kx-actions">
          {DECISIONS.map(option => (
            <button key={option.key} type="button" className={option.key === 'kill' ? 'kx-btn kx-btn-danger' : option.key === item.recommendation ? 'kx-btn kx-btn-primary' : 'kx-btn kx-btn-quiet'} onClick={() => onDecide(option.key)}>
              {option.label}
            </button>
          ))}
        </div>
      )}
    </li>
  );
}
