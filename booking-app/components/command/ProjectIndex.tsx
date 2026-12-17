import Link from 'next/link';
import { useState } from 'react';
import { formatAgo, formatDate } from '@/components/app/format';
import type { ShellProps } from '@/components/app/ui';
import { DataTable, ProjectStatus, SampleBanner, lastTouch, matches, useTableSort } from './bits';
import CommandFrame from './CommandFrame';
import type { CommandSnapshot } from './types';

interface Props extends ShellProps {
  snapshot: CommandSnapshot;
}

export default function ProjectIndex({ snapshot, perms, navOrder, platformLogo }: Props) {
  const [query, setQuery] = useState('');
  const sort = useTableSort();
  const blocked = snapshot.projects.filter(project => project.blocked).length;
  const projects = sort.ordered(
    snapshot.projects.filter(project => matches(query, project.name, project.ownerName, project.nextMilestone, project.statusLabel, project.summary)),
    project => {
      if (sort.sortKey === 'owner') return project.ownerName || '';
      if (sort.sortKey === 'status') return `${project.blocked ? '0' : '1'}${project.statusLabel}`;
      if (sort.sortKey === 'next') return project.nextMilestone || '';
      if (sort.sortKey === 'activity') return lastTouch(snapshot, project.id) || '';
      return project.name;
    },
  );

  return (
    <CommandFrame
      title="Projects"
      kicker="Records"
      summary={blocked ? `${snapshot.projects.length} projects, ${blocked} blocked` : `${snapshot.projects.length} projects`}
      activeHref="/dashboard/hub/projects"
      query={query}
      onQuery={setQuery}
      placeholder="Search projects"
      perms={perms}
      navOrder={navOrder}
      platformLogo={platformLogo}
    >
      <SampleBanner sample={snapshot.sample} />
      {projects.length === 0 ? <p className="cc-empty cc-panel">No projects match.</p> : (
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
      )}
    </CommandFrame>
  );
}
