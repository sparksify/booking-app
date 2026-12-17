import { firstAllowedPath } from '../nav.js';
import { guardDashboardPage } from '../pageAccess.js';
import { getRole } from '../role.js';
import { commandAccess } from './auth.mjs';
import { loadCommandCenter } from './load.mjs';

/**
 * Admin gate for the command center pages.
 * `pathname` is the menu route (page_executive), including on a project or agent detail page.
 */
export async function commandPageProps(context, pathname) {
  const gate = await guardDashboardPage(context, pathname);
  if (gate.redirect) return gate;
  const role = await getRole(gate.session?.user?.email);
  if (!commandAccess(role)) {
    return { redirect: { destination: firstAllowedPath(gate.perms), permanent: false } };
  }
  context.res.setHeader('Cache-Control', 'private, no-store');
  return {
    props: {
      snapshot: await loadCommandCenter(),
      perms: gate.perms,
      navOrder: gate.navOrder ?? null,
      platformLogo: gate.logo ?? null,
    },
  };
}
