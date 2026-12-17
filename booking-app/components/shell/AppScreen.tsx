import Head from 'next/head';
import Link from 'next/link';
import { useEffect, type ReactNode } from 'react';
import SidebarUser from '@/components/SidebarUser';
import { visibleNav } from '@/lib/nav';
import Icon from './icons';
import { Wordmark } from './MobileShell';

interface Props {
  title: string;
  subtitle?: string;
  /** Route that should show as selected in the desktop sidebar. */
  activeHref: string;
  perms?: Record<string, boolean> | null;
  navOrder?: string[] | null;
  platformLogo?: string | null;
  back?: { href: string; label: string };
  /** Command center: CRM rail and no oversized page title. Other screens stay as they are. */
  crm?: boolean;
  children: ReactNode;
}

/**
 * Layout for the redesigned screens. On phones the global MobileShell supplies
 * the top bar and menu, so this renders a large title and content. From tablet
 * width up it adds the same sidebar the older pages use.
 */
export default function AppScreen({ title, subtitle, activeHref, perms, navOrder, platformLogo, back, crm = false, children }: Props) {
  const items = visibleNav(perms || {}, navOrder);

  useEffect(() => {
    document.documentElement.classList.add('kx-screen');
    return () => document.documentElement.classList.remove('kx-screen');
  }, []);

  return (
    <>
      <Head>
        <title>{`${title} · KANSO`}</title>
      </Head>
      <div className={crm ? 'kx-app kx-crm' : 'kx-app'}>
        <aside className="kx-side" aria-label="Sections">
          <div className="kx-side-logo"><Wordmark logo={platformLogo || null} /></div>
          <nav>
            {items.map(item => (
              <Link key={item.href} href={item.href} className="kx-side-link" data-active={item.href === activeHref} aria-current={item.href === activeHref ? 'page' : undefined}>
                <Icon name={item.icon} size={18} />
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="kx-side-user"><SidebarUser /></div>
        </aside>
        <main className="kx-main">
          <div className="kx-page">
            {back ? (
              <Link href={back.href} className="kx-back"><Icon name="arrowLeft" size={18} />{back.label}</Link>
            ) : null}
            {crm ? null : (
              <header className="kx-title">
                <h1>{title}</h1>
                {subtitle ? <p>{subtitle}</p> : null}
              </header>
            )}
            {children}
          </div>
        </main>
      </div>
    </>
  );
}
