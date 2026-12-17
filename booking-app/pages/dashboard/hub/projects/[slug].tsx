import ProjectPage from '@/components/command/ProjectPage';
import type { CommandSnapshot } from '@/components/command/types';
import { commandPageProps } from '@/lib/command/page.mjs';
import type { GetServerSideProps } from 'next';

interface Props {
  snapshot: CommandSnapshot;
  slug: string;
  perms: Record<string, boolean>;
  navOrder: string[] | null;
  platformLogo: string | null;
}

export default function ProjectRoute({ snapshot, slug, perms, navOrder, platformLogo }: Props) {
  const project = snapshot.projects.find(item => item.id === slug);
  if (!project) return null;
  return <ProjectPage snapshot={snapshot} project={project} perms={perms} navOrder={navOrder} platformLogo={platformLogo} />;
}

ProjectRoute.largeTitle = true;

export const getServerSideProps: GetServerSideProps<Props> = async context => {
  const gate = await commandPageProps(context, '/dashboard/hub/projects') as { props: Props } | { redirect: { destination: string; permanent: boolean } };
  if (!('props' in gate)) return gate;
  const slug = String(context.params?.slug || '');
  const snapshot = gate.props.snapshot;
  if (!snapshot.projects.some(project => project.id === slug)) return { notFound: true };
  return { props: { ...gate.props, slug } };
};
