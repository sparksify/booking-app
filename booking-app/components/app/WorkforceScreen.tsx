import AppScreen from '@/components/shell/AppScreen';
import type { WorkforceSnapshot } from '@/lib/data/types';
import { formatAgo, formatCount, formatMoney } from './format';
import { ExampleNote, Pill, type ShellProps } from './ui';

interface Props extends ShellProps {
  snapshot: WorkforceSnapshot;
}

export default function WorkforceScreen({ snapshot, perms, navOrder, platformLogo }: Props) {
  return (
    <AppScreen title="AI Workforce" subtitle="Results, not tokens" activeHref="/dashboard/workforce" perms={perms} navOrder={navOrder} platformLogo={platformLogo}>
      <ExampleNote>Scorecards are not connected to live work or spend yet.</ExampleNote>
      <ul className="kx-stack">
        {snapshot.employees.map(employee => (
          <li key={employee.id} className="kx-card">
            <div className="kx-need-top">
              <div>
                <h3>{employee.name}</h3>
                <p className="kx-line">{employee.role}</p>
              </div>
              <Pill tone={employee.blocked ? 'bad' : 'good'}>{employee.blocked ? 'Blocked' : 'Working'}</Pill>
            </div>
            <p className="kx-detail">{employee.accomplished}</p>
            {employee.blocked ? <p className="kx-nodata">{employee.blockedReason}</p> : null}
            <dl className="kx-metrics">
              <div><dt>{employee.output.label}</dt><dd>{formatCount(employee.output.value)}</dd></div>
              <div><dt>Cost this week</dt><dd>{formatMoney(employee.weekCost)}</dd></div>
            </dl>
            <p className="kx-meta">
              {employee.output.value ? `${formatMoney(employee.weekCost / employee.output.value)} per ${employee.output.unit}` : 'No output yet'}
              {' · '}Now: {employee.assignment}
            </p>
            <p className="kx-meta">Last meaningful activity {formatAgo(employee.lastMeaningfulActivityAt, snapshot.generatedAt)}</p>
          </li>
        ))}
      </ul>
    </AppScreen>
  );
}
