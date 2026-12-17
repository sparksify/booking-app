import Link from 'next/link';
import AppScreen from '@/components/shell/AppScreen';
import Icon from '@/components/shell/icons';
import { Empty, Pill, Section, type ShellProps } from '@/components/app/ui';
import { formatAgo, formatDate } from '@/components/app/format';
import { ActivityRow, DocRow, NeedBlock, ProjectChips, SampleBanner } from './bits';
import type { CommandProject, CommandSnapshot } from './types';

interface Props extends ShellProps {
  snapshot: CommandSnapshot;
  project: CommandProject;
}

const TONE = { on_track: 'good', watch: 'warn', paused: 'neutral', done: 'accent' } as const;

export default function ProjectPage({ snapshot, project, perms, navOrder, platformLogo }: Props) {
  const needs = snapshot.items.filter(item => item.projectId === project.id && item.status === 'open');
  const answered = snapshot.items.filter(item => item.projectId === project.id && item.status === 'answered');
  const activity = snapshot.activity.filter(entry => entry.projectId === project.id);
  const documents = snapshot.documents.filter(doc => doc.projectId === project.id);

  return (
    <AppScreen
      title={project.name}
      subtitle={project.summary}
      activeHref="/dashboard/hub/projects"
      back={{ href: '/dashboard/hub/projects', label: 'Projects' }}
      perms={perms}
      navOrder={navOrder}
      platformLogo={platformLogo}
    >
      <SampleBanner sample={snapshot.sample} />
      <ProjectChips projects={snapshot.projects} current={project.id} />

      <section className="kx-card" aria-label="Status">
        <div className="kx-pills">
          <Pill tone={TONE[project.status]}>{project.statusLabel}</Pill>
          {project.blocked ? <Pill tone="bad">Blocked</Pill> : null}
        </div>
        {project.goal ? <p className="kx-detail">{project.goal}</p> : null}
        <p className="kx-meta">
          {project.ownerName ? `Owner · ${project.ownerName}` : 'No owner yet'}
          {project.nextMilestone ? ` · ${project.nextMilestone}` : ''}
          {project.nextDueAt ? ` · Due ${formatDate(project.nextDueAt)}` : ''}
        </p>
        {project.blocked ? <p className="kx-blocked">{project.blockedReason || 'Blocked'}</p> : null}
      </section>

      <Section title="Needs you" count={needs.length}>
        {needs.length === 0 ? <Empty>Nothing on this project needs you.</Empty> : null}
        <ul className="kx-stack">
          {needs.map(item => (
            <li key={item.id}><NeedBlock item={item} from={snapshot.generatedAt} /></li>
          ))}
        </ul>
        {answered.length > 0 ? (
          <ul className="kx-stack kx-answered">
            {answered.map(item => (
              <li key={item.id}><NeedBlock item={item} from={snapshot.generatedAt} /></li>
            ))}
          </ul>
        ) : null}
      </Section>

      <Section title="Agents" count={project.agents.length}>
        {project.agents.length === 0 ? <Empty>No agents assigned.</Empty> : null}
        <ul className="kx-list kx-card">
          {project.agents.map(agent => (
            <li key={agent.id}>
              <Link href={`/dashboard/hub/team/${agent.id}`} className="kx-list-row kx-list-link">
                <span className="kx-list-text">
                  <strong>{agent.name}</strong>
                  <small>{agent.roleOnProject} · {agent.currentWork || 'No current work noted'}</small>
                </span>
                <span className="kx-when">{agent.lastActiveAt ? formatAgo(agent.lastActiveAt, snapshot.generatedAt) : ''}</span>
                <Icon name="chevron" size={18} className="kx-muted-icon" />
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Recent activity">
        {activity.length === 0 ? <Empty>No recent activity.</Empty> : null}
        <ul className="kx-list kx-card">
          {activity.map(entry => (
            <li key={entry.id}><ActivityRow entry={entry} from={snapshot.generatedAt} /></li>
          ))}
        </ul>
      </Section>

      <Section title="Documents" count={documents.length}>
        {documents.length === 0 ? <Empty>No documents yet.</Empty> : null}
        <ul className="kx-list kx-card">
          {documents.map(doc => (
            <li key={doc.id}><DocRow doc={doc} /></li>
          ))}
        </ul>
      </Section>
    </AppScreen>
  );
}
