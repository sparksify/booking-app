import ProjectsScreen from '@/components/app/ProjectsScreen';
import { getDataSource } from '@/lib/data/index.mjs';
import { screenProps, type ScreenProps } from '@/lib/screenPage';
import type { ProjectsSnapshot } from '@/lib/data/types';

export default function ProjectsPage({ snapshot, perms, navOrder, platformLogo }: ScreenProps<ProjectsSnapshot>) {
  return <ProjectsScreen snapshot={snapshot} perms={perms} navOrder={navOrder} platformLogo={platformLogo} />;
}

ProjectsPage.largeTitle = true;

export const getServerSideProps = screenProps('/dashboard/projects', () => getDataSource().getProjects());
