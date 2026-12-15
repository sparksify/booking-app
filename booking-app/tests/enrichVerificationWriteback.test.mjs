import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  mapVerificationStatus,
  normalizeEmail,
  pickVerifier,
  writebackRows,
  writeVerificationResults,
} from '../lib/pipeline/emailVerificationWriteback.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = file => readFileSync(path.join(root, file), 'utf8');

function mockDb({ failFor = [], throwFor = [] } = {}) {
  const calls = [];
  return {
    calls,
    from(table) {
      const state = { table, update: null, filters: [] };
      const api = {
        update(values) { state.update = values; return api; },
        eq(column, value) {
          state.filters.push([column, value]);
          calls.push(state);
          if (throwFor.includes(value)) return Promise.reject(new Error('network down'));
          if (failFor.includes(value)) return Promise.resolve({ error: { message: 'database unavailable' } });
          return Promise.resolve({ error: null });
        },
      };
      return api;
    },
  };
}

const NOW = () => new Date('2026-01-02T03:04:05.000Z');
const row = (email, verification, detail = { primary: verification, backup: null, backup_source: null }, extra = {}) => ({
  email, verification, verification_detail: detail, ...extra,
});

test('API results map to the registry values', () => {
  assert.equal(mapVerificationStatus('ok'), 'ok');
  assert.equal(mapVerificationStatus('catch_all'), 'catch_all');
  assert.equal(mapVerificationStatus('reject'), 'invalid');
  assert.equal(mapVerificationStatus('unchecked'), 'unknown');
  assert.equal(mapVerificationStatus('risky'), 'risky');
  assert.equal(mapVerificationStatus('RISKY '), 'risky');
  assert.equal(mapVerificationStatus('something_new'), 'unknown');
  assert.equal(mapVerificationStatus(null), 'unknown');
});

test('emails are normalized by lowercasing and trimming', () => {
  assert.equal(normalizeEmail('  Owner@Example.COM '), 'owner@example.com');
  assert.equal(normalizeEmail(null), '');
});

test('the verifier that produced the final result is recorded', () => {
  assert.equal(pickVerifier(row('a@example.com', 'ok')), 'millionverifier');
  const backupWins = row('a@example.com', 'reject', { primary: 'ok', backup: 'reject', backup_source: 'reoon' });
  assert.equal(pickVerifier(backupWins), 'reoon');
  const backupOnly = row('a@example.com', 'ok', { primary: 'unchecked', backup: 'ok', backup_source: 'zerobounce' });
  assert.equal(pickVerifier(backupOnly), 'zerobounce');
  assert.equal(pickVerifier(backupOnly, { primaryConfigured: false }), 'zerobounce');
  assert.equal(pickVerifier(row('a@example.com', 'unchecked'), { primaryConfigured: false }), null);
  assert.equal(pickVerifier(row('a@example.com', 'ok', {})), null);
  const unknownSource = row('a@example.com', 'ok', { primary: 'ok', backup: 'ok', backup_source: 'other' });
  assert.equal(pickVerifier(unknownSource), 'millionverifier');
});

test('write-back rows skip empty, duplicate, cross-domain and unverified entries', () => {
  const rows = writebackRows([
    row('Owner@Example.com', 'ok'),
    row('owner@example.com ', 'ok'),
    row('copy@example.com', 'ok', undefined, { email_source: 'cross_domain_owner' }),
    row('', 'ok'),
    row(null, 'ok'),
    row('nover@example.com', null),
    row('bad@example.com', 'reject'),
    null,
  ]);
  assert.deepEqual(rows, [
    { email: 'owner@example.com', status: 'ok', verifier: 'millionverifier' },
    { email: 'bad@example.com', status: 'invalid', verifier: 'millionverifier' },
  ]);
});

test('write-back updates only the three verification columns, matched on normalized_email', async () => {
  const db = mockDb();
  const outcome = await writeVerificationResults(db, [
    row('Owner@Example.com', 'catch_all', { primary: 'catch_all', backup: null, backup_source: null }),
    row('b@example.com', 'ok', { primary: 'unchecked', backup: 'ok', backup_source: 'reoon' }),
  ], { now: NOW });
  assert.deepEqual(outcome, { attempted: 2, failed: 0 });
  assert.equal(db.calls.length, 2);
  assert.ok(db.calls.every(call => call.table === 'radar_registry'));
  assert.deepEqual(db.calls[0].update, {
    email_verification: 'catch_all',
    email_verified_at: '2026-01-02T03:04:05.000Z',
    email_verifier: 'millionverifier',
  });
  assert.deepEqual(db.calls[0].filters, [['normalized_email', 'owner@example.com']]);
  assert.equal(db.calls[1].update.email_verifier, 'reoon');
  for (const call of db.calls) {
    assert.deepEqual(Object.keys(call.update).sort(), ['email_verification', 'email_verified_at', 'email_verifier']);
  }
});

test('a failed write-back is logged, never thrown, and does not stop other writes', async () => {
  const db = mockDb({ failFor: ['a@example.com'], throwFor: ['b@example.com'] });
  const logged = [];
  const outcome = await writeVerificationResults(db, [
    row('a@example.com', 'ok'), row('b@example.com', 'ok'), row('c@example.com', 'ok'),
  ], { now: NOW, log: (...args) => logged.push(args.join(' ')) });
  assert.deepEqual(outcome, { attempted: 3, failed: 2 });
  assert.equal(db.calls.length, 3);
  assert.equal(logged.length, 2);
  assert.ok(logged.every(line => !line.includes('@')));
});

test('nothing to verify means no database call', async () => {
  const db = mockDb();
  assert.deepEqual(await writeVerificationResults(db, [], { now: NOW }), { attempted: 0, failed: 0 });
  assert.deepEqual(await writeVerificationResults(db, [row('a@example.com', 'unchecked')], { primaryConfigured: false, now: NOW }), { attempted: 0, failed: 0 });
  assert.equal(db.calls.length, 0);
});

test('enrich handler writes back after grouping and guards the call', () => {
  const src = source('pages/api/pipeline/enrich.js');
  assert.match(src, /import \{ getSupabaseAdmin \} from '@\/lib\/supabase';/);
  const grouping = src.indexOf('results = applyOwnerGrouping(results);');
  const write = src.indexOf('writeVerificationResults(getSupabaseAdmin()');
  const respond = src.indexOf('return res.status(200)');
  assert.ok(grouping > -1 && write > grouping && respond > write);
  assert.match(src.slice(grouping, respond), /try \{[\s\S]*writeVerificationResults[\s\S]*\} catch/);
});
