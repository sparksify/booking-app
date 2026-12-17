import Link from 'next/link';
import { useState } from 'react';
import { formatAgo, formatDate } from '@/components/app/format';
import type { ShellProps } from '@/components/app/ui';
import { InboxList, OutLink, ProjectStatus, SampleBanner, StatusTag, Timeline, formatDocDate, matches } from './bits';
import CommandFrame from './CommandFrame';
import type { CommandProject, CommandSnapshot } from './types';

interface Props extends ShellProps {
  snapshot: CommandSnapshot;
  project: CommandProject;
}

const TABS = ['Activity', 'Agents', 'Open items', 'Documents'] as const;

export default function ProjectPage({ snapshot, project, perms, navOrder, platformLogo }: Props) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<(typeof TABS)[number]>('Activity');
  const needs = snapshot.items.filter(item => item.projectId === project.id && item.status === 'open' && matches(query, item.ask, item.recommendation));
  const answered = snapshot.items.filter(item => item.projectId === project.id && item.status === 'answered' && matches(query, item.ask, item.answer));
  const activity = snapshot.activity.filter(entry => entry.projectId === project.id && matches(query, entry.title, entry.detail, entry.agentName));
  const agents = project.agents.filter(agent => matches(query, agent.name, agent.role, agent.currentWork, agent.roleOnProject));
  const documents = snapshot.documents.filter(doc => doc.projectId === project.id && matches(query, doc.title, doc.typeLabel));

  return (
    <CommandFrame
      title={project.name}
      activeHref="/dashboard/hub/projects"
      record
      back={{ href: '/dashboard/hub/projects', label: 'Projects' }}
      query={query}
      onQuery={setQuery}
      placeholder={`Search ${project.name}`}
      perms={perms}
      navOrder={navOrder}
      platformLogo={platformLogo}
    >
      <SampleBanner sample={snapshot.sample} />
      <section className="cc-record" aria-label="Record">
        <div className="cc-record-top">
          <div>
            <p className="cc-kicker">Project</p>
            <h1>{project.name}</h1>
          </div>
          <ProjectStatus project={project} />
        </div>
        {project.summary ? <p className="cc-summary">{project.summary}</p> : null}
        <dl className="cc-fields">
          <div><dt>Owner</dt><dd>{project.ownerName ? <Link className="cc-link" href={`/dashboard/hub/team/${project.ownerAgentId}`}>{project.ownerName}</Link> : '—'}</dd></div>
          <div><dt>Status</dt><dd>{project.statusLabel}</dd></div>
          <div><dt>Next step</dt><dd>{project.nextMilestone || '—'}</dd></div>
          <div><dt>Due</dt><dd>{project.nextDueAt ? formatDate(project.nextDueAt) : '—'}</dd></div>
        </dl>
        {project.goal ? <p className="cc-summary">{project.goal}</p> : null}
        {project.blocked && project.blockedReason ? <p className="cc-summary">{project.blockedReason}</p> : null}
      </section>

      <div className="cc-tabs" role="tablist" aria-label="Project sections">
        {TABS.map(name => (
          <button key={name} type="button" className="cc-tab" role="tab" aria-selected={tab === name} onClick={() => setTab(name)}>
            {name}
          </button>
        ))}
      </div>

      <div className="cc-tabpanel" role="tabpanel">
        {tab === 'Activity' ? <Timeline entries={activity} from={snapshot.generatedAt} /> : null}
        {tab === 'Agents' ? (
          agents.length === 0 ? <p className="cc-empty cc-panel">No agents assigned.</p> : (
            <div className="cc-panel cc-table-wrap">
              <table className="cc-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Role</th>
                    <th>Current work</th>
                    <th>Last update</th>
                  </tr>
                </thead>
                <tbody>
                  {agents.map(agent => (
                    <tr key={agent.id}>
                      <td className="cc-cell-name"><Link className="cc-name" href={`/dashboard/hub/team/${agent.id}`}>{agent.name}</Link></td>
                      <td className="cc-cell-status">{agent.roleOnProject}</td>
                      <td className="cc-cell-sub cc-wrap" data-label="Work">{agent.currentWork || '—'}</td>
                      <td className="cc-cell-sub" data-label="Updated">{agent.lastActiveAt ? formatAgo(agent.lastActiveAt, snapshot.generatedAt) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}
        {tab === 'Open items' ? (
          <>
            <InboxList items={needs} from={snapshot.generatedAt} />
            {answered.length > 0 ? (
              <div style={{ marginTop: 16 }}>
                <p className="cc-kicker">Answered</p>
                <InboxList items={answered} from={snapshot.generatedAt} />
              </div>
            ) : null}
          </>
        ) : null}
        {tab === 'Documents' ? (
          documents.length === 0 ? <p className="cc-empty cc-panel">No documents yet.</p> : (
            <div className="cc-panel cc-table-wrap">
              <table className="cc-table">
                <thead>
                  <tr><th>Title</th><th>Type</th><th>Date</th><th /></tr>
                </thead>
                <tbody>
                  {documents.map(doc => (
                    <tr key={doc.id}>
                      <td className="cc-cell-name">{doc.title}</td>
                      <td className="cc-cell-status"><StatusTag label={doc.typeLabel} tone="neutral" /></td>
                      <td className="cc-cell-sub" data-label="Date">{doc.docDate ? formatDocDate(doc.docDate) : '—'}</td>
                      <td><OutLink href={doc.href} className="cc-link">Open</OutLink></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}
      </div>
    </CommandFrame>
  );
}
