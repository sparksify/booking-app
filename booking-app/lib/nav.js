/**
 * Shared dashboard navigation definition + permission-aware filtering.
 * Each page renders its sidebar from visibleNav(perms) so nav items can be
 * hidden per-member, and pageAccess guards block direct URL access.
 */
export const NAV_ITEMS = [
  { href: '/dashboard/hub',           label: 'Command Center', icon: 'home',      perm: 'page_dashboard', group: 'command',    hint: 'What needs you, projects, and the team' },
  { href: '/dashboard/hub/projects',  label: 'Projects',       icon: 'projects',  perm: 'page_executive', group: 'command',    hint: 'Status, agents, and documents' },
  { href: '/dashboard/hub/team',      label: 'Team',           icon: 'workforce', perm: 'page_executive', group: 'command',    hint: 'What every agent is doing' },
  { href: '/dashboard/hub/documents', label: 'Documents',      icon: 'docs',      perm: 'page_executive', group: 'command',    hint: 'Files across every project' },
  { href: '/dashboard/revenue',     label: 'Revenue',        icon: 'revenue',     perm: 'page_executive', group: 'money',      hint: 'Commissions, wires, 30/60/90 days' },
  { href: '/dashboard/analytics',   label: 'Dashboard',      icon: 'dashboard',   perm: 'page_dashboard', group: 'businesses', hint: 'KANSO analytics' },
  { href: '/dashboard/leads',       label: 'KANSO Leads',    icon: 'leads',       perm: 'page_leads',     group: 'businesses', hint: 'Every lead and its stage' },
  { href: '/dashboard/recovery',    label: 'KANSO Revenue Recovery', icon: 'recovery', perm: 'page_dashboard', group: 'businesses', hint: 'No-shows, quiet candidates, CQ' },
  { href: '/dashboard/radar',       label: 'RADAR',          icon: 'radar',       perm: 'page_pipeline',  group: 'businesses', hint: 'Pipeline, outreach, replies' },
  { href: '/dashboard/experiments', label: 'Business Experiments', icon: 'experiments', perm: 'page_executive', group: 'businesses', hint: 'Budget, criteria, scale or kill' },
  { href: '/dashboard/inbox',       label: 'Inbox',          icon: 'inbox',       perm: 'page_inbox',     group: 'comms',      hint: 'Messages waiting on you' },
  { href: '/dashboard/bookings',    label: 'Meetings',       icon: 'meetings',    perm: 'page_meetings',  group: 'comms',      hint: 'Calendar: upcoming and past calls' },
  { href: '/dashboard/ad-stats',    label: 'Marketing & Ad Stats', icon: 'ads',   perm: 'page_ad_stats',  group: 'comms',      hint: 'Facebook ads performance' },
  { href: '/dashboard/workforce',   label: 'AI Workforce',   icon: 'workforce',   perm: 'page_executive', group: 'team',       hint: 'Scorecard for every AI employee' },
  { href: '/dashboard/watchdog',    label: 'Opportunity Watchdog', icon: 'watchdog', perm: 'page_executive', group: 'team',      hint: 'What is slipping' },
  { href: '/dashboard/ideas',       label: 'Idea Vault',     icon: 'ideas',       perm: 'page_executive', group: 'team',       hint: 'Parked ideas and videos' },
  { href: '/dashboard/costs',       label: 'Operating Costs', icon: 'costs',      perm: 'page_costs',     group: 'team',       hint: 'Spend and cost per output' },
  // Hidden from the sidebar for now (pages remain reachable by direct URL):
  // { href: '/dashboard/prospects',   label: 'Prospecting', icon: 'clients', perm: 'page_prospecting' },
  // { href: '/dashboard/cq-recovery', label: 'CQ Recovery', icon: 'cq',      perm: 'page_cq' },
  // { href: '/dashboard/nurture',     label: 'Nurture',     icon: 'nurture', perm: 'page_nurture' },
  { href: '/dashboard/settings',    label: 'Settings',       icon: 'settings',    perm: 'page_settings',  group: 'account',    hint: 'Team, calendars, access' },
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
  '/dashboard/projects': 'page_executive',
};

/** Saved sidebar orders that still name the Data Room by its previous route. */
const NAV_HREF_ALIASES = {
  '/dashboard/radar': ['/dashboard/genesis'],
  '/dashboard/hub/projects': ['/dashboard/projects'],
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
