import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_ROOT = new URL('..', import.meta.url);
const REPO_ROOT = new URL('../..', import.meta.url);
const MIGRATION = 'supabase/migrations/20261214160000_lock_anon_from_exposed_tables.sql';

const TOUCH = {
  closings: 'commission = commission',
  followups: 'note = note',
  nurture_clients: 'notes = notes',
  nurture_touchpoints: 'note = note',
  nurture_brands: 'note = note',
  freebusy_cache: 'computed_at = computed_at',
  meeting_transfers: 'to_event_id = to_event_id',
  confirmation_cache: 'note = note',
  pipeline_engine: 'daily_budget = daily_budget',
  pipeline_cells: 'status = status',
  fb_ad_rules: 'name = name',
  fb_ad_snapshots: 'campaign_name = campaign_name',
  fb_ad_flags: 'detail = detail',
  ad_reference_docs: 'filename = filename',
  ad_library: 'headline = headline',
  ad_briefs: 'name = name',
  ad_generations: 'headline = headline',
};

const TABLES = [
  'closings',
  'followups',
  'nurture_clients',
  'nurture_touchpoints',
  'nurture_brands',
  'freebusy_cache',
  'meeting_transfers',
  'confirmation_cache',
  'pipeline_engine',
  'pipeline_cells',
  'fb_ad_rules',
  'fb_ad_snapshots',
  'fb_ad_flags',
  'ad_reference_docs',
  'ad_library',
  'ad_briefs',
  'ad_generations',
];

// Files that issue the app's reads and writes today. pipeline_engine and
// pipeline_cells are intentionally absent: nothing in this repo queries them.
const CALLERS = {
  closings: [
    'pages/api/dashboard/record-closing.js',
    'pages/api/dashboard/revenue-attribution.js',
  ],
  followups: ['pages/api/dashboard/schedule-followup.js'],
  nurture_clients: [
    'pages/api/dashboard/nurture-clients.js',
    'pages/api/dashboard/nurture-update.js',
    'pages/api/dashboard/nurture-touchpoint.js',
    'pages/api/dashboard/mark-cq-received.js',
  ],
  nurture_touchpoints: [
    'pages/api/dashboard/nurture-clients.js',
    'pages/api/dashboard/nurture-touchpoint.js',
  ],
  nurture_brands: [
    'pages/api/dashboard/nurture-brand.js',
    'pages/api/dashboard/nurture-clients.js',
    'pages/api/dashboard/mark-cq-received.js',
  ],
  freebusy_cache: ['lib/googleCalendar.js'],
  meeting_transfers: [
    'pages/api/dashboard/assign-booking.js',
    'pages/api/dashboard/bookings.js',
    'pages/api/dashboard/transfer-bookings.js',
  ],
  confirmation_cache: ['pages/api/dashboard/check-confirmation.js'],
  pipeline_engine: [],
  pipeline_cells: [],
  fb_ad_rules: [
    'pages/api/dashboard/fb-ads-rules.js',
    'pages/api/cron/fb-ads-tick.js',
  ],
  fb_ad_snapshots: ['pages/api/cron/fb-ads-tick.js'],
  fb_ad_flags: [
    'pages/api/cron/fb-ads-tick.js',
    'pages/api/dashboard/fb-ads.js',
    'pages/api/dashboard/fb-ads-rules.js',
  ],
  ad_reference_docs: [
    'pages/api/ad-studio/docs.js',
    'pages/api/ad-studio/generate.js',
  ],
  ad_library: [
    'pages/api/ad-studio/library.js',
    'pages/api/ad-studio/generate.js',
  ],
  ad_briefs: ['pages/api/ad-studio/generate.js'],
  ad_generations: [
    'pages/api/ad-studio/generate.js',
    'pages/api/ad-studio/images.js',
    'pages/api/ad-studio/publish.js',
  ],
};

function source(path) {
  return readFileSync(new URL(path, APP_ROOT), 'utf8');
}

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git' || name === '.next') continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, acc);
    else if (/\.(js|jsx|mjs|cjs|ts|tsx)$/.test(name)) acc.push(path);
  }
  return acc;
}

function tool(name) {
  const candidates = [
    name,
    `/usr/lib/postgresql/16/bin/${name}`,
    `/usr/lib/postgresql/17/bin/${name}`,
  ];
  for (const candidate of candidates) {
    if (candidate.includes('/') && !existsSync(candidate)) continue;
    try {
      execFileSync(candidate, ['--version'], { stdio: 'pipe' });
      return candidate;
    } catch { /* try the next location */ }
  }
  return null;
}

const postgresTools = ['initdb', 'pg_ctl', 'psql'].map(tool);
const postgresReady = postgresTools.every(Boolean);

test('exposed tables are service-role only in app code and in the migration', () => {
  const migration = source(MIGRATION);
  assert.equal(migration.match(/ENABLE ROW LEVEL SECURITY/g).length, TABLES.length);
  assert.equal(migration.match(/REVOKE ALL ON TABLE public\.\w+ FROM anon, authenticated;/g).length, TABLES.length);
  assert.equal(migration.match(/GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public\.\w+ TO service_role;/g).length, TABLES.length);
  assert.doesNotMatch(migration, /create policy/i);
  assert.doesNotMatch(migration, /\b(drop|truncate|delete from)\b/i);
  for (const table of TABLES) {
    assert.match(migration, new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`));
    assert.match(migration, new RegExp(`REVOKE ALL ON TABLE public\\.${table} FROM anon, authenticated;`));
    assert.match(migration, new RegExp(`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public\\.${table} TO service_role;`));
  }

  const seen = new Set();
  const unique = [];
  for (const path of [...walk(fileURLToPath(APP_ROOT)), ...walk(fileURLToPath(REPO_ROOT))]) {
    if (!seen.has(path)) { seen.add(path); unique.push(path); }
  }

  const references = Object.fromEntries(TABLES.map(table => [table, []]));
  for (const path of unique) {
    const text = readFileSync(path, 'utf8');
    const rel = relative(fileURLToPath(APP_ROOT), path);
    for (const table of TABLES) {
      if (!new RegExp(`\\.from\\(\\s*['"\`]${table}['"\`]`).test(text)) continue;
      references[table].push(rel);
      assert.match(text, /getSupabaseAdmin|SUPABASE_SERVICE_ROLE_KEY/, `${rel} must use the service role for ${table}`);
      assert.doesNotMatch(text, /getSupabase\(|NEXT_PUBLIC_SUPABASE_ANON_KEY/, `${rel} must not use the anon client for ${table}`);
    }
  }

  for (const table of TABLES) {
    for (const caller of CALLERS[table]) {
      assert.ok(references[table].includes(caller), `${caller} should read or write ${table}`);
    }
    assert.deepEqual(references[table].filter(file => !CALLERS[table].includes(file)), [], `unexpected ${table} caller`);
  }

  const anonClient = source('lib/supabase.js');
  assert.match(anonClient, /SUPABASE_SERVICE_ROLE_KEY/);
  const callersOfAnon = unique.filter(path => {
    const rel = relative(fileURLToPath(APP_ROOT), path);
    if (rel === 'lib/supabase.js') return false;
    return /getSupabase\(/.test(readFileSync(path, 'utf8'));
  });
  assert.deepEqual(callersOfAnon, []);
});

test('anon cannot read or write the locked tables, and the service role still can', { skip: postgresReady ? false : 'Local PostgreSQL tools unavailable; integration tests require initdb, pg_ctl and psql' }, () => {
  const initdb = postgresTools[0];
  const pgCtl = postgresTools[1];
  const psql = postgresTools[2];
  const root = mkdtempSync(join(tmpdir(), 'kanso-rls-test-'));
  const dir = join(root, 'data');
  let port = '';
  let running = false;
  try {
    execFileSync(initdb, ['-D', dir, '-A', 'trust', '--no-locale', '-U', 'postgres'], { stdio: 'pipe' });
    let startError;
    for (let attempt = 0; attempt < 5; attempt++) {
      port = String(25000 + Math.floor(Math.random() * 20000));
      try {
        execFileSync(pgCtl, ['-D', dir, '-l', join(root, 'postgres.log'), '-o', `-p ${port} -h 127.0.0.1 -k ${root}`, '-w', 'start'], { stdio: 'pipe' });
        startError = null;
        break;
      } catch (error) {
        startError = error;
        const log = existsSync(join(root, 'postgres.log')) ? readFileSync(join(root, 'postgres.log'), 'utf8') : '';
        if (!/Address already in use|could not start server/i.test(`${error.stderr || ''}\n${log}`)) throw error;
      }
    }
    if (startError) throw startError;
    running = true;
    const args = ['-h', '127.0.0.1', '-p', port, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-tAX'];
    const sql = (query) => execFileSync(psql, args, { input: query, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();

    sql(`
      CREATE ROLE anon NOLOGIN;
      CREATE ROLE authenticated NOLOGIN;
      CREATE ROLE service_role NOLOGIN BYPASSRLS;
      CREATE SCHEMA kanso;
      CREATE TABLE kanso.activity (id int PRIMARY KEY);
      INSERT INTO kanso.activity VALUES (1);
      GRANT USAGE ON SCHEMA kanso TO anon, authenticated, service_role;
      GRANT ALL ON kanso.activity TO anon, authenticated, service_role;
      CREATE TABLE radar_registry (id int PRIMARY KEY);
      INSERT INTO radar_registry VALUES (1);
      GRANT ALL ON radar_registry TO anon, authenticated, service_role;

      CREATE TABLE closings (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        lead_id uuid,
        booking_id uuid,
        advisor_email text,
        bucket text,
        franchise_brand text,
        commission numeric(12,2) NOT NULL,
        closed_at timestamptz DEFAULT now(),
        created_at timestamptz DEFAULT now()
      );
      CREATE TABLE followups (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        booking_id uuid,
        lead_id uuid,
        email text NOT NULL,
        follow_up_date date NOT NULL,
        note text,
        temperature int CHECK (temperature BETWEEN 1 AND 5),
        created_by text,
        created_at timestamptz DEFAULT now()
      );
      CREATE TABLE nurture_clients (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        booking_id uuid,
        lead_id uuid,
        email text NOT NULL,
        first_name text,
        last_name text,
        phone text,
        status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed', 'archived')),
        funding_intro_done boolean NOT NULL DEFAULT false,
        last_contacted_at timestamptz,
        entered_at timestamptz NOT NULL DEFAULT now(),
        notes text,
        milestones jsonb DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE nurture_touchpoints (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        nurture_client_id uuid NOT NULL REFERENCES nurture_clients(id) ON DELETE CASCADE,
        medium text NOT NULL CHECK (medium IN ('call', 'email', 'text')),
        note text,
        created_by text,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE nurture_brands (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        nurture_client_id uuid NOT NULL REFERENCES nurture_clients(id) ON DELETE CASCADE,
        brand_name text NOT NULL,
        stage int NOT NULL DEFAULT 1 CHECK (stage BETWEEN 1 AND 5),
        sentiment text CHECK (sentiment IN ('positive', 'neutral', 'concerns', 'passed')),
        note text,
        developer_name text,
        developer_phone text,
        developer_email text,
        updated_at timestamptz NOT NULL DEFAULT now(),
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (nurture_client_id, brand_name)
      );
      CREATE TABLE freebusy_cache (
        cache_key text PRIMARY KEY,
        busy jsonb NOT NULL DEFAULT '[]'::jsonb,
        computed_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE meeting_transfers (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        client_email text,
        slot_start timestamptz,
        from_email text NOT NULL,
        to_email text NOT NULL,
        to_event_id text,
        from_event_id text,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE confirmation_cache (
        contact_id text PRIMARY KEY,
        status text,
        note text,
        checked_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE pipeline_engine (
        id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
        enabled boolean NOT NULL DEFAULT false,
        daily_budget int NOT NULL DEFAULT 500,
        spent_today int NOT NULL DEFAULT 0,
        budget_date date,
        businesses_per_tick int NOT NULL DEFAULT 15,
        resweep_days int NOT NULL DEFAULT 30,
        backlog_target int NOT NULL DEFAULT 5000,
        cells_done int NOT NULL DEFAULT 0,
        last_tick_at timestamptz,
        updated_at timestamptz NOT NULL DEFAULT now(),
        send_per_day int NOT NULL DEFAULT 300,
        dispatch_batch int NOT NULL DEFAULT 25,
        listicle_budget int NOT NULL DEFAULT 80,
        listicle_spent_today int NOT NULL DEFAULT 0,
        listicle_budget_date date,
        listicle_per_tick int NOT NULL DEFAULT 12
      );
      CREATE TABLE pipeline_cells (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        metro text NOT NULL,
        city text NOT NULL,
        industry text NOT NULL,
        status text NOT NULL DEFAULT 'pending',
        attempts int NOT NULL DEFAULT 0,
        found int NOT NULL DEFAULT 0,
        backlogged int NOT NULL DEFAULT 0,
        last_run_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        listicle_status text DEFAULT 'pending',
        listicle_last_run_at timestamptz,
        listicle_found int DEFAULT 0,
        listicle_backlogged int DEFAULT 0,
        UNIQUE (city, industry)
      );
      CREATE TABLE fb_ad_rules (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name text NOT NULL,
        metric text NOT NULL,
        operator text NOT NULL DEFAULT 'gt',
        threshold numeric NOT NULL,
        window_days int NOT NULL DEFAULT 3,
        severity text NOT NULL DEFAULT 'warn',
        enabled boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE fb_ad_snapshots (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        snapshot_date date NOT NULL,
        campaign_id text NOT NULL,
        campaign_name text,
        effective_status text,
        daily_budget numeric,
        spend numeric NOT NULL DEFAULT 0,
        impressions bigint NOT NULL DEFAULT 0,
        clicks bigint NOT NULL DEFAULT 0,
        ctr numeric,
        cpm numeric,
        frequency numeric,
        fb_leads int NOT NULL DEFAULT 0,
        canso_leads int NOT NULL DEFAULT 0,
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (snapshot_date, campaign_id)
      );
      CREATE TABLE fb_ad_flags (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        rule_id uuid REFERENCES fb_ad_rules(id) ON DELETE CASCADE,
        campaign_id text NOT NULL,
        campaign_name text,
        detail text,
        value numeric,
        threshold numeric,
        severity text NOT NULL DEFAULT 'warn',
        flagged_at timestamptz NOT NULL DEFAULT now(),
        resolved boolean NOT NULL DEFAULT false,
        UNIQUE (rule_id, campaign_id, resolved)
      );
      CREATE TABLE ad_reference_docs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        filename text NOT NULL,
        mime_type text,
        storage_path text,
        extracted_text text,
        uploaded_by text,
        created_at timestamptz DEFAULT now(),
        brand text,
        ai_summary text,
        summary_status text DEFAULT 'pending'
      );
      CREATE TABLE ad_library (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        source text DEFAULT 'manual',
        fb_ad_archive_id text UNIQUE,
        advertiser text,
        headline text,
        body text,
        link_url text,
        snapshot_url text,
        industry text DEFAULT 'franchise',
        notes text,
        starred boolean DEFAULT false,
        raw jsonb,
        created_at timestamptz DEFAULT now()
      );
      CREATE TABLE ad_briefs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name text NOT NULL,
        brand text,
        objective text,
        offer text,
        audience text,
        brief text,
        styles text[] DEFAULT '{}',
        variants_per_style int DEFAULT 3,
        doc_ids uuid[] DEFAULT '{}',
        library_ids uuid[] DEFAULT '{}',
        created_by text,
        created_at timestamptz DEFAULT now()
      );
      CREATE TABLE ad_generations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        brief_id uuid REFERENCES ad_briefs(id) ON DELETE CASCADE,
        style text NOT NULL,
        headline text,
        primary_text text,
        description text,
        cta text,
        lead_form_subject text,
        lead_form_greeting text,
        image_prompt text,
        image_path text,
        image_url text,
        status text DEFAULT 'draft',
        fb_campaign_id text,
        fb_adset_id text,
        fb_creative_id text,
        fb_ad_id text,
        published_at timestamptz,
        created_at timestamptz DEFAULT now()
      );
    `);

    const grantList = TABLES.map(table => `GRANT ALL ON TABLE ${table} TO anon, authenticated, service_role;`).join('\n');
    sql(grantList);
    sql(`
      INSERT INTO closings (advisor_email, commission, franchise_brand) VALUES ('seed@example.com', 1, 'Seed Brand');
      INSERT INTO followups (email, follow_up_date, temperature, created_by) VALUES ('seed@example.com', '2026-12-01', 3, 'seed@example.com');
      INSERT INTO nurture_clients (email, first_name, phone) VALUES ('seed@example.com', 'Seed', '5550100');
      INSERT INTO nurture_touchpoints (nurture_client_id, medium, note, created_by)
        SELECT id, 'call', 'seed', 'seed@example.com' FROM nurture_clients WHERE email = 'seed@example.com';
      INSERT INTO nurture_brands (nurture_client_id, brand_name, stage, sentiment)
        SELECT id, 'Seed Brand', 1, 'neutral' FROM nurture_clients WHERE email = 'seed@example.com';
      INSERT INTO freebusy_cache (cache_key, busy) VALUES ('seed', '[]'::jsonb);
      INSERT INTO meeting_transfers (client_email, slot_start, from_email, to_email) VALUES ('seed@example.com', '2026-12-01T15:00:00Z', 'from@example.com', 'to@example.com');
      INSERT INTO confirmation_cache (contact_id, status, note) VALUES ('seed-contact', 'confirmed', 'seed');
      INSERT INTO pipeline_engine (id, enabled) VALUES (1, false);
      INSERT INTO pipeline_cells (metro, city, industry) VALUES ('Seed Metro', 'Seed City', 'Seed Industry');
      INSERT INTO fb_ad_rules (name, metric, threshold) VALUES ('Seed rule', 'spend', 10);
      INSERT INTO fb_ad_snapshots (snapshot_date, campaign_id, campaign_name, spend) VALUES ('2026-12-01', 'seed-campaign', 'Seed', 1);
      INSERT INTO fb_ad_flags (rule_id, campaign_id, campaign_name, detail, value, threshold)
        SELECT id, 'seed-campaign', 'Seed', 'seed', 11, 10 FROM fb_ad_rules WHERE name = 'Seed rule';
      INSERT INTO ad_reference_docs (filename, summary_status) VALUES ('seed.txt', 'pending');
      INSERT INTO ad_library (source, advertiser, headline) VALUES ('manual', 'Seed Co', 'Seed headline');
      INSERT INTO ad_briefs (name, brand) VALUES ('Seed brief', 'Seed Brand');
      INSERT INTO ad_generations (brief_id, style, headline)
        SELECT id, 'hormozi', 'Seed headline' FROM ad_briefs WHERE name = 'Seed brief';
    `);

    assert.equal(sql(`SET ROLE anon; SELECT count(*) FROM closings;`), 'SET\n1');
    assert.equal(sql(`SET ROLE authenticated; SELECT count(*) FROM nurture_clients;`), 'SET\n1');

    sql(readFileSync(new URL(`../${MIGRATION}`, import.meta.url), 'utf8'));

    for (const table of TABLES) {
      assert.equal(sql(`SELECT relrowsecurity FROM pg_class WHERE relname = '${table}';`), 't', table);
      assert.equal(sql(`SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = '${table}';`), '0', table);
      assert.equal(sql(`
        SELECT count(*) FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = '${table}' AND grantee IN ('anon', 'authenticated');
      `), '0', table);
      assert.equal(sql(`
        SELECT string_agg(privilege_type, ',' ORDER BY privilege_type)
        FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = '${table}' AND grantee = 'service_role'
          AND privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE');
      `), 'DELETE,INSERT,SELECT,UPDATE', table);
      for (const role of ['anon', 'authenticated']) {
        for (const statement of [
          `SELECT count(*) FROM ${table}`,
          `INSERT INTO ${table} DEFAULT VALUES`,
          `UPDATE ${table} SET ${TOUCH[table]}`,
          `DELETE FROM ${table}`,
        ]) {
          assert.throws(() => sql(`SET ROLE ${role}; ${statement};`), /permission denied/i, `${role} ${statement}`);
        }
      }
      assert.equal(sql(`SELECT count(*) FROM ${table};`), '1', `${table} seed row`);
    }

    const service = (query) => sql(`SET ROLE service_role; ${query}`)
      .split('\n')
      .filter(line => line && !/^(SET|INSERT |UPDATE |DELETE )/.test(line))
      .join('\n');

    assert.equal(service(`
      INSERT INTO closings (advisor_email, bucket, franchise_brand, commission)
      VALUES ('advisor@example.com', '100k', 'Synthetic Brand', 1200)
      RETURNING advisor_email;
    `), 'advisor@example.com');
    assert.equal(service(`SELECT count(*) FROM closings WHERE advisor_email = 'seed@example.com';`), '1');

    assert.match(service(`
      INSERT INTO followups (email, follow_up_date, note, temperature, created_by)
      VALUES ('client@example.com', '2026-12-20', 'Call back', 4, 'advisor@example.com')
      RETURNING email;
    `), /client@example.com/);

    const clientId = service(`
      INSERT INTO nurture_clients (email, first_name, last_name, phone)
      VALUES ('client@example.com', 'Casey', 'Example', '5550199')
      RETURNING id;
    `).split('\n').pop();
    assert.match(service(`
      UPDATE nurture_clients SET status = 'closed', funding_intro_done = true, notes = 'synthetic', milestones = '{"cq":true}'::jsonb
      WHERE id = '${clientId}' RETURNING status;
    `), /closed/);
    assert.match(service(`
      INSERT INTO nurture_touchpoints (nurture_client_id, medium, note, created_by)
      VALUES ('${clientId}', 'email', 'Intro sent', 'advisor@example.com') RETURNING medium;
    `), /email/);
    assert.match(service(`
      INSERT INTO nurture_brands (nurture_client_id, brand_name, stage, sentiment, developer_email)
      VALUES ('${clientId}', 'Synthetic Brand', 2, 'positive', 'dev@example.com')
      ON CONFLICT (nurture_client_id, brand_name) DO UPDATE SET stage = EXCLUDED.stage
      RETURNING stage;
    `), /2/);
    assert.equal(service(`SELECT count(*) FROM nurture_clients WHERE email = 'seed@example.com';`), '1');

    assert.match(service(`
      INSERT INTO freebusy_cache (cache_key, busy, computed_at)
      VALUES ('range:synthetic', '[{"start":"2026-12-20T15:00:00Z","end":"2026-12-20T15:30:00Z"}]'::jsonb, now())
      ON CONFLICT (cache_key) DO UPDATE SET busy = EXCLUDED.busy, computed_at = EXCLUDED.computed_at
      RETURNING cache_key;
    `), /range:synthetic/);
    assert.equal(service(`SELECT count(*) FROM freebusy_cache WHERE cache_key = 'seed';`), '1');

    assert.match(service(`
      DELETE FROM meeting_transfers WHERE client_email = 'moved@example.com' AND slot_start = '2026-12-20T16:00:00Z';
      INSERT INTO meeting_transfers (client_email, slot_start, from_email, to_email, to_event_id)
      VALUES ('moved@example.com', '2026-12-20T16:00:00Z', 'from@example.com', 'rep@example.com', 'evt-1')
      RETURNING to_email;
    `), /rep@example.com/);
    assert.equal(service(`SELECT count(*) FROM meeting_transfers WHERE client_email = 'seed@example.com';`), '1');

    assert.match(service(`
      INSERT INTO confirmation_cache (contact_id, status, note, checked_at)
      VALUES ('ghl-synthetic', 'confirmed', 'yes', now())
      ON CONFLICT (contact_id) DO UPDATE SET status = EXCLUDED.status, note = EXCLUDED.note, checked_at = EXCLUDED.checked_at
      RETURNING status;
    `), /confirmed/);

    assert.match(service(`UPDATE pipeline_engine SET enabled = true, daily_budget = 400, updated_at = now() WHERE id = 1 RETURNING daily_budget;`), /400/);
    assert.match(service(`
      INSERT INTO pipeline_cells (metro, city, industry, status)
      VALUES ('Synthetic', 'Austin', 'Coffee', 'pending') RETURNING city;
    `), /Austin/);

    const ruleId = service(`
      INSERT INTO fb_ad_rules (name, metric, operator, threshold, window_days, severity)
      VALUES ('High spend', 'spend', 'gt', 50, 3, 'warn') RETURNING id;
    `).split('\n').pop();
    assert.match(service(`
      INSERT INTO fb_ad_snapshots (snapshot_date, campaign_id, campaign_name, effective_status, spend, impressions, clicks, fb_leads, canso_leads)
      VALUES ('2026-12-14', 'camp-1', 'Synthetic', 'ACTIVE', 80, 1000, 20, 1, 1)
      ON CONFLICT (snapshot_date, campaign_id) DO UPDATE SET spend = EXCLUDED.spend RETURNING campaign_id;
    `), /camp-1/);
    assert.match(service(`
      INSERT INTO fb_ad_flags (rule_id, campaign_id, campaign_name, detail, value, threshold, severity, resolved)
      VALUES ('${ruleId}', 'camp-1', 'Synthetic', 'over threshold', 80, 50, 'warn', false)
      ON CONFLICT (rule_id, campaign_id, resolved) DO UPDATE SET value = EXCLUDED.value RETURNING campaign_id;
    `), /camp-1/);
    assert.match(service(`UPDATE fb_ad_flags SET resolved = true WHERE rule_id = '${ruleId}' AND campaign_id = 'camp-1' AND resolved = false RETURNING resolved;`), /t/);
    assert.match(service(`UPDATE fb_ad_rules SET enabled = false WHERE id = '${ruleId}' RETURNING enabled;`), /f/);

    const docId = service(`
      INSERT INTO ad_reference_docs (filename, brand, summary_status, uploaded_by)
      VALUES ('brief.pdf', 'Synthetic', 'pending', 'advisor@example.com') RETURNING id;
    `).split('\n').pop();
    assert.match(service(`UPDATE ad_reference_docs SET summary_status = 'ready', ai_summary = 'synthetic' WHERE id = '${docId}' RETURNING summary_status;`), /ready/);
    const libraryId = service(`
      INSERT INTO ad_library (source, advertiser, headline, body) VALUES ('manual', 'Synthetic Co', 'Own one', 'Body') RETURNING id;
    `).split('\n').pop();
    assert.equal(service(`UPDATE ad_library SET starred = true WHERE id = '${libraryId}' RETURNING starred;`).split('\n').pop(), 't');
    const briefId = service(`
      INSERT INTO ad_briefs (name, brand, styles, doc_ids, library_ids, created_by)
      VALUES ('Launch', 'Synthetic', ARRAY['hormozi'], ARRAY['${docId}']::uuid[], ARRAY['${libraryId}']::uuid[], 'advisor@example.com')
      RETURNING id;
    `).split('\n').pop();
    const generationId = service(`
      INSERT INTO ad_generations (brief_id, style, headline, primary_text, status)
      VALUES ('${briefId}', 'hormozi', 'Own a Synthetic', 'Primary', 'draft') RETURNING id;
    `).split('\n').pop();
    assert.match(service(`UPDATE ad_generations SET status = 'published', published_at = now() WHERE id = '${generationId}' RETURNING status;`), /published/);
    assert.equal(service(`SELECT count(*) FROM ad_reference_docs WHERE filename = 'seed.txt';`), '1');
    assert.equal(service(`DELETE FROM ad_generations WHERE id = '${generationId}'; SELECT 1;`), '1');
    assert.equal(service(`DELETE FROM ad_library WHERE id = '${libraryId}'; SELECT count(*) FROM ad_library WHERE headline = 'Seed headline';`), '1');
    assert.equal(service(`DELETE FROM ad_reference_docs WHERE id = '${docId}'; SELECT count(*) FROM ad_reference_docs WHERE filename = 'seed.txt';`), '1');
    assert.equal(service(`DELETE FROM fb_ad_rules WHERE id = '${ruleId}'; SELECT count(*) FROM fb_ad_rules WHERE name = 'Seed rule';`), '1');

    assert.equal(sql(`SELECT relrowsecurity FROM pg_class WHERE relname = 'radar_registry';`), 'f');
    assert.equal(sql(`SELECT relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'kanso' AND c.relname = 'activity';`), 'f');
    assert.equal(sql(`SET ROLE anon; SELECT count(*) FROM radar_registry;`), 'SET\n1');
    assert.equal(sql(`SET ROLE anon; SELECT count(*) FROM kanso.activity;`), 'SET\n1');
  } finally {
    if (running) execFileSync(pgCtl, ['-D', dir, '-m', 'fast', '-w', 'stop'], { stdio: 'pipe' });
    rmSync(root, { recursive: true, force: true });
  }
});
