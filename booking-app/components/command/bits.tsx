import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { formatAgo, formatDate } from '@/components/app/format';
import type { CommandActivity, CommandProject, CommandSnapshot, CommandStatus } from './types';

const STATUS_TONE: Record<CommandStatus, 'good' | 'warn' | 'neutral' | 'info'> = {
  on_track: 'good',
  watch: 'warn',
  paused: 'neutral',
  done: 'info',
};

const KIND_LABEL = { update: 'Update', deliverable: 'Deliverable', decision: 'Decision' };

export function SampleBanner({ sample }: { sample: boolean }) {
  if (!sample) return null;
  return (
    <div className="cc-banner" role="note">
      <span className="cc-kicker">Sample data</span>
      <span>Donna has not synced a live snapshot yet. This is not the real team.</span>
    </div>
  );
}

export function OutLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  if (href.startsWith('/')) return <Link href={href} className={className}>{children}</Link>;
  return <a href={href} className={className} target="_blank" rel="noopener noreferrer">{children}</a>;
}

export function StatusTag({ label, tone }: { label: string; tone: 'good' | 'warn' | 'neutral' | 'info' | 'bad' }) {
  return <span className="cc-tag" data-tone={tone}><i />{label}</span>;
}

export function ProjectStatus({ project }: { project: Pick<CommandProject, 'status' | 'statusLabel' | 'blocked'> }) {
  return (
    <span className="cc-tags">
      <StatusTag label={project.statusLabel} tone={STATUS_TONE[project.status]} />
      {project.blocked ? <StatusTag label="Blocked" tone="bad" /> : null}
    </span>
  );
}

export function formatDocDate(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  if (!year || !month || !date) return day;
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, date)));
}

export function lastTouch(snapshot: CommandSnapshot, projectId: string): string | null {
  return snapshot.activity.find(entry => entry.projectId === projectId)?.occurredAt || null;
}

export function useTableSort(initial: string | null = null, initialDir: 'asc' | 'desc' = 'asc') {
  const [sortKey, setSortKey] = useState<string | null>(initial);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(initialDir);
  function onSort(key: string) {
    if (key === sortKey) setSortDir(dir => (dir === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('asc');
    }
  }
  function ordered<T>(rows: T[], value: (row: T) => string): T[] {
    if (!sortKey) return rows;
    const copy = [...rows];
    copy.sort((a, b) => {
      const result = value(a).localeCompare(value(b), undefined, { numeric: true, sensitivity: 'base' });
      return sortDir === 'asc' ? result : -result;
    });
    return copy;
  }
  return { sortKey, sortDir, onSort, ordered };
}

export function DataTable({
  columns,
  sortKey,
  sortDir,
  onSort,
  children,
}: {
  columns: Array<{ key: string; label: string }>;
  sortKey: string | null;
  sortDir: 'asc' | 'desc';
  onSort: (key: string) => void;
  children: ReactNode;
}) {
  return (
    <div className="cc-panel cc-table-wrap">
      <table className="cc-table">
        <thead>
          <tr>
            {columns.map(column => (
              <th key={column.key} aria-sort={column.label && sortKey === column.key ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                {column.label ? (
                  <button type="button" className="cc-sort" data-active={sortKey === column.key} onClick={() => onSort(column.key)}>
                    {column.label}
                    {sortKey === column.key ? <span aria-hidden="true">{sortDir === 'asc' ? '↑' : '↓'}</span> : null}
                  </button>
                ) : null}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function InboxList({
  items,
  from,
}: {
  items: CommandSnapshot['items'];
  from: string;
}) {
  if (items.length === 0) return <p className="cc-empty cc-panel">Nothing needs you right now.</p>;
  return (
    <ul className="cc-inbox cc-panel">
      {items.map(item => (
        <li key={item.id}>
          <div className="cc-inbox-row">
            <div>
              <span className="cc-kicker">{item.projectName}</span>
              <strong>{item.ask}</strong>
              <p>{item.status === 'answered' ? (item.answer || 'Answered') : (item.recommendation || 'No recommendation yet.')}</p>
            </div>
            <div className="cc-inbox-side">
              <time dateTime={item.raisedAt}>{formatDate(item.raisedAt)} · {formatAgo(item.raisedAt, from)}</time>
              {item.href ? <OutLink href={item.href} className="cc-btn cc-btn-primary">Open</OutLink> : null}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Timeline({ entries, from }: { entries: CommandActivity[]; from: string }) {
  if (entries.length === 0) return <p className="cc-empty cc-panel">No activity yet.</p>;
  return (
    <ol className="cc-timeline cc-panel">
      {entries.map(entry => (
        <li key={entry.id}>
          <span className="cc-mark" data-kind={entry.kind} />
          <div>
            <p className="cc-meta">
              {[entry.agentName, entry.projectName, KIND_LABEL[entry.kind], formatAgo(entry.occurredAt, from)].filter(Boolean).join(' · ')}
            </p>
            {entry.href ? <OutLink href={entry.href} className="cc-name">{entry.title}</OutLink> : <strong>{entry.title}</strong>}
            {entry.detail ? <p>{entry.detail}</p> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function matches(query: string, ...parts: Array<string | null | undefined>): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return parts.filter(Boolean).join(' ').toLowerCase().includes(needle);
}
