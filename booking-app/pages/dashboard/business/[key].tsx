import type { GetServerSideProps } from 'next';
import BusinessScreen from '@/components/app/BusinessScreen';
import { getDataSource } from '@/lib/data/index.mjs';
import type { BusinessPulse } from '@/lib/data/types';
import { guardDashboardPage } from '@/lib/pageAccess';

interface Props {
  business: BusinessPulse;
  perms: Record<string, boolean>;
  navOrder: string[] | null;
  platformLogo: string | null;
}

export default function BusinessPage({ business, perms, navOrder, platformLogo }: Props) {
  return <BusinessScreen business={business} perms={perms} navOrder={navOrder} platformLogo={platformLogo} />;
}

BusinessPage.largeTitle = true;

// URL slugs use hyphens; data keys use underscores.
export const getServerSideProps: GetServerSideProps<Props> = async context => {
  const slug = String(context.params?.key || '');
  const gate = await guardDashboardPage(context, `/dashboard/business/${slug}`);
  if ('redirect' in gate) return gate as { redirect: { destination: string; permanent: boolean } };
  const business = await getDataSource().getBusiness(slug.replace(/-/g, '_'));
  if (!business || business.connected) return { notFound: true };
  context.res.setHeader('Cache-Control', 'private, no-store');
  return {
    props: {
      business,
      perms: gate.perms as Record<string, boolean>,
      navOrder: gate.navOrder ?? null,
      platformLogo: gate.logo ?? null,
    },
  };
};
