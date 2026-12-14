import Link from 'next/link';
import AppScreen from '@/components/shell/AppScreen';
import Icon from '@/components/shell/icons';
import type { WatchItem, WatchKind, WatchdogSnapshot } from '@/lib/data/types';
import { formatDollars } from './format';
import { Empty, ExampleNote, Section, type ShellProps } from './ui';

interface Props extends ShellProps {
  snapshot: WatchdogSnapshot;
}

const KINDS: Array<{ kind: WatchKind; title: string }> = [
  { kind: 'quiet_candidate', title: 'Candidates who went quiet' },
  { kind: 'unanswered_email', title: 'Unanswered important emails' },
  { kind: 'overdue_payment', title: 'Overdue franchisor payments' },
  { kind: 'stalled_project', title: 'Stalled projects' },
  { kind: 'missed_followup', title: 'Missed follow-ups' },
  { kind: 'waiting_on_steve', title: 'People waiting on Steve' },
];

export default function WatchdogScreen({ snapshot, perms, navOrder, platformLogo }: Props) {
  return (
    <AppScreen title="Opportunity Watchdog" subtitle={`${snapshot.items.length} things slipping`} activeHref="/dashboard/watchdog" perms={perms} navOrder={navOrder} platformLogo={platformLogo}>
      <ExampleNote>The watchdog is not connected to live data yet.</ExampleNote>
      {KINDS.map(group => {
        const items = snapshot.items.filter(item => item.kind === group.kind);
        if (items.length === 0) return null;
        return (
          <Section key={group.kind} title={group.title} count={items.length}>
            <ul className="kx-list kx-card">
              {items.map(item => <WatchRow key={item.id} item={item} />)}
            </ul>
          </Section>
        );
      })}
      {snapshot.items.length === 0 ? <Empty>Nothing is slipping.</Empty> : null}
    </AppScreen>
  );
}

function WatchRow({ item }: { item: WatchItem }) {
  const body = (
    <>
      <span className="kx-list-text">
        <strong>{item.title}</strong>
        <small>{item.ageDays}d · {item.detail}</small>
      </span>
      {item.valueUsd ? <span className="kx-value">{formatDollars(item.valueUsd)}</span> : null}
      {item.href ? <Icon name="chevron" size={18} className="kx-muted-icon" /> : null}
    </>
  );
  return <li>{item.href ? <Link href={item.href} className="kx-list-row kx-list-link">{body}</Link> : <div className="kx-list-row">{body}</div>}</li>;
}
