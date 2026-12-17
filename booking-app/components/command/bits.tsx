import Link from 'next/link';
import type { ReactNode } from 'react';
import { ExampleNote, Pill } from '@/components/app/ui';
import { formatAgo, formatDate } from '@/components/app/format';
import type { CommandProject, CommandStatus } from './types';

const STATUS_TONE: Record<CommandStatus, 'good' | 'warn' | 'neutral' | 'accent'> = {
  on_track: 'good',
  watch: 'warn',
  paused: 'neutral',
  done: 'accent',
};

const KIND_LABEL = { update: 'Update', deliverable: 'Deliverable', decision: 'Decision' };

export function SampleBanner({ sample }: { sample: boolean }) {
  if (!sample) return null;
  return <ExampleNote>Donna has not synced a live snapshot yet, so this is sample data, not the real team.</ExampleNote>;
}

export function OutLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  if (href.startsWith('/')) return <Link href={href} className={className}>{children}</Link>;
  return <a href={href} className={className} target="_blank" rel="noopener noreferrer">{children}</a>;
}

export function ProjectChips({ projects, current }: { projects: CommandProject[]; current?: string }) {
  return (
    <nav className="kx-chips kx-chips-scroll" aria-label="Projects">
      {projects.map(project => (
        <Link
          key={project.id}
          href={`/dashboard/hub/projects/${project.id}`}
          className="kx-chip"
          data-active={project.id === current}
          aria-current={project.id === current ? 'page' : undefined}
        >
          {project.name}
        </Link>
      ))}
    </nav>
  );
}

export function ProjectCard({ project }: { project: CommandProject }) {
  return (
    <Link href={`/dashboard/hub/projects/${project.id}`} className="kx-card kx-business">
      <div className="kx-card-head">
        <h3>{project.name}</h3>
        <span className="kx-pills">
          <Pill tone={STATUS_TONE[project.status]}>{project.statusLabel}</Pill>
          {project.blocked ? <Pill tone="bad">Blocked</Pill> : null}
        </span>
      </div>
      <p className="kx-line">{project.ownerName ? `Owner · ${project.ownerName}` : 'No owner yet'}</p>
      <p className="kx-meta">
        {project.nextMilestone || 'No milestone yet'}
        {project.nextDueAt ? ` · Due ${formatDate(project.nextDueAt)}` : ''}
      </p>
      {project.blocked ? <p className="kx-blocked">{project.blockedReason || 'Blocked'}</p> : null}
    </Link>
  );
}

export function NeedBlock({ item, from }: { item: { projectName: string; ask: string; recommendation: string; raisedAt: string; href: string | null; status: string; answer: string }; from: string }) {
  return (
    <article className="kx-card">
      <div className="kx-card-head kx-need-head">
        <Pill tone="accent">{item.projectName}</Pill>
        <time className="kx-meta" dateTime={item.raisedAt}>{formatDate(item.raisedAt)}</time>
      </div>
      <h3>{item.ask}</h3>
      <p className="kx-rec">
        <strong>{item.status === 'answered' ? 'Answer' : 'Recommended'}</strong>
        {item.status === 'answered' ? (item.answer || 'Answered') : (item.recommendation || 'No recommendation yet.')}
      </p>
      {item.href ? <OutLink href={item.href} className="kx-btn kx-btn-primary kx-open">Open</OutLink> : null}
      <p className="kx-meta">Raised {formatAgo(item.raisedAt, from)}</p>
    </article>
  );
}

export function ActivityRow({ entry, from }: { entry: { id: string; title: string; detail: string; agentName: string; projectName: string; kind: keyof typeof KIND_LABEL; occurredAt: string; href: string | null }; from: string }) {
  const meta = [entry.agentName, entry.projectName, formatAgo(entry.occurredAt, from)].filter(Boolean).join(' · ');
  const body = (
    <>
      <span className="kx-list-text">
        <strong>{entry.title}</strong>
        <small>{meta}{entry.detail ? ` · ${entry.detail}` : ''}</small>
      </span>
      <Pill>{KIND_LABEL[entry.kind]}</Pill>
    </>
  );
  if (!entry.href) return <div className="kx-list-row">{body}</div>;
  return <OutLink href={entry.href} className="kx-list-row kx-list-link">{body}</OutLink>;
}

export function DocRow({ doc }: { doc: { title: string; typeLabel: string; projectName: string; docDate: string | null; href: string } }) {
  const when = doc.docDate ? formatDocDate(doc.docDate) : 'No date';
  return (
    <OutLink href={doc.href} className="kx-list-row kx-list-link">
      <span className="kx-list-text">
        <strong>{doc.title}</strong>
        <small>{doc.typeLabel} · {doc.projectName} · {when}</small>
      </span>
      <Pill>Open</Pill>
    </OutLink>
  );
}

export function formatDocDate(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  if (!year || !month || !date) return day;
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, date)));
}
