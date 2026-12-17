import Link from 'next/link';
import AppScreen from '@/components/shell/AppScreen';
import Icon from '@/components/shell/icons';
import { Empty, Section, type ShellProps } from '@/components/app/ui';
import { formatAgo } from '@/components/app/format';
import { SampleBanner } from './bits';
import type { CommandSnapshot } from './types';

interface Props extends ShellProps {
  snapshot: CommandSnapshot;
}

export default function TeamScreen({ snapshot, perms, navOrder, platformLogo }: Props) {
  return (
    <AppScreen
      title="Team"
      subtitle={`${snapshot.agents.length} agents`}
      activeHref="/dashboard/hub/team"
      perms={perms}
      navOrder={navOrder}
      platformLogo={platformLogo}
    >
      <SampleBanner sample={snapshot.sample} />
      <Section title="Everyone">
        {snapshot.agents.length === 0 ? <Empty>No agents yet.</Empty> : null}
        <ul className="kx-list kx-card">
          {snapshot.agents.map(agent => (
            <li key={agent.id}>
              <Link href={`/dashboard/hub/team/${agent.id}`} className="kx-list-row kx-list-link">
                <span className="kx-list-text">
                  <strong>{agent.name}</strong>
                  <small>
                    {agent.role}
                    {agent.projects.length ? ` · ${agent.projects.map(project => project.name).join(', ')}` : ''}
                  </small>
                  <small>{agent.currentWork || 'No current work noted'}</small>
                </span>
                <span className="kx-when">{agent.lastActiveAt ? formatAgo(agent.lastActiveAt, snapshot.generatedAt) : 'No activity'}</span>
                <Icon name="chevron" size={18} className="kx-muted-icon" />
              </Link>
            </li>
          ))}
        </ul>
      </Section>
    </AppScreen>
  );
}
