import Link from 'next/link';
import { useState } from 'react';
import { formatAgo, formatDate, formatDay, greetingFor } from '@/components/app/format';
import type { ShellProps } from '@/components/app/ui';
import { DataTable, InboxList, ProjectStatus, SampleBanner, Timeline, lastTouch, matches, useTableSort } from './bits';
import CommandFrame from './CommandFrame';
import DailyBriefing from './DailyBriefing';
import type { CommandSnapshot } from './types';

interface Props extends ShellProps {
  snapshot: CommandSnapshot;
}

export default function CommandHome({ snapshot, perms, navOrder, platformLogo }: Props) {
  const [query, setQuery] = useState('');
  const sort = useTableSort();
  const open = snapshot.items.filter(item => item.status === 'open' && matches(query, item.projectName, item.ask, item.recommendation));
  const projects = sort.ordered(
    snapshot.projects.filter(project => matches(query, project.name, project.ownerName, project.nextMilestone, project.statusLabel)),
    project => {
      if (sort.sortKey === 'owner') return project.ownerName || '';
      if (sort.sortKey === 'status') return `${project.blocked ? '0' : '1'}${project.statusLabel}`;
      if (sort.sortKey === 'next') return project.nextMilestone || '';
      if (sort.sortKey === 'activity') return lastTouch(snapshot, project.id) || '';
      return project.name;
    },
  );
  const feed = snapshot.activity.filter(entry => matches(query, entry.title, entry.detail, entry.agentName, entry.projectName)).slice(0, 12);

  return (
    <CommandFrame
      title={`${greetingFor(snapshot.generatedAt)}, Steve`}
      kicker={formatDay(snapshot.generatedAt)}
      summary={query.trim() ? 'Search results' : open.length === 0 ? 'You’re caught up on decisions.' :
        open.length === 1 ? 'One decision needs your attention.' : open.length + ' decisions need your attention.'}
      activeHref="/dashboard/hub"
      query={query}
      onQuery={setQuery}
      placeholder="Search decisions, projects, activity"
      perms={perms}
      navOrder={navOrder}
      platformLogo={platformLogo}
    >
      <SampleBanner sample={snapshot.sample} />
      {!query.trim() && <DailyBriefing snapshot={snapshot} />}

      {query.trim() && <section className="cc-section" aria-label="Needs you">
        <div className="cc-section-head">
          <h2 className="cc-kicker">Needs you <span className="cc-count">{open.length}</span></h2>
        </div>
        <InboxList items={open} from={snapshot.generatedAt} />
      </section>}

      <section className="cc-section" aria-label="Projects">
        <div className="cc-section-head">
          <h2 className="cc-kicker">Projects <span className="cc-count">{projects.length}</span></h2>
          <Link href="/dashboard/hub/projects">All projects</Link>
        </div>
        <DataTable
          columns={[
            { key: 'name', label: 'Name' },
            { key: 'owner', label: 'Owner' },
            { key: 'status', label: 'Status' },
            { key: 'next', label: 'Next step' },
            { key: 'activity', label: 'Last activity' },
          ]}
          sortKey={sort.sortKey}
          sortDir={sort.sortDir}
          onSort={sort.onSort}
        >
          {projects.map(project => {
            const touch = lastTouch(snapshot, project.id);
            return (
              <tr key={project.id}>
                <td className="cc-cell-name"><Link className="cc-name" href={`/dashboard/hub/projects/${project.id}`}>{project.name}</Link></td>
                <td className="cc-cell-sub" data-label="Owner">{project.ownerName || '—'}</td>
                <td className="cc-cell-status"><ProjectStatus project={project} /></td>
                <td className="cc-cell-sub cc-wrap" data-label="Next">{project.nextMilestone || '—'}{project.nextDueAt ? ` · ${formatDate(project.nextDueAt)}` : ''}</td>
                <td className="cc-cell-sub" data-label="Activity">{touch ? formatAgo(touch, snapshot.generatedAt) : '—'}</td>
              </tr>
            );
          })}
        </DataTable>
      </section>

      <section className="cc-section" aria-label="Team activity">
        <div className="cc-section-head">
          <h2 className="cc-kicker">Activity</h2>
          <Link href="/dashboard/hub/team">Team</Link>
        </div>
        <Timeline entries={feed} from={snapshot.generatedAt} />
      </section>

      <p className="cc-note">The earlier pulse view is still here. <Link href="/dashboard/hub/classic">Open the classic Hub</Link>.</p>
    </CommandFrame>
  );
}
