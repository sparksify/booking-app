/**
 * Shared dashboard navigation definition + permission-aware filtering.
 * Each page renders its sidebar from visibleNav(perms) so nav items can be
 * hidden per-member, and pageAccess guards block direct URL access.
 */
export const NAV_ITEMS = [
  { href: '/dashboard/hub',         label: 'Home',          icon: 'home',      perm: 'page_dashboard', group: 'main',     hint: 'Pulse and Needs Steve' },
  { href: '/dashboard/analytics',   label: 'Dashboard',     icon: 'dashboard', perm: 'page_dashboard', group: 'main',     hint: 'KANSO analytics' },
  { href: '/dashboard/leads',       label: 'Leads',         icon: 'leads',     perm: 'page_leads',     group: 'main',     hint: 'Every lead and its stage' },
  { href: '/dashboard/radar',       label: 'RADAR',         icon: 'radar',     perm: 'page_pipeline',  group: 'main',     hint: 'Pipeline, outreach, replies' },
  { href: '/dashboard/inbox',       label: 'Inbox',         icon: 'inbox',     perm: 'page_inbox',     group: 'main',     hint: 'Messages waiting on you' },
  { href: '/dashboard/bookings',    label: 'Meetings',      icon: 'meetings',  perm: 'page_meetings',  group: 'main',     hint: 'Upcoming and past calls' },
  { href: '/dashboard/ad-stats',    label: 'Ad Stats',      icon: 'ads',       perm: 'page_ad_stats',  group: 'main',     hint: 'Facebook ads performance' },
  { href: '/dashboard/costs',     label: 'Costs',         icon: 'costs',     perm: 'page_costs',     group: 'main',     hint: 'Spend and cost per output' },
  { href: '/dashboard/business/deal-flow', label: 'Deal Flow', icon: 'business', perm: 'page_dashboard', group: 'business', hint: 'No data yet' },
  // Hidden from the sidebar for now (pages remain reachable by direct URL):
  // { href: '/dashboard/prospects',   label: 'Prospecting', icon: 'clients', perm: 'page_prospecting' },
  // { href: '/dashboard/cq-recovery', label: 'CQ Recovery', icon: 'cq',      perm: 'page_cq' },
  // { href: '/dashboard/nurture',     label: 'Nurture',     icon: 'nurture', perm: 'page_nurture' },
  { href: '/dashboard/settings',    label: 'Settings',      icon: 'settings',  perm: 'page_settings',  group: 'account',  hint: 'Team, calendars, access' },
];

/**
 * Pages that left the menu when Genesis Agent, Scout and Genesis Pipeline merged
 * into RADAR. They stay reachable by direct URL, so they keep their permission.
 */
export const LEGACY_ROUTE_PERMS = {
  '/dashboard/pipeline': 'page_pipeline',
  '/dashboard/scout': 'page_pipeline',
  '/dashboard/genesis-pipeline': 'page_pipeline',
  '/dashboard/radar/registry': 'page_pipeline',
  '/dashboard/hub/classic': 'page_dashboard',
};

/** Saved sidebar orders that still name the Data Room by its previous route. */
const NAV_HREF_ALIASES = {
  '/dashboard/radar': ['/dashboard/genesis'],
};

/** NAV_ITEMS sorted by a stored order of hrefs. Hub stays pinned first. Unknown items keep default order at the end. */
export function orderedNavItems(order) {
  if (!Array.isArray(order) || order.length === 0) return NAV_ITEMS;
  const rank = href => {
    if (href === '/dashboard/hub') return -1;
    const candidates = [href, ...(NAV_HREF_ALIASES[href] || [])];
    const i = candidates.map(candidate => order.indexOf(candidate)).find(index => index !== -1);
    return i === undefined ? NAV_ITEMS.length + NAV_ITEMS.findIndex(n => n.href === href) : i;
  };
  return [...NAV_ITEMS].sort((a, b) => rank(a.href) - rank(b.href));
}

/** Nav items the user is allowed to see (perm !== false), in the configured order. */
export function visibleNav(perms, order) {
  return orderedNavItems(order).filter(i => !perms || perms[i.perm] !== false);
}

/** First page the user is allowed to open (fallback target for redirects). */
export function firstAllowedPath(perms) {
  const v = visibleNav(perms);
  return v[0]?.href || '/dashboard/login';
}

/** The page_* permission key for a given route path. */
export function permForPath(pathname) {
  return NAV_ITEMS.find(i => i.href === pathname)?.perm || LEGACY_ROUTE_PERMS[pathname] || null;
}
