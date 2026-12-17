import ProjectIndex from '@/components/command/ProjectIndex';
import type { CommandSnapshot } from '@/components/command/types';
import { commandPageProps } from '@/lib/command/page.mjs';
import type { GetServerSideProps } from 'next';

interface Props {
  snapshot: CommandSnapshot;
  perms: Record<string, boolean>;
  navOrder: string[] | null;
  platformLogo: string | null;
}

export default function ProjectsRoute(props: Props) {
  return <ProjectIndex {...props} />;
}

ProjectsRoute.largeTitle = true;

export const getServerSideProps: GetServerSideProps<Props> = context =>
  commandPageProps(context, '/dashboard/hub/projects') as ReturnType<GetServerSideProps<Props>>;
