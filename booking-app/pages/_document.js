import Document, { Html, Head, Main, NextScript } from 'next/document';

/**
 * Custom document: injects the uploadable favicon app-wide. The href is a
 * static API route (/api/favicon) that serves whatever icon is set in Settings,
 * so this link works on every page (dashboard + public booking pages).
 *
 * Dashboard pages also get the KANSO home-screen icon, so "Add to Home Screen"
 * on an iPhone uses the app icon rather than the favicon.
 */
export default class MyDocument extends Document {
  render() {
    const page = this.props.__NEXT_DATA__?.page || '';
    const dashboard = page.startsWith('/dashboard');
    return (
      <Html lang="en">
        <Head>
          <link rel="icon" href="/api/favicon" />
          <link rel="shortcut icon" href="/api/favicon" />
          <link rel="apple-touch-icon" href={dashboard ? '/icons/apple-touch-icon.png' : '/api/favicon'} />
        </Head>
        <body>
          <Main />
          <NextScript />
        </body>
      </Html>
    );
  }
}
