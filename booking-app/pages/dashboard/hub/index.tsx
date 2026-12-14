import type { GetServerSideProps } from 'next';
import HomeScreen from '@/components/app/HomeScreen';
import { getDataSource } from '@/lib/data/index.mjs';
import type { HomeSnapshot } from '@/lib/data/types';
import { guardDashboardPage } from '@/lib/pageAccess';

interface Props {
  snapshot: HomeSnapshot;
  perms: Record<string, boolean>;
  navOrder: string[] | null;
  platformLogo: string | null;
}

export default function HomePage({ snapshot, perms, navOrder, platformLogo }: Props) {
  return <HomeScreen snapshot={snapshot} perms={perms} navOrder={navOrder} platformLogo={platformLogo} />;
}

HomePage.largeTitle = true;

export const getServerSideProps: GetServerSideProps<Props> = async context => {
  const gate = await guardDashboardPage(context, '/dashboard/hub');
  if ('redirect' in gate) return gate as { redirect: { destination: string; permanent: boolean } };
  context.res.setHeader('Cache-Control', 'private, no-store');
  const home = await getDataSource().getHome();
  const snapshot = (gate.perms as Record<string, boolean>).page_executive === true ? home : { ...home, executive: null };
  return {
    props: {
      snapshot,
      perms: gate.perms as Record<string, boolean>,
      navOrder: gate.navOrder ?? null,
      platformLogo: gate.logo ?? null,
    },
  };
};
