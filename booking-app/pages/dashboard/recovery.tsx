import RecoveryScreen from '@/components/app/RecoveryScreen';
import { getDataSource } from '@/lib/data/index.mjs';
import { screenProps, type ScreenProps } from '@/lib/screenPage';
import type { RecoverySnapshot } from '@/lib/data/types';

export default function RecoveryPage({ snapshot, perms, navOrder, platformLogo }: ScreenProps<RecoverySnapshot>) {
  return <RecoveryScreen snapshot={snapshot} perms={perms} navOrder={navOrder} platformLogo={platformLogo} />;
}

RecoveryPage.largeTitle = true;

export const getServerSideProps = screenProps('/dashboard/recovery', () => getDataSource().getRecovery());
