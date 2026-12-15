import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  acceptExtractedOpener,
  openerLine,
  quoteAppearsVerbatim,
  resolveOpener,
} from '../lib/pipeline/opener.mjs';
import { readRegistryOpenerByDomain } from '../lib/pipeline/radarRegistry.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = file => readFileSync(path.join(root, file), 'utf8');

const quote = 'You should open one of these in Dallas. Best breakfast I have had all year.';
const biz = {
  business_name: 'Mercado',
  city: 'Austin',
  website: 'https://mercado.example',
  review_text: quote,
  review_platform: 'Google',
  review_url: 'https://maps.google.com/?cid=99',
  website_excerpt: 'Mercado opened a second kitchen on South Congress in 2024.',
};

function modelReply(parsed, onRequest) {
  return async (url, init) => {
    onRequest?.({ url, body: JSON.parse(init.body) });
    return {
      ok: true,
      json: async () => ({ content: [{ text: JSON.stringify(parsed) }] }),
    };
  };
}

test('an opener already on the lead skips the model', async () => {
  let called = 0;
  const result = await resolveOpener({
    ...biz,
    opener_type: 'b',
    opener_quote: 'Best breakfast I have had all year.',
    opener_url: 'https://maps.google.com/?cid=99',
    opener_platform: 'Yelp',
    opener_verified: true,
    opener_captured_by: 'donna',
    opener_date: '2026-03-01',
  }, {
    apiKey: 'test-key',
    fetchImpl: async () => { called += 1; throw new Error('model must not be called'); },
  });
  assert.equal(called, 0);
  assert.equal(result.skipped_model, true);
  assert.equal(result.used_model, false);
  assert.equal(result.opener_type, 'b');
  assert.equal(result.opener_quote, 'Best breakfast I have had all year.');
  assert.equal(result.opener_platform, 'Yelp');
  assert.equal(result.opener_verified, true);
  assert.equal(result.opener_captured_by, 'donna');
  assert.equal(result.opener_date, '2026-03-01');
});

test('the fallback returns null when nothing real is found', async () => {
  const invented = await resolveOpener(biz, {
    apiKey: 'test-key',
    fetchImpl: modelReply({
      opener_type: 'b',
      opener_quote: 'Everyone in Houston is begging them to franchise tomorrow.',
      opener_url: 'https://invented.example/quote',
      opener_platform: 'Yelp',
    }),
  });
  assert.equal(invented.opener_quote, null);
  assert.equal(invented.used_model, true);
  assert.equal(invented.skipped_model, false);

  const empty = await resolveOpener(biz, {
    apiKey: 'test-key',
    fetchImpl: modelReply({ opener_type: null, opener_quote: null, opener_url: null, opener_platform: null }),
  });
  assert.equal(empty.opener_quote, null);

  let called = 0;
  const noSource = await resolveOpener({ business_name: 'Cafe', city: 'Austin' }, {
    apiKey: 'test-key',
    fetchImpl: async () => { called += 1; throw new Error('model must not be called'); },
  });
  assert.equal(called, 0);
  assert.equal(noSource.opener_quote, null);
  assert.equal(noSource.used_model, false);
});

test('a verbatim review is kept, verified, and turned into the Smartlead first line', async () => {
  let requested = null;
  const result = await resolveOpener(biz, {
    apiKey: 'test-key',
    fetchImpl: modelReply({
      opener_type: 'a',
      opener_quote: `"${quote}"`,
      opener_url: 'https://invented.example/not-in-source',
      opener_platform: 'Google',
    }, capture => { requested = capture; }),
  });
  assert.equal(requested.body.model, 'claude-haiku-4-5-20251001');
  assert.match(requested.body.messages[0].content, /Never invent a quote/);
  assert.ok(requested.body.messages[0].content.includes(quote));
  assert.match(requested.body.messages[0].content, /second kitchen on South Congress/);
  assert.equal(result.opener_type, 'a');
  assert.equal(result.opener_quote, quote);
  assert.equal(result.opener_verified, true);
  assert.equal(result.opener_platform, 'Google');
  assert.equal(result.opener_url, 'https://maps.google.com/?cid=99');
  assert.equal(result.used_model, true);
  assert.equal(openerLine(result), `A customer asked you to open in another city: "${quote}".`);
  assert.equal(openerLine({ opener_type: 'b', opener_quote: quote, opener_platform: 'Google' }), `Saw a review on Google where a customer said "${quote}".`);
  assert.equal(openerLine({ opener_type: 'c', opener_quote: 'Mercado opened a second kitchen on South Congress in 2024.' }), 'Noticed this: "Mercado opened a second kitchen on South Congress in 2024.".');
  assert.equal(quoteAppearsVerbatim('second   kitchen', 'second kitchen'), true);
  assert.equal(quoteAppearsVerbatim('second kitchen downtown', 'second kitchen'), false);
  assert.equal(quoteAppearsVerbatim('second  kitchen', 'second\nkitchen on South Congress'), true);
});

test('a website fact is verified only when the words are in the excerpt', () => {
  const kept = acceptExtractedOpener({
    opener_type: 'c',
    opener_quote: 'opened a second kitchen on South Congress in 2024',
    opener_platform: 'Google',
  }, biz);
  assert.equal(kept.opener_verified, true);
  assert.equal(kept.opener_url, 'https://mercado.example');
  assert.equal(kept.opener_platform, null);
  assert.equal(acceptExtractedOpener({ opener_type: 'b', opener_quote: 'A glowing review that was not on the page.' }, biz), null);
});

test('the RADAR registry opener is read by normalized domain', async () => {
  const rows = [{
    normalized_domain: 'Cafe.Example',
    opener_type: 'b',
    opener_quote: 'Best coffee in Austin',
    opener_url: 'https://maps.example/cafe',
    opener_date: '2026-01-02',
    opener_platform: 'Google',
    opener_verified: true,
    opener_captured_by: 'trace',
    updated_at: '2026-02-01',
  }];
  const db = {
    from() {
      const state = { filters: [] };
      const api = {
        select() { return api; },
        ilike(key, value) {
          state.filters.push(row => String(row[key] || '').toLowerCase() === String(value).toLowerCase());
          return api;
        },
        order() { return api; },
        limit() { return api; },
        then(resolve) {
          resolve({ data: rows.filter(row => state.filters.every(fn => fn(row))), error: null });
        },
      };
      return api;
    },
  };
  const found = await readRegistryOpenerByDomain(db, 'https://www.cafe.example/menu');
  assert.equal(found.opener_quote, 'Best coffee in Austin');
  assert.equal(found.opener_type, 'b');
  assert.equal(found.opener_verified, true);
  assert.equal(await readRegistryOpenerByDomain(db, 'https://other.example'), null);
  assert.equal(await readRegistryOpenerByDomain({ from() { return { select() { return this; }, ilike() { return this; }, order() { return this; }, limit() { return this; }, then(resolve) { resolve({ data: null, error: { message: 'column missing' } }); } }; } }, 'cafe.example'), null);
});

test('genesis_leads stores the RADAR opener columns and the extractor uses Haiku', () => {
  const migration = source('supabase/migrations/20261214200000_genesis_leads_opener.sql');
  for (const column of ['opener_type', 'opener_quote', 'opener_url', 'opener_date', 'opener_platform', 'opener_verified', 'opener_captured_by']) {
    assert.match(migration, new RegExp(`ADD COLUMN IF NOT EXISTS ${column}`));
  }
  assert.match(migration, /opener_type IN \('a', 'b', 'c'\)/);
  assert.match(source('lib/pipeline/icebreaker.js'), /claude-haiku-4-5-20251001/);
  assert.match(source('lib/pipeline/opener.mjs'), /claude-haiku-4-5-20251001/);
  assert.doesNotMatch(source('lib/pipeline/icebreaker.js'), /outreach|smartlead/i);
});
