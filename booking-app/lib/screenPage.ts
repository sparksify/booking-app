import type { GetServerSideProps } from 'next';
import { guardDashboardPage } from '@/lib/pageAccess';

export interface ScreenProps<T> {
  snapshot: T;
  perms: Record<string, boolean>;
  navOrder: string[] | null;
  platformLogo: string | null;
}

/** Shared getServerSideProps for the redesigned screens: permission guard, no caching, one data-layer read. */
export function screenProps<T>(path: string, load: () => Promise<T>): GetServerSideProps<ScreenProps<T>> {
  return async context => {
    const gate = await guardDashboardPage(context, path);
    if ('redirect' in gate) return gate as { redirect: { destination: string; permanent: boolean } };
    context.res.setHeader('Cache-Control', 'private, no-store');
    return {
      props: {
        snapshot: await load(),
        perms: gate.perms as Record<string, boolean>,
        navOrder: gate.navOrder ?? null,
        platformLogo: gate.logo ?? null,
      },
    };
  };
}
