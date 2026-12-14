import Link from 'next/link';
import { useRouter } from 'next/router';
import { useState } from 'react';
import AppScreen from '@/components/shell/AppScreen';
import Icon from '@/components/shell/icons';
import type { RadarSnapshot, PipelineStageKey, ReplyTone } from '@/lib/data/types';
import { formatAgo, formatCount } from './format';
import { Empty, Pill, Section } from './ui';

export type RadarTab = 'pipeline' | 'outreach' | 'replies';

export const RADAR_TABS: Array<{ key: RadarTab; label: string }> = [
  { key: 'pipeline', label: 'Pipeline' },
  { key: 'outreach', label: 'Outreach' },
  { key: 'replies', label: 'Replies' },
];

interface Props {
  snapshot: RadarSnapshot;
  initialTab: RadarTab;
  perms?: Record<string, boolean> | null;
  navOrder?: string[] | null;
  platformLogo?: string | null;
}

const STAGE_LABEL: Record<PipelineStageKey, string> = {
  discovered: 'Discovered',
  qualified: 'Qualified',
  owner_found: 'Owner found',
  email_verified: 'Email verified',
  contacted: 'Contacted',
  replied: 'Replied',
  booked: 'Booked',
};

const TONE: Record<ReplyTone, { label: string; tone: 'good' | 'accent' | 'neutral' | 'warn' }> = {
  interested: { label: 'Interested', tone: 'good' },
  question: { label: 'Question', tone: 'accent' },
  not_now: { label: 'Not now', tone: 'neutral' },
  out_of_office: { label: 'Out of office', tone: 'warn' },
};

const TOOLS = [
  { href: '/dashboard/radar/registry', label: 'Registry', hint: 'Every brand and franchise record' },
  { href: '/dashboard/pipeline', label: 'Pipeline runs', hint: 'Start and review prospect runs' },
  { href: '/dashboard/scout', label: 'Scout controls', hint: 'Start or pause discovery' },
  { href: '/dashboard/genesis-pipeline', label: 'Enrichment results', hint: 'Owner and email matches' },
];

export default function RadarScreen({ snapshot, initialTab, perms, navOrder, platformLogo }: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<RadarTab>(initialTab);

  function choose(next: RadarTab) {
    setTab(next);
    router.replace({ pathname: router.pathname, query: next === 'pipeline' ? {} : { tab: next } }, undefined, { shallow: true, scroll: false });
  }

  const unread = snapshot.replies.filter(reply => !reply.handled).length;

  return (
    <AppScreen title="RADAR" subtitle="Franchise-prospect outreach" activeHref="/dashboard/radar" perms={perms} navOrder={navOrder} platformLogo={platformLogo}>
      <div className="kx-demo-note" role="note">Sample data. Live numbers are not connected to this screen yet.</div>

      <div className="kx-seg-wrap">
        <div className="kx-seg" role="tablist" aria-label="RADAR views">
          {RADAR_TABS.map(item => (
            <button
              key={item.key}
              type="button"
              role="tab"
              id={`radar-tab-${item.key}`}
              aria-selected={tab === item.key}
              aria-controls={`radar-panel-${item.key}`}
              data-active={tab === item.key}
              onClick={() => choose(item.key)}
            >
              {item.label}
              {item.key === 'replies' && unread > 0 ? <span className="kx-badge">{unread}</span> : null}
            </button>
          ))}
        </div>
      </div>

      <div role="tabpanel" id={`radar-panel-${tab}`} aria-labelledby={`radar-tab-${tab}`} key={tab} className="kx-panel">
        {tab === 'pipeline' ? <PipelineTab snapshot={snapshot} /> : null}
        {tab === 'outreach' ? <OutreachTab snapshot={snapshot} /> : null}
        {tab === 'replies' ? <RepliesTab snapshot={snapshot} /> : null}
      </div>
    </AppScreen>
  );
}

function PipelineTab({ snapshot }: { snapshot: RadarSnapshot }) {
  const top = snapshot.stages[0]?.count || 1;
  return (
    <>
      <div className="kx-summary" aria-label="Today">
        <div className="kx-summary-item"><strong>{snapshot.today.discovered}</strong><span>Discovered today</span></div>
        <div className="kx-summary-item"><strong>{snapshot.today.contacted}</strong><span>Contacted</span></div>
        <div className="kx-summary-item"><strong>{snapshot.today.replies}</strong><span>Replies</span></div>
      </div>

      <Section title="Funnel">
        <div className="kx-card">
          <ol className="kx-funnel">
            {snapshot.stages.map((stage, index) => {
              const previous = index === 0 ? null : snapshot.stages[index - 1].count;
              const rate = previous ? Math.round((stage.count / previous) * 100) : null;
              return (
                <li key={stage.key}>
                  <div className="kx-funnel-head">
                    <span>{stage.label}</span>
                    <span><strong>{formatCount(stage.count)}</strong>{rate !== null ? <em>{rate}%</em> : null}</span>
                  </div>
                  <div className="kx-bar-track" aria-hidden="true">
                    <div className="kx-bar-fill" style={{ width: `${Math.max(3, (stage.count / top) * 100)}%` }} />
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </Section>

      <Section title="Recent prospects">
        {snapshot.prospects.length === 0 ? <Empty>No prospects yet.</Empty> : null}
        <ul className="kx-list kx-card">
          {snapshot.prospects.map(prospect => (
            <li key={prospect.id} className="kx-list-row">
              <span className="kx-score" aria-label={`Score ${prospect.score}`}>{prospect.score}</span>
              <span className="kx-list-text">
                <strong>{prospect.company}</strong>
                <small>{prospect.place} · {formatAgo(prospect.updatedAt, snapshot.generatedAt)}</small>
              </span>
              <Pill tone={prospect.stage === 'booked' ? 'good' : prospect.stage === 'replied' ? 'accent' : 'neutral'}>{STAGE_LABEL[prospect.stage]}</Pill>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="More RADAR tools">
        <ul className="kx-list kx-card">
          {TOOLS.map(tool => (
            <li key={tool.href}>
              <Link href={tool.href} className="kx-list-row kx-list-link">
                <span className="kx-list-text">
                  <strong>{tool.label}</strong>
                  <small>{tool.hint}</small>
                </span>
                <Icon name="chevron" size={18} className="kx-muted-icon" />
              </Link>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}

function OutreachTab({ snapshot }: { snapshot: RadarSnapshot }) {
  const { sending } = snapshot;
  const used = Math.min(100, Math.round((sending.sentToday / sending.dailyCap) * 100));
  const unhealthy = sending.inboxesTotal - sending.inboxesHealthy;
  return (
    <>
      <Section title="Sending today">
        <div className="kx-card">
          <p className="kx-big">{formatCount(sending.sentToday)}<span> of {formatCount(sending.dailyCap)} sent</span></p>
          <div className="kx-bar-track" role="progressbar" aria-valuemin={0} aria-valuemax={sending.dailyCap} aria-valuenow={sending.sentToday} aria-label="Daily sending cap used">
            <div className="kx-bar-fill" style={{ width: `${used}%` }} />
          </div>
          <p className="kx-health kx-spaced">
            <span className="kx-dot" data-status={unhealthy > 0 ? 'yellow' : 'green'} aria-hidden="true" />
            <span><strong>{sending.inboxesHealthy} of {sending.inboxesTotal} inboxes healthy</strong>{unhealthy > 0 ? ' · one needs a look' : ''}</span>
          </p>
        </div>
      </Section>

      <Section title="Campaigns" count={snapshot.campaigns.length}>
        <ul className="kx-stack">
          {snapshot.campaigns.map(campaign => (
            <li key={campaign.id} className="kx-card">
              <div className="kx-card-head">
                <h3>{campaign.name}</h3>
                <Pill tone={campaign.status === 'sending' ? 'good' : campaign.status === 'paused' ? 'warn' : 'neutral'}>
                  {campaign.status === 'sending' ? 'Sending' : campaign.status === 'paused' ? 'Paused' : 'Draft'}
                </Pill>
              </div>
              <dl className="kx-metrics kx-metrics-3">
                <div><dt>Sent</dt><dd>{formatCount(campaign.sent)}</dd></div>
                <div><dt>Opened</dt><dd>{formatCount(campaign.opened)}</dd></div>
                <div><dt>Replied</dt><dd>{formatCount(campaign.replied)}</dd></div>
              </dl>
              {campaign.queued > 0 ? <p className="kx-meta">{campaign.queued} drafted and waiting for approval</p> : null}
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}

function RepliesTab({ snapshot }: { snapshot: RadarSnapshot }) {
  const [handled, setHandled] = useState<Record<string, boolean>>({});
  return (
    <Section title="Replies" count={snapshot.replies.filter(reply => !reply.handled && !handled[reply.id]).length}>
      {snapshot.replies.length === 0 ? <Empty>No replies yet.</Empty> : null}
      <ul className="kx-stack">
        {snapshot.replies.map(reply => {
          const isHandled = reply.handled || handled[reply.id];
          const tone = TONE[reply.tone];
          return (
            <li key={reply.id} className="kx-card kx-reply" data-done={isHandled}>
              <div className="kx-card-head">
                <div>
                  <h3>{reply.from}</h3>
                  <p className="kx-line">{reply.company} · {formatAgo(reply.receivedAt, snapshot.generatedAt)}</p>
                </div>
                <Pill tone={tone.tone}>{tone.label}</Pill>
              </div>
              <p className="kx-detail">{reply.preview}</p>
              {!isHandled ? (
                <div className="kx-actions">
                  <button type="button" className="kx-btn kx-btn-primary" onClick={() => setHandled(current => ({ ...current, [reply.id]: true }))}>
                    <Icon name="check" size={18} />Mark handled
                  </button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
