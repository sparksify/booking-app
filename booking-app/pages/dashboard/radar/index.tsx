import type { GetServerSideProps } from 'next';
import RadarScreen, { RADAR_TABS, type RadarTab } from '@/components/app/RadarScreen';
import { getDataSource } from '@/lib/data/index.mjs';
import type { RadarSnapshot } from '@/lib/data/types';
import { guardDashboardPage } from '@/lib/pageAccess';

interface Props {
  snapshot: RadarSnapshot;
  initialTab: RadarTab;
  perms: Record<string, boolean>;
  navOrder: string[] | null;
  platformLogo: string | null;
}

export default function RadarPage({ snapshot, initialTab, perms, navOrder, platformLogo }: Props) {
  return <RadarScreen snapshot={snapshot} initialTab={initialTab} perms={perms} navOrder={navOrder} platformLogo={platformLogo} />;
}

RadarPage.largeTitle = true;

const TAB_KEYS = new Set<string>(RADAR_TABS.map(tab => tab.key));

export const getServerSideProps: GetServerSideProps<Props> = async context => {
  const gate = await guardDashboardPage(context, '/dashboard/radar');
  if ('redirect' in gate) return gate as { redirect: { destination: string; permanent: boolean } };

  // Links from before the merge (?tab=registry, ?q=..., ?status=...) belong to the registry page.
  const raw = context.query.tab;
  const tab = Array.isArray(raw) ? raw[0] : raw;
  const otherParams = Object.keys(context.query).some(key => key !== 'tab');
  if ((tab && !TAB_KEYS.has(tab)) || otherParams) {
    const url = context.req.url || '';
    const search = url.includes('?') ? url.slice(url.indexOf('?')) : '';
    return { redirect: { destination: `/dashboard/radar/registry${search}`, permanent: false } };
  }

  context.res.setHeader('Cache-Control', 'private, no-store');
  const snapshot = await getDataSource().getRadar();
  return {
    props: {
      snapshot,
      initialTab: (tab && TAB_KEYS.has(tab) ? tab : 'pipeline') as RadarTab,
      perms: gate.perms as Record<string, boolean>,
      navOrder: gate.navOrder ?? null,
      platformLogo: gate.logo ?? null,
    },
  };
};
