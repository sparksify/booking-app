import Link from 'next/link';
import AppScreen from '@/components/shell/AppScreen';
import { Empty, Section, type ShellProps } from '@/components/app/ui';
import { formatDay, greetingFor } from '@/components/app/format';
import { ActivityRow, NeedBlock, ProjectCard, SampleBanner } from './bits';
import type { CommandSnapshot } from './types';

interface Props extends ShellProps {
  snapshot: CommandSnapshot;
}

export default function CommandHome({ snapshot, perms, navOrder, platformLogo }: Props) {
  const open = snapshot.items.filter(item => item.status === 'open');
  const feed = snapshot.activity.slice(0, 12);

  return (
    <AppScreen
      title={`${greetingFor(snapshot.generatedAt)}, Steve.`}
      subtitle={`Command center · ${formatDay(snapshot.generatedAt)}`}
      activeHref="/dashboard/hub"
      perms={perms}
      navOrder={navOrder}
      platformLogo={platformLogo}
    >
      <SampleBanner sample={snapshot.sample} />

      <Section title="Needs you" count={open.length}>
        {open.length === 0 ? <Empty>Nothing needs you right now.</Empty> : null}
        <ul className="kx-stack">
          {open.map(item => (
            <li key={item.id}><NeedBlock item={item} from={snapshot.generatedAt} /></li>
          ))}
        </ul>
      </Section>

      <Section title="Projects" count={snapshot.projects.length}>
        <ul className="kx-project-grid">
          {snapshot.projects.map(project => (
            <li key={project.id}><ProjectCard project={project} /></li>
          ))}
        </ul>
        <p className="kx-footnote"><Link href="/dashboard/hub/projects">All projects</Link></p>
      </Section>

      <Section title="Team activity">
        {feed.length === 0 ? <Empty>No activity yet.</Empty> : null}
        <ul className="kx-list kx-card">
          {feed.map(entry => (
            <li key={entry.id}><ActivityRow entry={entry} from={snapshot.generatedAt} /></li>
          ))}
        </ul>
        <p className="kx-footnote"><Link href="/dashboard/hub/team">See the team</Link></p>
      </Section>

      <p className="kx-footnote">
        The earlier pulse view is still here. <Link href="/dashboard/hub/classic">Open the classic Hub</Link>.
      </p>
    </AppScreen>
  );
}
