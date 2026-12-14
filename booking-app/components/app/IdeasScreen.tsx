import AppScreen from '@/components/shell/AppScreen';
import type { IdeaSource, IdeaStatus, IdeasSnapshot } from '@/lib/data/types';
import { formatAgo } from './format';
import { ExampleNote, Pill, type ShellProps } from './ui';

interface Props extends ShellProps {
  snapshot: IdeasSnapshot;
}

const SOURCE_LABEL: Record<IdeaSource, string> = { idea: 'Idea', video: 'Video', transcript: 'Transcript', observation: 'Observation' };
const STATUS_TONE: Record<IdeaStatus, 'neutral' | 'accent' | 'good'> = { Parked: 'neutral', Researching: 'accent', Promoted: 'good' };

export default function IdeasScreen({ snapshot, perms, navOrder, platformLogo }: Props) {
  return (
    <AppScreen title="Idea Vault" subtitle="Donna sorts and parks. A new idea is not a project." activeHref="/dashboard/ideas" perms={perms} navOrder={navOrder} platformLogo={platformLogo}>
      <ExampleNote>Captured ideas are not stored yet. The + button on every screen is where they will start.</ExampleNote>
      <ul className="kx-stack">
        {snapshot.ideas.map(idea => (
          <li key={idea.id} className="kx-card">
            <div className="kx-need-top">
              <Pill tone="accent">{idea.category}</Pill>
              <Pill tone={STATUS_TONE[idea.status]}>{idea.status}</Pill>
            </div>
            <h3>{idea.title}</h3>
            <p className="kx-detail">{idea.note}</p>
            <p className="kx-meta">{SOURCE_LABEL[idea.source]} · captured {formatAgo(idea.capturedAt, snapshot.generatedAt)}</p>
          </li>
        ))}
      </ul>
    </AppScreen>
  );
}
