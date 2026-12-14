import Head from 'next/head';
import HubScreen from '@/components/hub/HubScreen';
import { loadDrill } from '@/lib/hub/pulse.mjs';
import { guardDashboardPage } from '@/lib/pageAccess';
import { getSupabaseAdmin } from '@/lib/supabase';

function one(value) {
  return Array.isArray(value) ? value[0] : value;
}

export default function HubDrillPage(props) {
  return (
    <>
      <Head>
        <title>{`${props.drill.business.name} · ${props.drill.metric.label}`}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="theme-color" content="#0D1B2E" />
        <link rel="manifest" href="/hub.webmanifest" />
        <link rel="apple-touch-icon" href="/icons/icon-192.png" />
      </Head>
      <HubScreen {...props} />
    </>
  );
}

export async function getServerSideProps(context) {
  const gate = await guardDashboardPage(context, '/dashboard/hub');
  if (gate.redirect) return gate;
  context.res.setHeader('Cache-Control', 'private, no-store');
  const pageRaw = String(one(context.query.page) || '0');
  const page = /^\d+$/.test(pageRaw) ? Number(pageRaw) : 0;
  let drill = null;
  try {
    drill = await loadDrill(
      getSupabaseAdmin(),
      one(context.query.business),
      one(context.query.metric),
      page,
    );
  } catch (error) {
    console.error('hub drill', error?.code || error?.message);
    return { redirect: { destination: '/dashboard/hub', permanent: false } };
  }
  if (!drill) return { notFound: true };
  return {
    props: {
      perms: gate.perms,
      platformLogo: gate.logo,
      navOrder: gate.navOrder,
      drill: JSON.parse(JSON.stringify(drill)),
    },
  };
}
