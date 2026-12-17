import Link from 'next/link';
import { useState } from 'react';
import { formatAgo } from '@/components/app/format';
import type { ShellProps } from '@/components/app/ui';
import { DataTable, SampleBanner, matches, useTableSort } from './bits';
import CommandFrame from './CommandFrame';
import type { CommandSnapshot } from './types';

interface Props extends ShellProps {
  snapshot: CommandSnapshot;
}

export default function TeamScreen({ snapshot, perms, navOrder, platformLogo }: Props) {
  const [query, setQuery] = useState('');
  const sort = useTableSort('name');
  const agents = sort.ordered(
    snapshot.agents.filter(agent => matches(query, agent.name, agent.role, agent.currentWork, ...agent.projects.map(project => project.name))),
    agent => {
      if (sort.sortKey === 'role') return agent.role;
      if (sort.sortKey === 'projects') return agent.projects.map(project => project.name).join(', ');
      if (sort.sortKey === 'work') return agent.currentWork;
      if (sort.sortKey === 'active') return agent.lastActiveAt || '';
      return agent.name;
    },
  );

  return (
    <CommandFrame
      title="Team"
      kicker="Agents"
      summary={`${snapshot.agents.length} agents`}
      activeHref="/dashboard/hub/team"
      query={query}
      onQuery={setQuery}
      placeholder="Search agents"
      perms={perms}
      navOrder={navOrder}
      platformLogo={platformLogo}
    >
      <SampleBanner sample={snapshot.sample} />
      {agents.length === 0 ? <p className="cc-empty cc-panel">No agents match.</p> : (
        <DataTable
          columns={[
            { key: 'name', label: 'Name' },
            { key: 'role', label: 'Role' },
            { key: 'projects', label: 'Projects' },
            { key: 'work', label: 'Current work' },
            { key: 'active', label: 'Last active' },
          ]}
          sortKey={sort.sortKey}
          sortDir={sort.sortDir}
          onSort={sort.onSort}
        >
          {agents.map(agent => (
            <tr key={agent.id}>
              <td className="cc-cell-name"><Link className="cc-name" href={`/dashboard/hub/team/${agent.id}`}>{agent.name}</Link></td>
              <td className="cc-cell-sub" data-label="Role">{agent.role}</td>
              <td className="cc-cell-sub cc-wrap" data-label="Projects">{agent.projects.map(project => project.name).join(', ') || '—'}</td>
              <td className="cc-cell-sub cc-wrap" data-label="Work">{agent.currentWork || '—'}</td>
              <td className="cc-cell-sub" data-label="Active">{agent.lastActiveAt ? formatAgo(agent.lastActiveAt, snapshot.generatedAt) : '—'}</td>
            </tr>
          ))}
        </DataTable>
      )}
    </CommandFrame>
  );
}
