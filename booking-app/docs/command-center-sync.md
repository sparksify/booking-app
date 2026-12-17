# Command Center sync

Donna pushes one JSON snapshot. The app replaces the command center tables with that snapshot. Omitted rows are deleted. An empty snapshot is rejected, so a blank post cannot wipe the tables.

The route is `POST /api/dashboard/command/sync`.

Authorize with either:

- `Authorization: Bearer <COMMAND_CENTER_SYNC_SECRET>`, or
- a signed-in admin session.

`COMMAND_CENTER_SYNC_SECRET` is optional until you set it. It is read from the environment and is not stored in the repo. Requests with no `Origin` header (the script, curl) are the intended client. The dashboard's cross-origin check still applies to browser posts.

```bash
COMMAND_CENTER_SYNC_URL=https://app.trykanso.co \
COMMAND_CENTER_SYNC_SECRET=... \
node scripts/sync-command-center.mjs snapshot.json
```

`COMMAND_CENTER_SYNC_URL` defaults to `http://127.0.0.1:3000`. Point it at the preview or production host. Do not pass the secret as an argument.

Apply `supabase/migrations/20261217140000_command_center.sql` before the first sync. Until those tables exist and contain at least one project, the pages show labeled sample data.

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

A successful response is `{ "ok": true, "counts": { "projects": 1, "agents": 1, "assignments": 1, "items": 1, "activity": 1, "documents": 1 } }`.
