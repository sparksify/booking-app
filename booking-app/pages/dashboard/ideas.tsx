import IdeasScreen from '@/components/app/IdeasScreen';
import { screenProps, type ScreenProps } from '@/lib/screenPage';

export default function IdeasPage({ perms, navOrder, platformLogo }: ScreenProps<null>) {
  return <IdeasScreen perms={perms} navOrder={navOrder} platformLogo={platformLogo} />;
}

IdeasPage.largeTitle = true;

// Fetch personal data through the session-checked, no-store API only.
export const getServerSideProps = screenProps('/dashboard/ideas', async () => null);
