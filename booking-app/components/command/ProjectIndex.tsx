import AppScreen from '@/components/shell/AppScreen';
import { Section, type ShellProps } from '@/components/app/ui';
import { ProjectCard, ProjectChips, SampleBanner } from './bits';
import type { CommandSnapshot } from './types';

interface Props extends ShellProps {
  snapshot: CommandSnapshot;
}

export default function ProjectIndex({ snapshot, perms, navOrder, platformLogo }: Props) {
  const blocked = snapshot.projects.filter(project => project.blocked).length;
  return (
    <AppScreen
      title="Projects"
      subtitle={blocked ? `${snapshot.projects.length} projects · ${blocked} blocked` : `${snapshot.projects.length} projects`}
      activeHref="/dashboard/hub/projects"
      perms={perms}
      navOrder={navOrder}
      platformLogo={platformLogo}
    >
      <SampleBanner sample={snapshot.sample} />
      <ProjectChips projects={snapshot.projects} />
      <Section title="All projects">
        <ul className="kx-project-grid">
          {snapshot.projects.map(project => (
            <li key={project.id}><ProjectCard project={project} /></li>
          ))}
        </ul>
      </Section>
    </AppScreen>
  );
}
