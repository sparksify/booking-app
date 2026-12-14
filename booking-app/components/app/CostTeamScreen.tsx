import AppScreen from '@/components/shell/AppScreen';
import { costPer, totalSpend } from '@/lib/data/costMath.mjs';
import type { CostCategory, CostTeam } from '@/lib/data/types';
import { CATEGORY_LABEL, SplitBar, Trend, headlineFor } from './costUi';
import { formatCount, formatMoney } from './format';
import { Section } from './ui';

interface Props {
  team: CostTeam;
  monthLabel: string;
  perms?: Record<string, boolean> | null;
  navOrder?: string[] | null;
  platformLogo?: string | null;
}

const CATEGORIES: CostCategory[] = ['ai', 'tools', 'data'];

export default function CostTeamScreen({ team, monthLabel, perms, navOrder, platformLogo }: Props) {
  const week = totalSpend(team.weekSpend);
  const mtd = totalSpend(team.mtdSpend);
  const head = headlineFor(team);

  return (
    <AppScreen
      title={team.name}
      subtitle={team.line}
      activeHref="/dashboard/costs"
      back={{ href: '/dashboard/costs', label: 'Costs' }}
      perms={perms}
      navOrder={navOrder}
      platformLogo={platformLogo}
    >
      <div className="kx-demo-note" role="note">Sample data. Live costs are not connected to this screen yet.</div>

      <div className="kx-two">
        <div className="kx-card">
          <p className="kx-eyebrow">This week</p>
          <p className="kx-big">{formatMoney(week)}</p>
          <SplitBar split={team.weekSpend} />
        </div>
        <div className="kx-card">
          <p className="kx-eyebrow">{monthLabel} to date</p>
          <p className="kx-big">{formatMoney(mtd)}</p>
          <SplitBar split={team.mtdSpend} />
        </div>
      </div>

      <Section title="Cost per output">
        <div className="kx-card">
          <div className="kx-output-line kx-output-top">
            <span>{head.text}</span>
            <Trend direction={head.trend.direction} pct={head.trend.pct} basis={head.basis} />
          </div>
          {team.outputs.length === 0 ? (
            <p className="kx-meta">This team has no countable outputs, so its trend follows total spend.</p>
          ) : (
            <table className="kx-table">
              <thead>
                <tr><th scope="col">Output</th><th scope="col">Week</th><th scope="col">Each</th><th scope="col">MTD</th><th scope="col">Each</th></tr>
              </thead>
              <tbody>
                {team.outputs.map(output => {
                  const weekCost = costPer(week, output.week);
                  const mtdCost = costPer(mtd, output.mtd);
                  return (
                    <tr key={output.key}>
                      <th scope="row">{output.label}</th>
                      <td>{formatCount(output.week)}</td>
                      <td>{weekCost === null ? '—' : formatMoney(weekCost)}</td>
                      <td>{formatCount(output.mtd)}</td>
                      <td>{mtdCost === null ? '—' : formatMoney(mtdCost)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </Section>

      {CATEGORIES.map(category => {
        const items = team.lineItems.filter(item => item.category === category);
        if (items.length === 0) return null;
        return (
          <Section key={category} title={CATEGORY_LABEL[category]}>
            <ul className="kx-list kx-card">
              {items.map(item => (
                <li key={item.id} className="kx-list-row">
                  <span className="kx-list-text">
                    <strong>{item.label}</strong>
                    <small>Month to date {formatMoney(item.mtd)}</small>
                  </span>
                  <span className="kx-amount">{formatMoney(item.week)}<small>week</small></span>
                </li>
              ))}
            </ul>
          </Section>
        );
      })}
    </AppScreen>
  );
}
