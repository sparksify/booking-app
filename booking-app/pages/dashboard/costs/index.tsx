import type { GetServerSideProps } from 'next';
import CostsScreen from '@/components/app/CostsScreen';
import { getDataSource } from '@/lib/data/index.mjs';
import type { CostsSnapshot } from '@/lib/data/types';
import { guardDashboardPage } from '@/lib/pageAccess';

interface Props {
  snapshot: CostsSnapshot;
  perms: Record<string, boolean>;
  navOrder: string[] | null;
  platformLogo: string | null;
}

export default function CostsPage({ snapshot, perms, navOrder, platformLogo }: Props) {
  return <CostsScreen snapshot={snapshot} perms={perms} navOrder={navOrder} platformLogo={platformLogo} />;
}

CostsPage.largeTitle = true;

export const getServerSideProps: GetServerSideProps<Props> = async context => {
  const gate = await guardDashboardPage(context, '/dashboard/costs');
  if ('redirect' in gate) return gate as { redirect: { destination: string; permanent: boolean } };
  context.res.setHeader('Cache-Control', 'private, no-store');
  return {
    props: {
      snapshot: await getDataSource().getCosts(),
      perms: gate.perms as Record<string, boolean>,
      navOrder: gate.navOrder ?? null,
      platformLogo: gate.logo ?? null,
    },
  };
};
