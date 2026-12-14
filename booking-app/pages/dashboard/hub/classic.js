import Head from 'next/head';
import HubScreen from '@/components/hub/HubScreen';
import { loadHub, presentHealth } from '@/lib/hub/desk.mjs';
import { BUSINESS_DEFS } from '@/lib/hub/pulse.mjs';
import { guardDashboardPage } from '@/lib/pageAccess';
import { getSupabaseAdmin } from '@/lib/supabase';

function fallbackBusinesses() {
  return BUSINESS_DEFS.map(business => ({
    key: business.key,
    name: business.name,
    line: business.line,
    connected: false,
    reason: 'Could not be read',
    metrics: null,
    warning: '',
  }));
}

export default function HubClassicPage(props) {
  return (
    <>
      <Head>
        <title>Classic Hub</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="application-name" content="Hub" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Hub" />
        <meta name="theme-color" content="#0D1B2E" />
        <link rel="manifest" href="/kanso.webmanifest" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
      </Head>
      <HubScreen {...props} />
    </>
  );
}

HubClassicPage.noShell = true;

export async function getServerSideProps(context) {
  const gate = await guardDashboardPage(context, '/dashboard/hub/classic');
  if (gate.redirect) return gate;
  context.res.setHeader('Cache-Control', 'private, no-store');
  const now = new Date();
  let payload = {
    businesses: fallbackBusinesses(),
    needs: { state: 'error', items: [] },
    health: { state: 'error', rows: presentHealth([]) },
  };
  try {
    payload = await loadHub(getSupabaseAdmin(), now);
  } catch (error) {
    console.error('hub', error?.code || error?.message);
  }
  return {
    props: {
      perms: gate.perms,
      platformLogo: gate.logo,
      navOrder: gate.navOrder,
      businesses: payload.businesses,
      needs: payload.needs,
      health: payload.health,
      generatedAt: now.toISOString(),
    },
  };
}
