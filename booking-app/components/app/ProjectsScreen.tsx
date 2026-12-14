import Link from 'next/link';
import AppScreen from '@/components/shell/AppScreen';
import type { Project, ProjectStatus, ProjectsSnapshot } from '@/lib/data/types';
import { formatMoney } from './format';
import { ExampleNote, Pill, type ShellProps } from './ui';

interface Props extends ShellProps {
  snapshot: ProjectsSnapshot;
}

const STATUS_TONE: Record<ProjectStatus, 'neutral' | 'accent' | 'bad' | 'warn' | 'good'> = {
  'Not started': 'neutral',
  'In progress': 'accent',
  Blocked: 'bad',
  'In review': 'warn',
  Done: 'good',
};

export default function ProjectsScreen({ snapshot, perms, navOrder, platformLogo }: Props) {
  return (
    <AppScreen title="Projects" subtitle="The Project Board, one card each" activeHref="/dashboard/projects" perms={perms} navOrder={navOrder} platformLogo={platformLogo}>
      <ExampleNote>The live Project Board is not connected to this screen yet.</ExampleNote>
      <ul className="kx-stack">
        {snapshot.projects.map(project => <ProjectCard key={project.id} project={project} />)}
      </ul>
    </AppScreen>
  );
}

function ProjectCard({ project }: { project: Project }) {
  return (
    <li className="kx-card">
      <div className="kx-need-top">
        <h3>{project.name}</h3>
        <Pill tone={STATUS_TONE[project.status]}>{project.status}</Pill>
      </div>
      <p className="kx-detail">{project.latestUpdate}</p>
      {project.blocker ? <p className="kx-nodata">Blocker: {project.blocker}</p> : null}
      <p className="kx-meta">
        {project.owner} · {project.eta ? `ETA ${project.eta}` : 'No ETA'}
        {project.costToDate !== null ? ` · ${formatMoney(project.costToDate)} to date` : ''}
      </p>
      {project.link ? <div className="kx-actions"><Link href={project.link} className="kx-btn kx-btn-quiet">Open</Link></div> : null}
    </li>
  );
}
