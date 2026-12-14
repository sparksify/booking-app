import Link from 'next/link';
import AppScreen from '@/components/shell/AppScreen';
import Icon from '@/components/shell/icons';
import { totalSpend } from '@/lib/data/costMath.mjs';
import type { CostsSnapshot, CostSplit } from '@/lib/data/types';
import { SplitBar, Trend, headlineFor, slugFor } from './costUi';
import { formatMoney } from './format';
import { Section } from './ui';

interface Props {
  snapshot: CostsSnapshot;
  perms?: Record<string, boolean> | null;
  navOrder?: string[] | null;
  platformLogo?: string | null;
}

export function sumSplits(splits: CostSplit[]): CostSplit {
  return splits.reduce((sum, item) => ({ ai: sum.ai + item.ai, tools: sum.tools + item.tools, data: sum.data + item.data }), { ai: 0, tools: 0, data: 0 });
}

export default function CostsScreen({ snapshot, perms, navOrder, platformLogo }: Props) {
  const week = sumSplits(snapshot.teams.map(team => team.weekSpend));
  const mtd = sumSplits(snapshot.teams.map(team => team.mtdSpend));

  return (
    <AppScreen title="Costs" subtitle={`${snapshot.monthLabel} to date`} activeHref="/dashboard/costs" perms={perms} navOrder={navOrder} platformLogo={platformLogo}>
      <div className="kx-demo-note" role="note">Sample data. Live costs are not connected to this screen yet.</div>

      <div className="kx-two">
        <div className="kx-card">
          <p className="kx-eyebrow">This week</p>
          <p className="kx-big">{formatMoney(totalSpend(week))}</p>
          <SplitBar split={week} />
        </div>
        <div className="kx-card">
          <p className="kx-eyebrow">Month to date</p>
          <p className="kx-big">{formatMoney(totalSpend(mtd))}</p>
          <SplitBar split={mtd} />
        </div>
      </div>

      <Section title="By team" count={snapshot.teams.length}>
        <ul className="kx-stack">
          {snapshot.teams.map(team => {
            const head = headlineFor(team);
            return (
              <li key={team.key}>
                <Link href={`/dashboard/costs/${slugFor(team.key)}`} className="kx-card kx-business">
                  <div className="kx-business-head">
                    <div>
                      <h3>{team.name}</h3>
                      <p className="kx-line">{team.line}</p>
                    </div>
                    <Icon name="chevron" size={18} className="kx-muted-icon" />
                  </div>
                  <dl className="kx-metrics">
                    <div><dt>This week</dt><dd>{formatMoney(totalSpend(team.weekSpend))}</dd></div>
                    <div><dt>Month to date</dt><dd>{formatMoney(totalSpend(team.mtdSpend))}</dd></div>
                  </dl>
                  <div className="kx-output-line">
                    <span>{head.text}</span>
                    <Trend direction={head.trend.direction} pct={head.trend.pct} basis={head.basis} />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </Section>
    </AppScreen>
  );
}
