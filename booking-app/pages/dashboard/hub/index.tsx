import type { GetServerSideProps } from 'next';
import HomeScreen from '@/components/app/HomeScreen';
import CommandHome from '@/components/command/CommandHome';
import type { CommandSnapshot } from '@/components/command/types';
import { commandAccess } from '@/lib/command/auth.mjs';
import { loadCommandCenter } from '@/lib/command/load.mjs';
import { getDataSource } from '@/lib/data/index.mjs';
import type { HomeSnapshot } from '@/lib/data/types';
import { guardDashboardPage } from '@/lib/pageAccess';
import { getRole } from '@/lib/role';

interface Props {
  snapshot: HomeSnapshot | null;
  command: CommandSnapshot | null;
  perms: Record<string, boolean>;
  navOrder: string[] | null;
  platformLogo: string | null;
}

export default function HomePage({ snapshot, command, perms, navOrder, platformLogo }: Props) {
  if (command) return <CommandHome snapshot={command} perms={perms} navOrder={navOrder} platformLogo={platformLogo} />;
  return <HomeScreen snapshot={snapshot as HomeSnapshot} perms={perms} navOrder={navOrder} platformLogo={platformLogo} />;
}

HomePage.largeTitle = true;

export const getServerSideProps: GetServerSideProps<Props> = async context => {
  const gate = await guardDashboardPage(context, '/dashboard/hub');
  if ('redirect' in gate) return gate as { redirect: { destination: string; permanent: boolean } };
  context.res.setHeader('Cache-Control', 'private, no-store');
  const shell = {
    perms: gate.perms as Record<string, boolean>,
    navOrder: gate.navOrder ?? null,
    platformLogo: gate.logo ?? null,
  };
  let role = 'member';
  try {
    role = await getRole((gate as { session?: { user?: { email?: string } } }).session?.user?.email);
  } catch {
    role = 'member';
  }
  if (commandAccess(role)) {
    return { props: { snapshot: null, command: await loadCommandCenter(), ...shell } };
  }
  const home = await getDataSource().getHome();
  const snapshot = shell.perms.page_executive === true ? home : { ...home, executive: null };
  return { props: { snapshot, command: null, ...shell } };
};
