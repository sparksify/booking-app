import Link from 'next/link';
import { useRouter } from 'next/router';
import Videos, { videosPath } from './Videos';
import { useEffect, useMemo, useState } from 'react';
import type { ShellProps } from '@/components/app/ui';
import { DataTable, OutLink, SampleBanner, formatDocDate, matches, useTableSort } from './bits';
import CommandFrame from './CommandFrame';
import type { CommandSnapshot } from './types';

interface Props extends ShellProps {
  snapshot: CommandSnapshot;
}

export default function DocumentsScreen({ snapshot, perms, navOrder, platformLogo }: Props) {
  const router = useRouter();
  const videos = router.query.tab === 'videos';
  const id = typeof router.query.video === 'string' ? router.query.video : '';
  const [videoQuery, setVideoQuery] = useState('');
  useEffect(() => setVideoQuery(''), [router.asPath]);
  const [query, setQuery] = useState('');
  const [projectId, setProjectId] = useState('all');
  const [type, setType] = useState('all');
  const sort = useTableSort('date', 'desc');

  const types = useMemo(() => {
    const seen = new Map<string, string>();
    for (const doc of snapshot.documents) seen.set(doc.type, doc.typeLabel);
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [snapshot.documents]);

  const docs = sort.ordered(
    snapshot.documents.filter(doc => {
      if (projectId !== 'all' && doc.projectId !== projectId) return false;
      if (type !== 'all' && doc.type !== type) return false;
      return matches(query, doc.title, doc.projectName, doc.typeLabel);
    }),
    doc => {
      if (sort.sortKey === 'type') return doc.typeLabel;
      if (sort.sortKey === 'project') return doc.projectName;
      if (sort.sortKey === 'date') return doc.docDate || '';
      return doc.title;
    },
  );

  return (
    <CommandFrame
      title="Documents"
      kicker="Files"
      summary={videos ? "Your YouTube videos, summaries and transcripts." : "Every file, across projects."}
      activeHref="/dashboard/hub/documents"
      query={videos ? videoQuery : query}
      onQuery={videos ? setVideoQuery : setQuery}
      placeholder={videos ? 'Search titles and summaries' : 'Search documents'}
      perms={perms}
      navOrder={navOrder}
      platformLogo={platformLogo}
    >
      <nav className="cc-video-nav" aria-label="Document sections">
        <Link shallow href="/dashboard/hub/documents" aria-current={!videos ? 'page' : undefined}>Files</Link>
        <Link shallow href={videosPath} aria-current={videos ? 'page' : undefined}>Videos</Link>
      </nav>
      {videos ? <Videos query={videoQuery} id={id} clearSearch={() => setVideoQuery('')} /> : <>
      <SampleBanner sample={snapshot.sample} />
      <div className="cc-toolbar">
        <label>
          Project
          <select className="cc-select" value={projectId} onChange={event => setProjectId(event.target.value)}>
            <option value="all">All projects</option>
            {snapshot.projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
        </label>
        <label>
          Type
          <select className="cc-select" value={type} onChange={event => setType(event.target.value)}>
            <option value="all">All types</option>
            {types.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
      </div>
      {docs.length === 0 ? <p className="cc-empty cc-panel">No documents match.</p> : (
        <DataTable
          columns={[
            { key: 'title', label: 'Title' },
            { key: 'type', label: 'Type' },
            { key: 'project', label: 'Project' },
            { key: 'date', label: 'Date' },
            { key: 'open', label: '' },
          ]}
          sortKey={sort.sortKey}
          sortDir={sort.sortDir}
          onSort={sort.onSort}
        >
          {docs.map(doc => (
            <tr key={doc.id}>
              <td className="cc-cell-name">{doc.title}</td>
              <td className="cc-cell-sub" data-label="Type">{doc.typeLabel}</td>
              <td className="cc-cell-sub" data-label="Project">{doc.projectName}</td>
              <td className="cc-cell-sub" data-label="Date">{doc.docDate ? formatDocDate(doc.docDate) : '—'}</td>
              <td><OutLink href={doc.href} className="cc-link">Open</OutLink></td>
            </tr>
          ))}
        </DataTable>
      )}
      </>}
    </CommandFrame>
  );
}
