#!/usr/bin/env node
/**
 * Push a full command-center snapshot.
 *
 *   COMMAND_CENTER_SYNC_SECRET=... node scripts/sync-command-center.mjs snapshot.json
 *   COMMAND_CENTER_SYNC_URL=https://app.trykanso.co COMMAND_CENTER_SYNC_SECRET=... node scripts/sync-command-center.mjs snapshot.json
 *
 * COMMAND_CENTER_SYNC_URL defaults to http://127.0.0.1:3000.
 * The secret is read from the environment and is never printed.
 * Shape: docs/command-center-sync.md
 */

import { readFileSync } from 'node:fs';

const file = process.argv[2];
const secret = process.env.COMMAND_CENTER_SYNC_SECRET;
const base = (process.env.COMMAND_CENTER_SYNC_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');

if (!file || !secret) {
  console.error('Usage: COMMAND_CENTER_SYNC_SECRET=... node scripts/sync-command-center.mjs <snapshot.json>');
  console.error('Set COMMAND_CENTER_SYNC_SECRET in the environment. Do not pass it as an argument.');
  process.exit(1);
}

let body;
try {
  body = JSON.parse(readFileSync(file, 'utf8'));
} catch {
  console.error('Could not read that file as JSON.');
  process.exit(1);
}

const [, , , mode, token, ...extra] = process.argv;
const preview = mode === '--preview';
if (extra.length || (mode === '--confirm' ? !/^[a-f0-9]{64}$/.test(token || '') : (mode && !preview) || token)) {
  console.error('Use <file> [--preview | --confirm <fingerprint>]');
  process.exit(1);
}
const response = await fetch(`${base}/api/dashboard/command/sync`, {
  method: 'POST',
  headers: {
    authorization: `Bearer ${secret}`,
    'content-type': 'application/json',
  },
  body: JSON.stringify({ mode: preview ? 'preview' : token ? 'confirm' : 'apply', snapshot: body, confirmation: token }),
});

const text = await response.text();
let parsed = null;
try { parsed = JSON.parse(text); } catch { parsed = null; }
if (response.status === 409 && parsed?.confirmation) {
  console.error(JSON.stringify(parsed, null, 2));
  console.error('Check every deletion. To apply this exact change, rerun with --confirm and the fingerprint.');
  process.exit(1);
}
if (!response.ok) {
  console.error(parsed?.error || `Sync failed (${response.status}).`);
  process.exit(1);
}
if (parsed?.applied !== !preview) {
  console.error('Unexpected sync result. Verify the target before retrying.');
  process.exit(1);
}
console.log(JSON.stringify(parsed, null, 2));
