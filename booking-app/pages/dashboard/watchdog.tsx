import WatchdogScreen from '@/components/app/WatchdogScreen';
import { getDataSource } from '@/lib/data/index.mjs';
import { screenProps, type ScreenProps } from '@/lib/screenPage';
import type { WatchdogSnapshot } from '@/lib/data/types';

export default function WatchdogPage({ snapshot, perms, navOrder, platformLogo }: ScreenProps<WatchdogSnapshot>) {
  return <WatchdogScreen snapshot={snapshot} perms={perms} navOrder={navOrder} platformLogo={platformLogo} />;
}

WatchdogPage.largeTitle = true;

export const getServerSideProps = screenProps('/dashboard/watchdog', () => getDataSource().getWatchdog());
