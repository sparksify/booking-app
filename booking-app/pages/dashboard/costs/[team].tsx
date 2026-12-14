import type { GetServerSideProps } from 'next';
import CostTeamScreen from '@/components/app/CostTeamScreen';
import { getDataSource } from '@/lib/data/index.mjs';
import type { CostTeam } from '@/lib/data/types';
import { guardDashboardPage } from '@/lib/pageAccess';

interface Props {
  team: CostTeam;
  monthLabel: string;
  perms: Record<string, boolean>;
  navOrder: string[] | null;
  platformLogo: string | null;
}

export default function CostTeamPage({ team, monthLabel, perms, navOrder, platformLogo }: Props) {
  return <CostTeamScreen team={team} monthLabel={monthLabel} perms={perms} navOrder={navOrder} platformLogo={platformLogo} />;
}

CostTeamPage.largeTitle = true;

// URL slugs use hyphens; team keys use underscores.
export const getServerSideProps: GetServerSideProps<Props> = async context => {
  const gate = await guardDashboardPage(context, '/dashboard/costs');
  if ('redirect' in gate) return gate as { redirect: { destination: string; permanent: boolean } };
  const source = getDataSource();
  const team = await source.getCostTeam(String(context.params?.team || '').replace(/-/g, '_'));
  if (!team) return { notFound: true };
  const { monthLabel } = await source.getCosts();
  context.res.setHeader('Cache-Control', 'private, no-store');
  return {
    props: {
      team,
      monthLabel,
      perms: gate.perms as Record<string, boolean>,
      navOrder: gate.navOrder ?? null,
      platformLogo: gate.logo ?? null,
    },
  };
};
