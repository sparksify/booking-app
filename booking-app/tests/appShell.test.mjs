import assert from 'node:assert/strict';
import test from 'node:test';
import { getDataSource } from '../lib/data/index.mjs';
import { LEGACY_ROUTE_PERMS, NAV_ITEMS, permForPath, visibleNav } from '../lib/nav.js';

test('menu lists every section the phone redesign promises, in order', () => {
  const labels = visibleNav({}).map(item => item.label);
  assert.deepEqual(labels, ['Home', 'Dashboard', 'Leads', 'RADAR', 'Inbox', 'Meetings', 'Ad Stats', 'Deal Flow', 'WENDBURY', 'Settings']);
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
  for (const key of ['deal_flow', 'wendbury']) {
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
