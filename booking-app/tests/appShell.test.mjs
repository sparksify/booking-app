import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { getDataSource } from '../lib/data/index.mjs';
import { costPer, splitFromItems, teamHeadline, totalSpend, trendBetween } from '../lib/data/costMath.mjs';
import { ALL_PERMISSION_KEYS, MEMBER_DEFAULTS, resolvePermissions } from '../lib/permissions.js';
import { LEGACY_ROUTE_PERMS, NAV_ITEMS, permForPath, visibleNav } from '../lib/nav.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('menu lists every section the phone redesign promises, in order', () => {
  const labels = visibleNav({}).map(item => item.label);
  assert.deepEqual(labels, [
    'Command Center',
    'Projects',
    'Team',
    'Documents',
    'Revenue',
    'Dashboard',
    'KANSO Leads',
    'KANSO Revenue Recovery',
    'RADAR',
    'Business Experiments',
    'Inbox',
    'Meetings',
    'Marketing & Ad Stats',
    'AI Workforce',
    'Opportunity Watchdog',
    'Idea Vault',
    'Operating Costs',
    'Settings',
  ]);
});

test('no menu label still says Genesis, Scout or Radar in old casing', () => {
  for (const item of NAV_ITEMS) assert.doesNotMatch(item.label, /genesis|scout|^Radar$/);
});

test('every menu item has a group and an icon', () => {
  for (const item of NAV_ITEMS) {
    assert.ok(['command', 'money', 'businesses', 'comms', 'team', 'account'].includes(item.group), item.href);
    assert.ok(item.icon, item.href);
  }
});

test('every menu item opens a real page', () => {
  for (const item of NAV_ITEMS) {
    const rel = item.href.replace(/^\//, '');
    const found = ['.js', '.jsx', '.tsx', '/index.js', '/index.jsx', '/index.tsx'].some(ext => existsSync(path.join(root, 'pages', `${rel.replace(/^dashboard\//, 'dashboard/')}${ext}`)));
    assert.ok(found, item.href);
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
  assert.ok(!labels.includes('KANSO Leads'));
  assert.ok(!labels.includes('Marketing & Ad Stats'));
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

test('mock home has decision cards that can be resolved in place', async () => {
  const home = await getDataSource('mock').getHome(new Date('2026-12-14T18:00:00Z'));
  assert.ok(home.needs.some(item => item.status === 'open'));
  assert.ok(home.needs.some(item => item.status === 'done' && item.outcome));
  for (const item of home.needs) {
    assert.ok(item.title && item.detail && item.actions.length > 0, item.id);
    for (const action of item.actions) assert.ok(['approve', 'decline', 'reply', 'redirect'].includes(action.key), action.key);
  }
  assert.ok(home.needs.some(item => item.valueUsd === 50000));
});

test('Command Center has the four KPI tiles, a Big Three, three health rows, a briefing and the income tracker', async () => {
  const { executive } = await getDataSource('mock').getHome(new Date('2026-12-14T18:00:00Z'));
  assert.ok(executive);
  assert.deepEqual(executive.kpis.map(tile => tile.key), ['revenue', 'potential', 'appointments', 'ai_cost']);
  const aiCost = executive.kpis.find(tile => tile.key === 'ai_cost');
  assert.ok(aiCost && aiCost.progress !== null && aiCost.progress > 0 && aiCost.progress < 1);
  assert.equal(executive.bigThree.length, 3);
  assert.deepEqual(executive.health.map(row => row.name), ['KANSO Leads', 'KANSO Revenue Recovery', 'RADAR']);
  assert.ok(executive.briefing.text.length > 40);
  assert.equal(executive.income.goalMonthly, 20000);
  assert.deepEqual(executive.income.phases.map(phase => phase.monthlyTarget), [3000, 5000, 10000, 20000]);
  const stages = Object.fromEntries(executive.income.engines.map(engine => [engine.name, engine.stage]));
  assert.deepEqual(stages, { 'Passport organizer': 'Development', 'AI SaaS': 'Experiment', 'Franchise newsletter': 'Planning', 'Digital e-commerce': 'Experiment' });
});

test('every section screen has realistic mock content', async () => {
  const source = getDataSource('mock');
  const now = new Date('2026-12-14T18:00:00Z');
  const revenue = await source.getRevenue(now);
  assert.ok(revenue.commissions.some(item => item.status === 'received') && revenue.commissions.some(item => item.status === 'outstanding'));
  assert.ok(revenue.deals.length > 0);
  assert.deepEqual(revenue.projections.map(item => item.days), [30, 60, 90]);
  assert.ok(revenue.projections[0].amount < revenue.projections[1].amount && revenue.projections[1].amount < revenue.projections[2].amount);

  const { experiments } = await source.getExperiments(now);
  assert.ok(experiments.length >= 4);
  for (const item of experiments) {
    for (const field of ['hypothesis', 'successCriteria', 'deadline']) assert.ok(item[field], `${item.id} ${field}`);
    assert.ok(item.budget > 0 && item.spent <= item.budget, item.id);
  }

  const { employees } = await source.getWorkforce(now);
  assert.ok(employees.some(item => item.blocked && item.blockedReason));
  for (const item of employees) assert.ok(item.output.label && item.assignment && item.lastMeaningfulActivityAt, item.id);

  const { items } = await source.getWatchdog(now);
  assert.deepEqual([...new Set(items.map(item => item.kind))].sort(), ['missed_followup', 'overdue_payment', 'quiet_candidate', 'stalled_project', 'unanswered_email', 'waiting_on_steve']);

  const { ideas } = await source.getIdeas(now);
  assert.ok(ideas.some(item => item.status === 'Parked') && ideas.some(item => item.status === 'Promoted'));

  const recovery = await source.getRecovery(now);
  assert.ok(recovery.cases.length > 0 && recovery.recoveredMtd > 0);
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
  const blob = JSON.stringify(await Promise.all([source.getHome(), source.getRadar(), source.getRevenue(), source.getExperiments(), source.getWorkforce(), source.getWatchdog(), source.getIdeas(), source.getRecovery(), source.getProjects(), source.getCosts()]));
  assert.doesNotMatch(blob, /@[a-z0-9-]+\.[a-z]{2,}/i);
  assert.doesNotMatch(blob, /\d{3}[-. )]\d{3}[-. ]\d{4}/);
  assert.doesNotMatch(blob, /https?:\/\//);
});

test('WENDBURY and Franchise Deal Flow are gone from the menu and the mock data (e-commerce only as an experiment and an income engine)', async () => {
  const source = getDataSource('mock');
  const blob = JSON.stringify([await source.getHome(), await source.getCosts(), await source.getExperiments(), await source.getWatchdog(), await source.getIdeas(), await source.getProjects(), NAV_ITEMS]);
  assert.doesNotMatch(blob, /wendbury|franchise deal flow|deal.?flow|\bfdf\b/i);
  assert.equal(await source.getCostTeam('wendbury'), null);
  assert.equal(await source.getCostTeam('deal_flow'), null);
});

test('mock projects mirror the Project Board columns and statuses', async () => {
  const { projects } = await getDataSource('mock').getProjects();
  const allowed = ['Not started', 'In progress', 'Blocked', 'In review', 'Done'];
  assert.deepEqual(projects.map(project => project.name), [
    'KANSO CEO Operating System, Phase 1',
    'Digital Product Discovery Engine',
    'Revenue Lab: FBA reimbursement gap finder',
    'KANSO Gmail extraction engine',
    'Shadow RADAR department',
  ]);
  for (const project of projects) {
    for (const column of ['name', 'owner', 'status', 'eta', 'latestUpdate', 'blocker', 'costToDate', 'link']) assert.ok(column in project, column);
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

test('mock costs cover the four agreed teams with totals that add up to their line items', async () => {
  const { teams } = await getDataSource('mock').getCosts();
  assert.deepEqual(teams.map(team => team.key), ['radar', 'kanso', 'joe_team', 'personal_admin']);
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
});

test('Costs is admin-only by default and hidden from members who lack it', () => {
  assert.ok(ALL_PERMISSION_KEYS.includes('page_costs'));
  assert.equal(MEMBER_DEFAULTS.page_costs, false);
  assert.equal(resolvePermissions('admin', null).page_costs, true);
  assert.equal(resolvePermissions('member', null).page_costs, false);
  assert.ok(!visibleNav(resolvePermissions('member', null)).some(item => item.label === 'Operating Costs'));
  assert.ok(visibleNav(resolvePermissions('admin', null)).some(item => item.label === 'Operating Costs'));
});

test('the Command Center sections are admin-only by default', () => {
  assert.ok(ALL_PERMISSION_KEYS.includes('page_executive'));
  assert.equal(MEMBER_DEFAULTS.page_executive, false);
  assert.equal(resolvePermissions('admin', null).page_executive, true);
  const memberLabels = visibleNav(resolvePermissions('member', null)).map(item => item.label);
  for (const label of ['Revenue', 'Business Experiments', 'AI Workforce', 'Projects', 'Team', 'Documents', 'Opportunity Watchdog', 'Idea Vault']) assert.ok(!memberLabels.includes(label), label);
  assert.ok(memberLabels.includes('RADAR'));
  const adminLabels = visibleNav(resolvePermissions('admin', null)).map(item => item.label);
  assert.ok(adminLabels.includes('Revenue') && adminLabels.includes('Idea Vault') && adminLabels.includes('Team') && adminLabels.includes('Documents'));
});
