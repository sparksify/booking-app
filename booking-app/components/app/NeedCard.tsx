import Link from 'next/link';
import Icon from '@/components/shell/icons';
import type { DecisionAction, NeedItem } from '@/lib/data/types';
import { formatAgo, formatDate, formatDollars } from './format';
import { Pill } from './ui';

interface Props {
  item: NeedItem;
  from: string;
  onAct: (id: string, action: DecisionAction) => void;
  onUndo: (id: string) => void;
}

function buttonClass(tone: DecisionAction['tone']): string {
  if (tone === 'primary') return 'kx-btn kx-btn-primary';
  if (tone === 'danger') return 'kx-btn kx-btn-danger';
  return 'kx-btn kx-btn-quiet';
}

/** A decision Steve can resolve in place. In Phase 1 the tap only changes this screen; Phase 2 writes a decision record. */
export default function NeedCard({ item, from, onAct, onUndo }: Props) {
  const finished = item.status === 'done';
  return (
    <li className="kx-card kx-need" data-done={finished}>
      <div className="kx-need-top">
        <Pill tone="accent">{item.business}</Pill>
        {item.valueUsd ? <span className="kx-value">{formatDollars(item.valueUsd)}</span> : null}
      </div>
      <h3>{item.title}</h3>
      <p className="kx-detail">{item.detail}</p>
      <p className="kx-meta">
        Added {formatAgo(item.createdAt, from)}
        {item.dueAt ? ` · Due ${formatDate(item.dueAt)}` : ''}
      </p>
      {finished ? (
        <div className="kx-actions">
          <span className="kx-outcome"><Icon name="check" size={18} />{item.outcome || 'Done'}</span>
          <button type="button" className="kx-btn kx-btn-quiet" onClick={() => onUndo(item.id)}>Undo</button>
        </div>
      ) : (
        <div className="kx-actions kx-actions-wrap">
          {item.actions.map(action => (
            <button key={action.key} type="button" className={buttonClass(action.tone)} onClick={() => onAct(item.id, action)}>{action.label}</button>
          ))}
          {item.href ? <Link href={item.href} className="kx-btn kx-btn-quiet">Open</Link> : null}
        </div>
      )}
    </li>
  );
}
