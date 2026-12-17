import Head from 'next/head';
import Link from 'next/link';
import type { ReactNode } from 'react';
import AppScreen from '@/components/shell/AppScreen';
import type { ShellProps } from '@/components/app/ui';

interface Props extends ShellProps {
  title: string;
  activeHref: string;
  kicker?: string;
  summary?: string;
  query: string;
  onQuery: (value: string) => void;
  placeholder?: string;
  back?: { href: string; label: string };
  /** Record pages draw their own title, so the frame skips a second heading. */
  record?: boolean;
  children: ReactNode;
}

export default function CommandFrame({
  title,
  activeHref,
  kicker,
  summary,
  query,
  onQuery,
  placeholder = 'Search',
  back,
  record = false,
  children,
  perms,
  navOrder,
  platformLogo,
}: Props) {
  return (
    <AppScreen
      crm
      title={title}
      activeHref={activeHref}
      perms={perms}
      navOrder={navOrder}
      platformLogo={platformLogo}
    >
      <Head>
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" />
      </Head>
      <div className="cc">
        <div className="cc-top">
          <label className="cc-search">
            <span className="cc-sr">Search</span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="search"
              value={query}
              placeholder={placeholder}
              onChange={event => onQuery(event.target.value)}
            />
          </label>
        </div>
        <div className="cc-body">
          {back ? <Link href={back.href} className="cc-back">← {back.label}</Link> : null}
          {!record && (kicker || summary) ? (
            <header className="cc-head">
              {kicker ? <p className="cc-kicker">{kicker}</p> : null}
              <h1>{title}</h1>
              {summary ? <p>{summary}</p> : null}
            </header>
          ) : null}
          {children}
        </div>
      </div>
    </AppScreen>
  );
}
