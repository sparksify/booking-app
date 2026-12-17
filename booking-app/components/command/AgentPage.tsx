import Link from 'next/link';
import AppScreen from '@/components/shell/AppScreen';
import { Empty, Pill, Section, type ShellProps } from '@/components/app/ui';
import { formatAgo, formatDate } from '@/components/app/format';
import { ActivityRow, SampleBanner } from './bits';
import type { CommandAgent, CommandSnapshot } from './types';

interface Props extends ShellProps {
  snapshot: CommandSnapshot;
  agent: CommandAgent;
}

export default function AgentPage({ snapshot, agent, perms, navOrder, platformLogo }: Props) {
  const mine = snapshot.activity.filter(entry => entry.agentId === agent.id);
  const deliverables = mine.filter(entry => entry.kind === 'deliverable');
  const recent = deliverables.length ? deliverables : mine;

  return (
    <AppScreen
      title={agent.name}
      subtitle={agent.role}
      activeHref="/dashboard/hub/team"
      back={{ href: '/dashboard/hub/team', label: 'Team' }}
      perms={perms}
      navOrder={navOrder}
      platformLogo={platformLogo}
    >
      <SampleBanner sample={snapshot.sample} />

      <section className="kx-card" aria-label="Current work">
        <p className="kx-eyebrow">Right now</p>
        <p className="kx-detail">{agent.currentWork || 'No current work noted.'}</p>
        <p className="kx-meta">
          {agent.lastActiveAt ? `Last active ${formatAgo(agent.lastActiveAt, snapshot.generatedAt)} · ${formatDate(agent.lastActiveAt)}` : 'No activity time yet'}
        </p>
      </section>

      <Section title="Projects" count={agent.projects.length}>
        {agent.projects.length === 0 ? <Empty>Not assigned to a project.</Empty> : null}
        <ul className="kx-list kx-card">
          {agent.projects.map(project => (
            <li key={project.id}>
              <Link href={`/dashboard/hub/projects/${project.id}`} className="kx-list-row kx-list-link">
                <span className="kx-list-text"><strong>{project.name}</strong></span>
                <Pill>Open</Pill>
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Recent deliverables">
        {recent.length === 0 ? <Empty>No recent deliverables.</Empty> : null}
        <ul className="kx-list kx-card">
          {recent.map(entry => (
            <li key={entry.id}><ActivityRow entry={entry} from={snapshot.generatedAt} /></li>
          ))}
        </ul>
      </Section>
    </AppScreen>
  );
}
