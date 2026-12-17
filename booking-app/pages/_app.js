import Head from 'next/head';
import { useRouter } from 'next/router';
import { useEffect } from 'react';
import { SessionProvider } from 'next-auth/react';
import MobileShell from '@/components/shell/MobileShell';
import '@/styles/globals.css';
import '@/styles/shell.css';
import '@/styles/command.css';

export default function App({ Component, pageProps: { session, ...pageProps } }) {
  const { pathname } = useRouter();
  const inDashboard = pathname.startsWith('/dashboard') && pathname !== '/dashboard/login';
  const showShell = inDashboard && !Component.noShell;

  useEffect(() => {
    if (!inDashboard || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/dashboard/hub-sw.js').catch(() => {});
  }, [inDashboard]);

  return (
    <SessionProvider session={session}>
      {inDashboard ? (
        <Head>
          <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
          <meta name="application-name" content="KANSO" />
          <meta name="apple-mobile-web-app-capable" content="yes" />
          <meta name="mobile-web-app-capable" content="yes" />
          <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
          <meta name="apple-mobile-web-app-title" content="KANSO" />
          <meta name="theme-color" content="#0D1B2E" />
          <link rel="manifest" href="/kanso.webmanifest" />
        </Head>
      ) : null}
      {showShell ? (
        <MobileShell
          perms={pageProps.perms}
          navOrder={pageProps.navOrder}
          platformLogo={pageProps.platformLogo}
          largeTitle={Boolean(Component.largeTitle)}
        />
      ) : null}
      <Component {...pageProps} />
    </SessionProvider>
  );
}
