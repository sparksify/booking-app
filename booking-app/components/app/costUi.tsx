import Icon from '@/components/shell/icons';
import { costPer, teamHeadline, totalSpend } from '@/lib/data/costMath.mjs';
import type { CostCategory, CostSplit, CostTeam, TrendDirection } from '@/lib/data/types';
import { formatMoney } from './format';

export const CATEGORY_LABEL: Record<CostCategory, string> = {
  ai: 'AI usage',
  tools: 'Tools and subscriptions',
  data: 'Data credits',
};

const CATEGORIES: CostCategory[] = ['ai', 'tools', 'data'];

export function SplitBar({ split, legend = true }: { split: CostSplit; legend?: boolean }) {
  const total = totalSpend(split) || 1;
  return (
    <div className="kx-split">
      <div className="kx-split-bar" role="img" aria-label={CATEGORIES.map(key => `${CATEGORY_LABEL[key]} ${formatMoney(split[key])}`).join(', ')}>
        {CATEGORIES.map(key => (
          <span key={key} data-cat={key} style={{ width: `${(split[key] / total) * 100}%` }} />
        ))}
      </div>
      {legend ? (
        <ul className="kx-split-legend">
          {CATEGORIES.map(key => (
            <li key={key}>
              <i data-cat={key} aria-hidden="true" />
              <span>{CATEGORY_LABEL[key]}</span>
              <strong>{formatMoney(split[key])}</strong>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

const ARROW: Record<TrendDirection, string> = { up: 'arrowUp', down: 'arrowDown', flat: 'arrowRight' };

/** For costs, down is good and up is worth a look. */
export function Trend({ direction, pct, basis }: { direction: TrendDirection; pct: number; basis: 'cost_per_output' | 'spend' }) {
  const what = basis === 'cost_per_output' ? 'Cost per output' : 'Spend';
  const words = direction === 'flat' ? 'flat' : `${direction} ${pct}%`;
  return (
    <span className="kx-trend" data-direction={direction} role="img" aria-label={`${what} ${words} from last week`}>
      <Icon name={ARROW[direction]} size={16} />
      {direction === 'flat' ? 'Flat' : `${pct}%`}
    </span>
  );
}

export function slugFor(teamKey: string): string {
  return teamKey.replace(/_/g, '-');
}

export function headlineFor(team: CostTeam) {
  const head = teamHeadline(team);
  return {
    ...head,
    text: head.output && head.weekCost !== null ? `${formatMoney(head.weekCost)} per ${head.output.unit}` : 'No outputs yet',
  };
}

export { costPer, totalSpend };
