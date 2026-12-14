import Link from 'next/link';
import AppScreen from '@/components/shell/AppScreen';
import Icon from '@/components/shell/icons';
import type { RecoverySnapshot } from '@/lib/data/types';
import { formatCount, formatDollars } from './format';
import { ExampleNote, Section, type ShellProps } from './ui';

interface Props extends ShellProps {
  snapshot: RecoverySnapshot;
}

const LINKS = [
  { href: '/dashboard/analytics', label: 'KANSO analytics', hint: 'Booked, showed and closed' },
  { href: '/dashboard/cq-recovery', label: 'CQ Recovery', hint: 'Outstanding questionnaires' },
  { href: '/dashboard/nurture', label: 'Nurture', hint: 'Candidates still warming up' },
];

export default function RecoveryScreen({ snapshot, perms, navOrder, platformLogo }: Props) {
  return (
    <AppScreen title="KANSO Revenue Recovery" subtitle="Bringing back candidates who slipped" activeHref="/dashboard/recovery" perms={perms} navOrder={navOrder} platformLogo={platformLogo}>
      <ExampleNote>Recovery numbers are not connected to this screen yet. The pages below are live.</ExampleNote>

      <dl className="kx-metrics kx-card">
        <div><dt>Recovered this month</dt><dd>{formatDollars(snapshot.recoveredMtd)}</dd></div>
        <div><dt>Still at risk</dt><dd>{formatDollars(snapshot.atRisk)}</dd></div>
        <div><dt>CQ outstanding</dt><dd>{formatCount(snapshot.cqOutstanding)}</dd></div>
        <div><dt>No-shows to reschedule</dt><dd>{formatCount(snapshot.noShowsToReschedule)}</dd></div>
      </dl>

      <Section title="Cases to work" count={snapshot.cases.length}>
        <ul className="kx-list kx-card">
          {snapshot.cases.map(item => (
            <li key={item.id}>
              <div className="kx-list-row">
                <span className="kx-list-text">
                  <strong>{item.name}</strong>
                  <small>{item.stage} · Next: {item.nextStep}</small>
                </span>
                <strong>{formatDollars(item.valueUsd)}</strong>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Open the live pages">
        <ul className="kx-list kx-card">
          {LINKS.map(link => (
            <li key={link.href}>
              <Link href={link.href} className="kx-list-row kx-list-link">
                <span className="kx-list-text">
                  <strong>{link.label}</strong>
                  <small>{link.hint}</small>
                </span>
                <Icon name="chevron" size={18} className="kx-muted-icon" />
              </Link>
            </li>
          ))}
        </ul>
      </Section>
    </AppScreen>
  );
}
