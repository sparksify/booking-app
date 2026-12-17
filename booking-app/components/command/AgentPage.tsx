import Link from 'next/link';
import { useState } from 'react';
import { formatAgo, formatDate } from '@/components/app/format';
import type { ShellProps } from '@/components/app/ui';
import { SampleBanner, Timeline, matches } from './bits';
import CommandFrame from './CommandFrame';
import type { CommandAgent, CommandSnapshot } from './types';

interface Props extends ShellProps {
  snapshot: CommandSnapshot;
  agent: CommandAgent;
}

export default function AgentPage({ snapshot, agent, perms, navOrder, platformLogo }: Props) {
  const [query, setQuery] = useState('');
  const mine = snapshot.activity.filter(entry => entry.agentId === agent.id && matches(query, entry.title, entry.detail, entry.projectName));
  const deliverables = mine.filter(entry => entry.kind === 'deliverable');
  const recent = deliverables.length ? deliverables : mine;
  const projects = agent.projects.filter(project => matches(query, project.name));

  return (
    <CommandFrame
      title={agent.name}
      activeHref="/dashboard/hub/team"
      record
      back={{ href: '/dashboard/hub/team', label: 'Team' }}
      query={query}
      onQuery={setQuery}
      placeholder={`Search ${agent.name}`}
      perms={perms}
      navOrder={navOrder}
      platformLogo={platformLogo}
    >
      <SampleBanner sample={snapshot.sample} />
      <section className="cc-record" aria-label="Agent">
        <p className="cc-kicker">Agent</p>
        <h1>{agent.name}</h1>
        <p className="cc-summary">{agent.role}</p>
        <dl className="cc-fields">
          <div><dt>Current work</dt><dd>{agent.currentWork || '—'}</dd></div>
          <div><dt>Last active</dt><dd>{agent.lastActiveAt ? `${formatAgo(agent.lastActiveAt, snapshot.generatedAt)} · ${formatDate(agent.lastActiveAt)}` : '—'}</dd></div>
          <div><dt>Projects</dt><dd>{agent.projects.length}</dd></div>
        </dl>
      </section>

      <section className="cc-section" aria-label="Projects">
        <h2 className="cc-kicker">Projects</h2>
        {projects.length === 0 ? <p className="cc-empty cc-panel">Not assigned to a project.</p> : (
          <ul className="cc-inbox cc-panel">
            {projects.map(project => (
              <li key={project.id}>
                <Link href={`/dashboard/hub/projects/${project.id}`} className="cc-inbox-row">
                  <strong>{project.name}</strong>
                  <span className="cc-link">Open</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="cc-section" aria-label="Recent deliverables">
        <h2 className="cc-kicker">Recent deliverables</h2>
        <Timeline entries={recent} from={snapshot.generatedAt} />
      </section>
    </CommandFrame>
  );
}
