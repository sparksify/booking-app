import Link from 'next/link';
import { useRouter } from 'next/router';
import { useSession, signOut } from 'next-auth/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { visibleNav } from '@/lib/nav';
import Icon from './icons';
import QuickCapture from './QuickCapture';

type NavItem = ReturnType<typeof visibleNav>[number];

interface Props {
  perms?: Record<string, boolean> | null;
  navOrder?: string[] | null;
  platformLogo?: string | null;
  largeTitle?: boolean;
}

const GROUPS: Array<{ key: string; label: string }> = [
  { key: 'command', label: '' },
  { key: 'money', label: 'Money' },
  { key: 'businesses', label: 'Businesses' },
  { key: 'comms', label: 'Communication & Marketing' },
  { key: 'team', label: 'Run the team' },
  { key: 'account', label: '' },
];

function pathOnly(url: string) {
  return url.split(/[?#]/)[0];
}

export function Wordmark({ logo }: { logo: string | null }) {
  if (logo) {
    return (
      <div className="kx-wordmark kx-wordmark-img">
        <img src={logo} alt="Logo" />
      </div>
    );
  }
  return (
    <div className="kx-wordmark">
      <span className="kx-wordmark-k">K</span>
      <span className="kx-wordmark-name">KANSO</span>
    </div>
  );
}

export function sectionFor(pathname: string, items: NavItem[]): NavItem | undefined {
  return items
    .filter(item => pathname === item.href || pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0];
}

/**
 * Phone chrome for every /dashboard page: a slim top bar with a hamburger and a
 * full-screen menu. It renders nothing visible on tablets and desktops, where
 * each page keeps its own sidebar.
 */
export default function MobileShell({ perms, navOrder, platformLogo, largeTitle = false }: Props) {
  const router = useRouter();
  const { data: session } = useSession();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const items = visibleNav(perms || {}, navOrder);
  const current = sectionFor(pathOnly(router.asPath), items);

  const close = useCallback(() => {
    setOpen(false);
    setPending(null);
  }, []);

  useEffect(() => {
    document.documentElement.classList.add('kx-has-shell');
    return () => document.documentElement.classList.remove('kx-has-shell');
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('kx-lock', open);
    if (open) {
      const timer = window.setTimeout(() => closeRef.current?.focus(), 60);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [open]);

  useEffect(() => {
    const done = () => close();
    const failed = () => setPending(null);
    router.events.on('routeChangeComplete', done);
    router.events.on('routeChangeError', failed);
    return () => {
      router.events.off('routeChangeComplete', done);
      router.events.off('routeChangeError', failed);
    };
  }, [router.events, close]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        close();
        openerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);

  useEffect(() => {
    if (!largeTitle) {
      setScrolled(true);
      return undefined;
    }
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [largeTitle, router.asPath]);

  function choose(href: string) {
    if (pathOnly(router.asPath) === href) {
      close();
      return;
    }
    setPending(href);
  }

  const email = session?.user?.email || '';
  const name = session?.user?.name || email.split('@')[0] || '';
  const title = current?.label || 'KANSO';

  return (
    <>
      <header className="kx-bar">
        <button
          ref={openerRef}
          type="button"
          className="kx-icon-btn"
          aria-label="Open menu"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls="kx-menu"
          onClick={() => setOpen(true)}
        >
          <Icon name="menu" size={26} />
        </button>
        <div className="kx-bar-title" data-visible={scrolled}>{title}</div>
        <div className="kx-bar-end" />
      </header>

      <div
        id="kx-menu"
        ref={menuRef}
        className="kx-menu"
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        aria-hidden={!open}
        data-open={open}
      >
        <div className="kx-menu-top">
          <Wordmark logo={platformLogo || null} />
          <button ref={closeRef} type="button" className="kx-close-btn" aria-label="Close menu" onClick={() => { close(); openerRef.current?.focus(); }}>
            <Icon name="close" size={24} />
          </button>
        </div>

        <nav className="kx-menu-scroll" aria-label="Sections">
          {GROUPS.map(group => {
            const rows = items.filter(item => item.group === group.key);
            if (rows.length === 0) return null;
            return (
              <section key={group.key} className="kx-menu-group">
                {group.label ? <h2 className="kx-menu-label">{group.label}</h2> : null}
                <ul>
                  {rows.map((item, index) => {
                    const active = current?.href === item.href;
                    return (
                      <li key={item.href} style={{ ['--kx-i' as string]: index }}>
                        <Link
                          href={item.href}
                          className="kx-row"
                          data-active={active}
                          data-pending={pending === item.href}
                          aria-current={active ? 'page' : undefined}
                          tabIndex={open ? 0 : -1}
                          onClick={() => choose(item.href)}
                        >
                          <span className="kx-row-icon"><Icon name={item.icon} size={22} /></span>
                          <span className="kx-row-text">
                            <span className="kx-row-label">{item.label}</span>
                            {item.hint ? <span className="kx-row-hint">{item.hint}</span> : null}
                          </span>
                          {pending === item.href ? <span className="kx-spinner" aria-label="Opening" /> : <Icon name="chevron" size={18} className="kx-row-chevron" />}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </nav>

        <div className="kx-menu-foot">
          <div className="kx-user">
            <span className="kx-avatar">{(email[0] || 'K').toUpperCase()}</span>
            <span className="kx-user-text">
              <strong>{name || 'Signed in'}</strong>
              <small>{email}</small>
            </span>
          </div>
          <button type="button" className="kx-signout" tabIndex={open ? 0 : -1} onClick={() => signOut({ callbackUrl: '/dashboard/login' })}>
            <Icon name="signout" size={18} />
            Log out
          </button>
        </div>
      </div>
      <QuickCapture vaultEnabled={perms?.page_executive === true} />
    </>
  );
}
