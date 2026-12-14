import WorkforceScreen from '@/components/app/WorkforceScreen';
import { getDataSource } from '@/lib/data/index.mjs';
import { screenProps, type ScreenProps } from '@/lib/screenPage';
import type { WorkforceSnapshot } from '@/lib/data/types';

export default function WorkforcePage({ snapshot, perms, navOrder, platformLogo }: ScreenProps<WorkforceSnapshot>) {
  return <WorkforceScreen snapshot={snapshot} perms={perms} navOrder={navOrder} platformLogo={platformLogo} />;
}

WorkforcePage.largeTitle = true;

export const getServerSideProps = screenProps('/dashboard/workforce', () => getDataSource().getWorkforce());
