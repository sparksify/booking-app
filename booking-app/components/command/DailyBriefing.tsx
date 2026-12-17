import Link from 'next/link';
import type { CommandSnapshot } from './types';

export default function DailyBriefing({ snapshot }: { snapshot: CommandSnapshot }) {
  const end = Date.parse(snapshot.generatedAt);
  const delivered = snapshot.activity.filter(entry => {
    const age = end - Date.parse(entry.occurredAt);
    return entry.kind === 'deliverable' && age >= 0 && age < 86400000;
  });
  const blocked = snapshot.projects.filter(project => project.blocked);
  const decisions = snapshot.items.filter(item => item.status === 'open');

  return (
    <details className="cc-brief">
      <summary>
        <strong>Daily briefing</strong>
        <span>{delivered.length} delivered in 24h · {blocked.length} blocked · {decisions.length} awaiting you</span>
      </summary>
      <div className="cc-brief-grid">
        <section>
          <h2 className="cc-kicker">Delivered in the last 24 hours</h2>
          {!delivered.length && <p>No deliverables recorded.</p>}
          {delivered.map(entry => (
            <p key={entry.id}>
              {entry.href ? <a href={entry.href} target="_blank" rel="noopener noreferrer">{entry.title}</a> : entry.title}
              {entry.projectName && <small>{entry.projectName}</small>}
            </p>
          ))}
        </section>
        <section>
          <h2 className="cc-kicker">Blocked projects</h2>
          {!blocked.length && <p>No reported blockers.</p>}
          {blocked.map(project => (
            <p key={project.id}>
              <Link href={'/dashboard/hub/projects/' + project.id}>{project.name}</Link>
              <small>{project.blockedReason || 'No reason recorded.'}</small>
            </p>
          ))}
        </section>
        <section>
          <h2 className="cc-kicker">Open decisions</h2>
          {!decisions.length && <p>No open decisions.</p>}
          {decisions.map(item => (
            <p key={item.id}>
              <Link href={'/dashboard/hub/projects/' + item.projectId}>{item.ask}</Link>
              {item.recommendation && <small>{item.recommendation}</small>}
            </p>
          ))}
        </section>
      </div>
    </details>
  );
}
