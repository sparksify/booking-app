import { useState } from 'react';
import Link from 'next/link';
import { formatAgo } from '@/components/app/format';
import { OutLink } from './bits';
import type { CommandSnapshot } from './types';

export default function DailyBriefing({ snapshot }: { snapshot: CommandSnapshot }) {
  const [selected, select] = useState<number | null>(null);
  const [expanded, expand] = useState(false);
  const end = Date.parse(snapshot.generatedAt);
  const groups = [
    { label: 'Needs you', cards: snapshot.items.filter(i => i.status === 'open').map(i => ({
      id: i.id, project: i.projectName, projectId: i.projectId, title: i.ask, detail: i.recommendation,
      href: i.href, time: i.raisedAt,
    })) },
    { label: 'Blocked', cards: snapshot.projects.filter(p => p.blocked).map(p => ({
      id: p.id, project: p.ownerName || 'Project', projectId: p.id, title: p.name,
      detail: p.blockedReason || 'No reason recorded.', href: null, time: null,
    })) },
    { label: 'Delivered', cards: snapshot.activity.filter(a => {
      const age = end - Date.parse(a.occurredAt);
      return a.kind === 'deliverable' && age >= 0 && age < 86400000;
    }).map(a => ({
      id: a.id, project: a.projectName || a.agentName || 'Team', projectId: a.projectId,
      title: a.title, detail: a.detail, href: a.href, time: a.occurredAt,
    })) },
  ];
  const active = selected ?? Math.max(0, groups.findIndex(g => g.cards.length));
  const { cards } = groups[active];

  return (
    <section className="cc-day" aria-label="Daily briefing">
      <div className="cc-day-tabs" role="group" aria-label="Show updates">
        {groups.map(({ label, cards }, i) => (
          <button key={label} type="button" aria-pressed={active === i}
            onClick={() => { select(i); expand(false); }}>{label} <b>{cards.length}</b></button>
        ))}
      </div>
      {active === 2 && <p className="cc-note">Deliverables from the last 24 hours</p>}
      {!cards.length && <p className="cc-empty cc-panel">{['No open decisions.', 'No reported blockers.', 'No deliveries recorded.'][active]}</p>}
      <div className="cc-day-stack">
        {cards.slice(0, expanded ? cards.length : 3).map(card => (
          <article key={active + '-' + card.id}>
            <div className="cc-day-meta">
              <span>{card.project}</span>
              {card.time && <time dateTime={card.time}>{formatAgo(card.time, snapshot.generatedAt)}</time>}
            </div>
            <h2>{card.title}</h2>
            {card.detail && <p>{card.detail}</p>}
            <div className="cc-day-links">
              {card.href && <OutLink href={card.href} className="cc-day-view">View source ↗</OutLink>}
              {card.projectId && <Link href={'/dashboard/hub/projects/' + card.projectId}>Open project →</Link>}
            </div>
          </article>
        ))}
      </div>
      {cards.length > 3 && <button className="cc-day-more" aria-expanded={expanded} onClick={() => expand(!expanded)}>
        {expanded ? 'Show fewer' : 'Show ' + (cards.length - 3) + ' more'}
      </button>}
      <Link className="cc-day-vault" href="/dashboard/ideas">Open your private Idea Vault →</Link>
    </section>
  );
}
