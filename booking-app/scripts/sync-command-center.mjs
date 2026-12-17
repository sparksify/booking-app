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
  body = readFileSync(file, 'utf8');
  JSON.parse(body);
} catch {
  console.error('Could not read that file as JSON.');
  process.exit(1);
}

const response = await fetch(`${base}/api/dashboard/command/sync`, {
  method: 'POST',
  headers: {
    authorization: `Bearer ${secret}`,
    'content-type': 'application/json',
  },
  body,
});

const text = await response.text();
let parsed = null;
try { parsed = JSON.parse(text); } catch { parsed = null; }
if (!response.ok) {
  console.error(parsed?.error || `Sync failed (${response.status}).`);
  process.exit(1);
}
console.log(JSON.stringify(parsed, null, 2));
