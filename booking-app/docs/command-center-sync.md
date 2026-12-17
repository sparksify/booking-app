# Command Center sync

Donna sends a complete JSON snapshot to `POST /api/dashboard/command/sync`. Missing rows are candidates for deletion. Preview the exact file first. The server will reject an empty project list and will never replace the board in separate steps.

## Rollout

1. Stop any old snapshot writers before the switch. Use an isolated database for testing.
2. Apply `20261217140000_command_center.sql` and then `20261217170000_command_sync_and_ideas.sql` from `supabase/migrations`. Deploy the matching API before enabling writes. The new endpoint has no fallback to the old multi-request writer.
3. Test with a preview and a reviewed snapshot. The Hub displays labeled sample data until the board has a project. A schema failure in the vault is shown as an error.
4. If a sync fails, the transaction rolls back. To undo a successful replacement, preview and reapply the previous complete snapshot from the sender's archive. The app does not maintain an archive. Keep writers off if reverting to an older build.

## Review and send

Use a signed-in admin session or supply `Authorization: Bearer <COMMAND_CENTER_SYNC_SECRET>`. The script reads the secret from the environment. Do not pass it as an argument. Set `COMMAND_CENTER_SYNC_URL` to the target host or use the default `http://127.0.0.1:3000`.

```bash
node scripts/sync-command-center.mjs snapshot.json --preview
# If there are no removals
node scripts/sync-command-center.mjs snapshot.json
# Only after reviewing every removal in the preview
node scripts/sync-command-center.mjs snapshot.json --confirm "$REVIEWED_FINGERPRINT"
```

- Preview sends `{ "mode": "preview", "snapshot": { ... } }` and returns `applied: false`, incoming counts, the IDs to be removed under `deletions` and a `confirmation` fingerprint. An assignment is identified by `project:agent`.
- A write uses mode `apply`. Any removal requires mode `confirm` with a `confirmation` field alongside `snapshot`. The envelope prevents older servers from mistaking a preview for a write. Existing direct snapshots without a mode are treated as unconfirmed writes. A missing or outdated confirmation returns HTTP 409 with a fresh plan and no writes. Review the new plan. Do not automatically retry with a new fingerprint.
- The fingerprint binds the reviewed payload to the board revision. All six sections are written in one transaction. Check `applied: true` before reporting that the board changed.

## Idea Vault and daily briefing

The vault API at `/api/dashboard/command/ideas` accepts a signed-in admin session only. GET lists that admin's ideas. POST uses a client-generated UUID for safe retries. PATCH requires the original `updatedAt` to avoid overwriting concurrent edits. The separate `cc_ideas` table is never part of a sync. Changing an idea's status does not start work or create a project. Only Idea mode in Quick capture writes to the vault.

The Hub builds its briefing from the loaded snapshot, including deliverables in the preceding 24 hours, current blockers and open decisions. It does not poll or start an AI run.

## Local verification

From the app directory, run the unit tests and the optional in-memory PostgreSQL check. The latter never connects to a hosted database.

```bash
node --test tests/commandCenter.test.mjs tests/ideaVault.test.mjs
npm install --no-save --package-lock=false @electric-sql/pglite@0.6.3
node scripts/check-command-sync.mjs
```

Ids are stable lowercase slugs (`franchise-tape`). Send the same id to update a row. Snake case (`project_id`) and camel case (`projectId`) are both accepted.

## Shape

```json
{
  "projects": [
    {
      "id": "franchise-tape",
      "name": "Franchise Tape",
      "summary": "Weekly newsletter.",
      "goal": "Ship a useful issue every Thursday.",
      "status": "on_track",
      "ownerAgentId": "mira",
      "nextMilestone": "Thursday issue ships",
      "nextDueAt": "2026-12-18T15:00:00.000Z",
      "blocked": false,
      "blockedReason": "",
      "sortOrder": 1
    }
  ],
  "agents": [
    {
      "id": "mira",
      "name": "Mira",
      "role": "Newsletter editor",
      "currentWork": "Drafting Thursday's issue",
      "lastActiveAt": "2026-12-17T16:00:00.000Z"
    }
  ],
  "assignments": [
    { "projectId": "franchise-tape", "agentId": "mira", "roleOnProject": "Editor" }
  ],
  "items": [
    {
      "id": "ft-theme",
      "projectId": "franchise-tape",
      "ask": "Approve the lead for Thursday's issue",
      "recommendation": "Open with the multi-unit ownership note.",
      "status": "open",
      "raisedAt": "2026-12-15T15:00:00.000Z",
      "href": "https://drive.google.com/file/d/sample-franchise-tape-draft/view",
      "answer": ""
    }
  ],
  "activity": [
    {
      "id": "act-mira-draft",
      "projectId": "franchise-tape",
      "agentId": "mira",
      "kind": "deliverable",
      "title": "Drafted Thursday's issue",
      "detail": "Waiting on a yes.",
      "href": "https://drive.google.com/file/d/sample-franchise-tape-draft/view",
      "occurredAt": "2026-12-17T16:00:00.000Z"
    }
  ],
  "documents": [
    {
      "id": "doc-ft-draft",
      "projectId": "franchise-tape",
      "title": "Thursday issue draft",
      "type": "draft",
      "href": "https://drive.google.com/file/d/sample-franchise-tape-draft/view",
      "docDate": "2026-12-17"
    }
  ]
}
```

A copy of that object is in `scripts/command-center-snapshot.example.json`.

| Field | Values |
| --- | --- |
| `projects[].status` | `on_track`, `watch`, `paused`, `done` |
| `projects[].blocked` | `true` or `false`, separate from status |
| `items[].status` | `open` or `answered` |
| `activity[].kind` | `update`, `deliverable`, `decision` |
| `documents[].type` | short slug, such as `brief`, `draft`, `deck`, `sheet`, `memo`, `spec` |
| links | `http:` or `https:` URL, or an in-app path starting with `/` |
| `documents[].docDate` | `YYYY-MM-DD` |

`projects` must contain at least one project. Every owner, assignment, item, activity, and document must point at an id in the same payload. Project ids or names for Wendbury, FDF, Deal Flow, and Franchise Deal Flow are rejected.
