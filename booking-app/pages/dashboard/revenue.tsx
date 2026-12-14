import RevenueScreen from '@/components/app/RevenueScreen';
import { getDataSource } from '@/lib/data/index.mjs';
import { screenProps, type ScreenProps } from '@/lib/screenPage';
import type { RevenueSnapshot } from '@/lib/data/types';

export default function RevenuePage({ snapshot, perms, navOrder, platformLogo }: ScreenProps<RevenueSnapshot>) {
  return <RevenueScreen snapshot={snapshot} perms={perms} navOrder={navOrder} platformLogo={platformLogo} />;
}

RevenuePage.largeTitle = true;

export const getServerSideProps = screenProps('/dashboard/revenue', () => getDataSource().getRevenue());
