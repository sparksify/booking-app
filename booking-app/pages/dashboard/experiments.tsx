import ExperimentsScreen from '@/components/app/ExperimentsScreen';
import { getDataSource } from '@/lib/data/index.mjs';
import { screenProps, type ScreenProps } from '@/lib/screenPage';
import type { ExperimentsSnapshot } from '@/lib/data/types';

export default function ExperimentsPage({ snapshot, perms, navOrder, platformLogo }: ScreenProps<ExperimentsSnapshot>) {
  return <ExperimentsScreen snapshot={snapshot} perms={perms} navOrder={navOrder} platformLogo={platformLogo} />;
}

ExperimentsPage.largeTitle = true;

export const getServerSideProps = screenProps('/dashboard/experiments', () => getDataSource().getExperiments());
