import Link from 'next/link';
import AppScreen from '@/components/shell/AppScreen';
import type { RevenueSnapshot } from '@/lib/data/types';
import { formatDate, formatDollars } from './format';
import { ExampleNote, Pill, Progress, Section, type ShellProps } from './ui';

interface Props extends ShellProps {
  snapshot: RevenueSnapshot;
}

export default function RevenueScreen({ snapshot, perms, navOrder, platformLogo }: Props) {
  const outstanding = snapshot.commissions.filter(item => item.status === 'outstanding');
  const outstandingTotal = outstanding.reduce((sum, item) => sum + item.amount, 0);

  return (
    <AppScreen title="Revenue" subtitle={`${snapshot.monthLabel} · commissions`} activeHref="/dashboard/revenue" perms={perms} navOrder={navOrder} platformLogo={platformLogo}>
      <ExampleNote>Franchisor commissions are not connected to this screen yet.</ExampleNote>

      <div className="kx-two">
        <div className="kx-card">
          <p className="kx-eyebrow">Received this month</p>
          <p className="kx-big">{formatDollars(snapshot.receivedMtd)}</p>
          <Progress value={snapshot.receivedMtd / snapshot.targetMonthly} label="Progress to the monthly target" />
          <p className="kx-meta">Monthly target {formatDollars(snapshot.targetMonthly)}</p>
        </div>
        <div className="kx-card">
          <p className="kx-eyebrow">Outstanding commissions</p>
          <p className="kx-big">{formatDollars(outstandingTotal)}</p>
          <p className="kx-meta">{outstanding.length} commissions waiting on a wire</p>
        </div>
      </div>

      <Section title="Commissions" count={snapshot.commissions.length}>
        <ul className="kx-list kx-card">
          {snapshot.commissions.map(item => {
            const overdue = item.status === 'outstanding' && item.date < snapshot.generatedAt;
            return (
              <li key={item.id}>
                <div className="kx-list-row">
                  <span className="kx-list-text">
                    <strong>{item.brand}</strong>
                    <small>
                      {item.status === 'received' ? `Received ${formatDate(item.date)}` : overdue ? `Wire was due ${formatDate(item.date)}` : `Expected wire ${formatDate(item.date)}`}
                    </small>
                  </span>
                  <span className="kx-list-end">
                    <strong>{formatDollars(item.amount)}</strong>
                    <Pill tone={item.status === 'received' ? 'good' : overdue ? 'bad' : 'warn'}>{item.status === 'received' ? 'Received' : overdue ? 'Overdue' : 'Outstanding'}</Pill>
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title="Deals nearing close" count={snapshot.deals.length}>
        <ul className="kx-list kx-card">
          {snapshot.deals.map(deal => (
            <li key={deal.id}>
              <Link href="/dashboard/leads" className="kx-list-row kx-list-link">
                <span className="kx-list-text">
                  <strong>{deal.brand}</strong>
                  <small>{deal.candidate} · {deal.stage} · close {formatDate(deal.expectedClose)}</small>
                </span>
                <strong>{formatDollars(deal.commission)}</strong>
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Projected income">
        <div className="kx-metrics kx-metrics-3 kx-card">
          {snapshot.projections.map(item => (
            <div key={item.days}>
              <dt>{item.days} days</dt>
              <dd>{formatDollars(item.amount)}</dd>
            </div>
          ))}
        </div>
      </Section>
    </AppScreen>
  );
}
