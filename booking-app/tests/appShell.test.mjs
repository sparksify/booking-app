import assert from 'node:assert/strict';
import test from 'node:test';
import { getDataSource } from '../lib/data/index.mjs';
import { costPer, splitFromItems, teamHeadline, totalSpend, trendBetween } from '../lib/data/costMath.mjs';
import { ALL_PERMISSION_KEYS, MEMBER_DEFAULTS, resolvePermissions } from '../lib/permissions.js';
import { LEGACY_ROUTE_PERMS, NAV_ITEMS, permForPath, visibleNav } from '../lib/nav.js';

test('menu lists every section the phone redesign promises, in order', () => {
  const labels = visibleNav({}).map(item => item.label);
  assert.deepEqual(labels, ['Home', 'Dashboard', 'Leads', 'RADAR', 'Inbox', 'Meetings', 'Ad Stats', 'Costs', 'Deal Flow', 'Settings']);
});

test('no menu label still says Genesis, Scout or Radar in old casing', () => {
  for (const item of NAV_ITEMS) assert.doesNotMatch(item.label, /genesis|scout|^Radar$/);
});

test('every menu item has a group and an icon', () => {
  for (const item of NAV_ITEMS) {
    assert.ok(['main', 'business', 'account'].includes(item.group), item.href);
    assert.ok(item.icon, item.href);
  }
});

test('pages that left the menu keep their permission check', () => {
  for (const [path, perm] of Object.entries(LEGACY_ROUTE_PERMS)) assert.equal(permForPath(path), perm, path);
  assert.equal(permForPath('/dashboard/pipeline'), 'page_pipeline');
  assert.equal(permForPath('/dashboard/scout'), 'page_pipeline');
  assert.equal(permForPath('/dashboard/genesis-pipeline'), 'page_pipeline');
});

test('a member without a page permission does not see that section', () => {
  const labels = visibleNav({ page_leads: false, page_ad_stats: false }).map(item => item.label);
  assert.ok(!labels.includes('Leads'));
  assert.ok(!labels.includes('Ad Stats'));
  assert.ok(labels.includes('RADAR'));
});

test('a saved sidebar order from before the merge still renders every current item', () => {
  const stale = ['/dashboard/hub', '/dashboard/pipeline', '/dashboard/scout', '/dashboard/leads', '/dashboard/settings'];
  const labels = visibleNav({}, stale).map(item => item.label).sort();
  assert.deepEqual(labels, NAV_ITEMS.map(item => item.label).sort());
});

test('unknown data source names fail loudly', () => {
  assert.throws(() => getDataSource('supabase'), /Unknown KANSO_DATA_SOURCE/);
});

test('mock home has needs, a connected RADAR and businesses with no data yet', async () => {
  const home = await getDataSource('mock').getHome(new Date('2026-12-14T18:00:00Z'));
  assert.ok(home.needs.some(item => item.status === 'open'));
  assert.ok(home.needs.some(item => item.status === 'done'));
  const byKey = Object.fromEntries(home.businesses.map(item => [item.key, item]));
  assert.equal(byKey.radar.connected, true);
  for (const key of ['deal_flow']) {
    assert.equal(byKey[key].connected, false);
    assert.equal(byKey[key].reason, 'No data yet');
    assert.equal(byKey[key].metrics.length, 0);
  }
});

test('mock RADAR covers pipeline, outreach and replies with a funnel that only narrows', async () => {
  const radar = await getDataSource('mock').getRadar(new Date('2026-12-14T18:00:00Z'));
  assert.ok(radar.prospects.length > 0 && radar.campaigns.length > 0 && radar.replies.length > 0);
  for (let i = 1; i < radar.stages.length; i += 1) assert.ok(radar.stages[i].count <= radar.stages[i - 1].count, radar.stages[i].key);
  assert.ok(radar.sending.sentToday <= radar.sending.dailyCap);
  assert.ok(radar.sending.inboxesHealthy <= radar.sending.inboxesTotal);
});

test('mock data carries no email addresses, phone numbers or URLs', async () => {
  const source = getDataSource('mock');
  const blob = JSON.stringify([await source.getHome(), await source.getRadar()]);
  assert.doesNotMatch(blob, /@[a-z0-9-]+\.[a-z]{2,}/i);
  assert.doesNotMatch(blob, /\d{3}[-. )]\d{3}[-. ]\d{4}/);
  assert.doesNotMatch(blob, /https?:\/\//);
});

test('WENDBURY is gone from the app, the menu and the mock data', async () => {
  const source = getDataSource('mock');
  const blob = JSON.stringify([await source.getHome(), await source.getCosts(), NAV_ITEMS]);
  assert.doesNotMatch(blob, /wendbury|e-commerce/i);
  assert.equal(await source.getBusiness('wendbury'), null);
  assert.equal(await source.getCostTeam('wendbury'), null);
});

test('mock projects mirror the Project Board columns and statuses', async () => {
  const { projects } = await getDataSource('mock').getHome();
  const allowed = ['Not started', 'In progress', 'Blocked', 'In review', 'Done'];
  assert.deepEqual(projects.map(project => project.name), [
    'KANSO mobile redesign',
    'Digital Product Discovery Engine',
    'Revenue Lab FBA finder',
    'KANSO Gmail extraction engine',
    'Shadow RADAR department',
  ]);
  for (const project of projects) {
    for (const column of ['name', 'owner', 'status', 'eta', 'latestUpdate', 'blocker', 'link']) assert.ok(column in project, column);
    assert.ok(allowed.includes(project.status), project.status);
  }
});

test('cost math: splits, per-output cost and trend', () => {
  assert.deepEqual(splitFromItems([{ category: 'ai', week: 1.005, mtd: 2 }, { category: 'tools', week: 3, mtd: 4 }, { category: 'ai', week: 1, mtd: 1 }], 'week'), { ai: 2.01, tools: 3, data: 0 });
  assert.equal(totalSpend({ ai: 1, tools: 2, data: 3 }), 6);
  assert.equal(costPer(100, 4), 25);
  assert.equal(costPer(100, 0), null);
  assert.deepEqual(trendBetween(90, 100), { direction: 'down', pct: 10 });
  assert.deepEqual(trendBetween(120, 100), { direction: 'up', pct: 20 });
  assert.equal(trendBetween(101, 100).direction, 'flat');
  assert.equal(trendBetween(5, 0).direction, 'flat');
});

test('mock costs cover the six agreed teams with totals that add up to their line items', async () => {
  const { teams } = await getDataSource('mock').getCosts();
  assert.deepEqual(teams.map(team => team.key), ['radar', 'kanso', 'deal_flow', 'joe_team', 'personal_admin']);
  for (const team of teams) {
    const items = team.lineItems;
    const week = items.reduce((sum, item) => sum + item.week, 0);
    const mtd = items.reduce((sum, item) => sum + item.mtd, 0);
    assert.ok(Math.abs(totalSpend(team.weekSpend) - week) < 0.011, team.key);
    assert.ok(Math.abs(totalSpend(team.mtdSpend) - mtd) < 0.011, team.key);
    assert.ok(totalSpend(team.mtdSpend) >= totalSpend(team.weekSpend), team.key);
    for (const output of team.outputs) assert.ok(output.mtd >= output.week, `${team.key} ${output.key}`);
    if (team.primaryOutput) assert.ok(team.outputs.some(output => output.key === team.primaryOutput), team.key);
  }
});

test('team headline uses cost per output when there is one, spend when there is not', async () => {
  const byKey = Object.fromEntries((await getDataSource('mock').getCosts()).teams.map(team => [team.key, team]));
  const radar = teamHeadline(byKey.radar);
  assert.equal(radar.basis, 'cost_per_output');
  assert.equal(radar.trend.direction, 'down');
  assert.equal(teamHeadline(byKey.personal_admin).output, null);
  assert.equal(teamHeadline(byKey.personal_admin).basis, 'spend');
  assert.equal(teamHeadline(byKey.deal_flow).weekCost, null);
});

test('Costs is admin-only by default and hidden from members who lack it', () => {
  assert.ok(ALL_PERMISSION_KEYS.includes('page_costs'));
  assert.equal(MEMBER_DEFAULTS.page_costs, false);
  assert.equal(resolvePermissions('admin', null).page_costs, true);
  assert.equal(resolvePermissions('member', null).page_costs, false);
  assert.ok(!visibleNav(resolvePermissions('member', null)).some(item => item.label === 'Costs'));
  assert.ok(visibleNav(resolvePermissions('admin', null)).some(item => item.label === 'Costs'));
});
