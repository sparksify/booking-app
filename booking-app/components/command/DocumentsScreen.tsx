import { useMemo, useState } from 'react';
import AppScreen from '@/components/shell/AppScreen';
import { Empty, Section, type ShellProps } from '@/components/app/ui';
import { DocRow, SampleBanner } from './bits';
import type { CommandSnapshot } from './types';

interface Props extends ShellProps {
  snapshot: CommandSnapshot;
}

export default function DocumentsScreen({ snapshot, perms, navOrder, platformLogo }: Props) {
  const [query, setQuery] = useState('');
  const [projectId, setProjectId] = useState('all');
  const [type, setType] = useState('all');

  const types = useMemo(() => {
    const seen = new Map<string, string>();
    for (const doc of snapshot.documents) seen.set(doc.type, doc.typeLabel);
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [snapshot.documents]);

  const needle = query.trim().toLowerCase();
  const docs = snapshot.documents.filter(doc => {
    if (projectId !== 'all' && doc.projectId !== projectId) return false;
    if (type !== 'all' && doc.type !== type) return false;
    if (!needle) return true;
    return `${doc.title} ${doc.projectName} ${doc.typeLabel}`.toLowerCase().includes(needle);
  });

  return (
    <AppScreen
      title="Documents"
      subtitle="Every file, across projects"
      activeHref="/dashboard/hub/documents"
      perms={perms}
      navOrder={navOrder}
      platformLogo={platformLogo}
    >
      <SampleBanner sample={snapshot.sample} />
      <div className="kx-filters">
        <label className="kx-filter">
          <span className="kx-filter-label">Search</span>
          <input
            className="kx-search"
            type="search"
            value={query}
            placeholder="Search titles"
            onChange={event => setQuery(event.target.value)}
          />
        </label>
        <label className="kx-filter">
          <span className="kx-filter-label">Project</span>
          <select className="kx-select" value={projectId} onChange={event => setProjectId(event.target.value)}>
            <option value="all">All projects</option>
            {snapshot.projects.map(project => (
              <option key={project.id} value={project.id}>{project.name}</option>
            ))}
          </select>
        </label>
        <div className="kx-chips kx-chips-scroll" role="toolbar" aria-label="Document type">
          <button type="button" className="kx-chip" data-active={type === 'all'} aria-pressed={type === 'all'} onClick={() => setType('all')}>All types</button>
          {types.map(([key, label]) => (
            <button key={key} type="button" className="kx-chip" data-active={type === key} aria-pressed={type === key} onClick={() => setType(key)}>{label}</button>
          ))}
        </div>
      </div>

      <Section title="Files" count={docs.length}>
        {docs.length === 0 ? <Empty>No documents match.</Empty> : null}
        <ul className="kx-list kx-card">
          {docs.map(doc => (
            <li key={doc.id}><DocRow doc={doc} /></li>
          ))}
        </ul>
      </Section>
    </AppScreen>
  );
}
