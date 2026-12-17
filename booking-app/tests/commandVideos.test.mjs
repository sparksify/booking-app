import test from 'node:test';
import assert from 'node:assert/strict';
import { videoFields, storeVideo } from '../lib/command/videos.mjs';

const id = 'abc_Zx-1234';
const url = 'https://youtu.be/' + id;
test('tracking params and common YouTube formats resolve to the same video', () => {
  for (const prefix of ['youtu.be/', 'www.youtube.com/watch?v=', 'm.youtube.com/shorts/', 'youtube.com/live/']) {
    const link = 'https://' + prefix + id + (prefix.includes('?') ? '&' : '?') + 't=30';
    assert.equal(videoFields({ url: link }).video_id, id);
  }
});
test('reject invalid URLs, non-text fields and oversized transcripts', () => {
  for (const link of ['https://youtube.com.example.org/watch?v=' + id, 'javascript:alert(1)', url + 'x', null]) {
    assert.equal(videoFields({ url: link }), null);
  }
  assert.equal(videoFields({ url, transcript: 'x'.repeat(500001) }), null);
  assert.equal(videoFields({ url, summary: 5 }), null);
});
test('save links and fill unfinished transcripts only for the receiving owner', async () => {
  const filters = {};
  const db = {
    from(table) { assert.equal(table, 'cc_videos'); return this; },
    upsert(row, options) {
      assert.equal(row.owner_email, 'a@example.org');
      assert.deepEqual(options, { onConflict: 'owner_email,video_id', ignoreDuplicates: true });
      return {};
    },
    update(data) { assert.equal(data.transcript, 'Example'); return this; },
    eq(key, value) { filters[key] = value; return this; },
    is(key, value) { filters[key] = value; return {}; },
  };
  await storeVideo(db, 'a@example.org', videoFields({ url }));
  assert.deepEqual(filters, {});
  await storeVideo(db, 'a@example.org', videoFields({ url, transcript: ' Example ', owner_email: 'other' }));
  assert.deepEqual(filters, { owner_email: 'a@example.org', video_id: id, transcript: null });
});
