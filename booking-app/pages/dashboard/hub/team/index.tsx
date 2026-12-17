import TeamScreen from '@/components/command/TeamScreen';
import type { CommandSnapshot } from '@/components/command/types';
import { commandPageProps } from '@/lib/command/page.mjs';
import type { GetServerSideProps } from 'next';

interface Props {
  snapshot: CommandSnapshot;
  perms: Record<string, boolean>;
  navOrder: string[] | null;
  platformLogo: string | null;
}

export default function TeamRoute(props: Props) {
  return <TeamScreen {...props} />;
}

TeamRoute.largeTitle = true;

export const getServerSideProps: GetServerSideProps<Props> = context =>
  commandPageProps(context, '/dashboard/hub/team') as ReturnType<GetServerSideProps<Props>>;
