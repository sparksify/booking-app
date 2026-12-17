// Local, disposable Postgres only. See docs/command-center-sync.md.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { applySnapshot } from '../lib/command/sync.mjs';
import { buildSampleSnapshot } from '../lib/command/sample.mjs';
import { normalizeSnapshot } from '../lib/command/snapshot.mjs';

const pg = new PGlite();
try {
  await pg.exec('create role anon; create role authenticated; create role service_role bypassrls;');
  for (const name of ['20261217140000_command_center', '20261217170000_command_sync_and_ideas']) {
    await pg.exec(readFileSync(new URL('../supabase/migrations/' + name + '.sql', import.meta.url), 'utf8'));
  }
  const db = {
    async rpc(name, args) {
      assert.equal(name, 'cc_sync_snapshot');
      const r = await pg.query('select public.cc_sync_snapshot($1::jsonb, $2, $3) as result',
        [JSON.stringify(args.p_board), args.p_preview, args.p_confirmation]);
      return { data: r.rows[0].result };
    },
  };
  const count = async table => (await pg.query('select count(*)::int as n from public.cc_' + table)).rows[0].n;
  await pg.exec('set role authenticated');
  await assert.rejects(count('ideas'), /permission denied/);
  await assert.rejects(pg.query("select public.cc_sync_snapshot('{}',false,null)"), /permission denied/);
  await pg.exec('set role service_role');
  await pg.exec("insert into public.cc_ideas (owner_email,id,title,source,category,status) values ('test@example.org',gen_random_uuid(),'Keep me','idea','General','Parked')");
  const full = normalizeSnapshot(buildSampleSnapshot(new Date('2026-12-17T18:00:00Z'))).value;
  const preview = await applySnapshot(db, full, { preview: true });
  assert.equal(preview.applied, false);
  assert.equal(await count('projects'), 0);
  assert.equal((await applySnapshot(db, full)).applied, true);
  assert.equal(await count('projects'), 7);
  assert.equal((await applySnapshot(db, full)).applied, true);
  const partial = { ...full, documents: [] };
  const blocked = await applySnapshot(db, partial);
  assert.equal(blocked.applied, false);
  assert.equal(blocked.deletions.documents.length, full.documents.length);
  assert.equal(await count('documents'), full.documents.length);
  await pg.exec("update public.cc_documents set title='Changed after review'");
  const stale = await applySnapshot(db, partial, { confirmation: blocked.confirmation });
  assert.equal(stale.applied, false);
  assert.equal((await applySnapshot(db, partial, { confirmation: stale.confirmation })).applied, true);
  assert.equal(await count('documents'), 0);
  // A late constraint violation must roll back the earlier agent update.
  const invalid = structuredClone(full);
  invalid.agents[0].name = 'Must roll back';
  invalid.documents[0].title = '';
  await assert.rejects(applySnapshot(db, invalid), /check constraint/);
  assert.equal((await pg.query("select id from public.cc_agents where name='Must roll back'")).rows.length, 0);
  const minimal = {projects:[{ ...full.projects[0], ownerAgentId:null }], agents:[], assignments:[], items:[], documents:[], activity:[]};
  const plan = await applySnapshot(db, minimal);
  assert.equal(plan.deletions.assignments.length, full.assignments.length);
  assert.equal((await applySnapshot(db, minimal, { confirmation: plan.confirmation })).applied, true);
  assert.equal(await count('projects'), 1);
  for (const table of ['agents','project_agents','items','documents','activity']) assert.equal(await count(table), 0);
  assert.equal(await count('ideas'), 1);
  console.log('PASS: service permissions, preview, replace, stale confirmation, rollback, vault isolation');
} finally {
  await pg.close();
}
