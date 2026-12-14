import IdeasScreen from '@/components/app/IdeasScreen';
import { getDataSource } from '@/lib/data/index.mjs';
import { screenProps, type ScreenProps } from '@/lib/screenPage';
import type { IdeasSnapshot } from '@/lib/data/types';

export default function IdeasPage({ snapshot, perms, navOrder, platformLogo }: ScreenProps<IdeasSnapshot>) {
  return <IdeasScreen snapshot={snapshot} perms={perms} navOrder={navOrder} platformLogo={platformLogo} />;
}

IdeasPage.largeTitle = true;

export const getServerSideProps = screenProps('/dashboard/ideas', () => getDataSource().getIdeas());
