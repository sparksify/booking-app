# Grok → Genesis intake

The connection is `POST https://app.trykanso.co/api/genesis/intake` after deployment.
Give Grok `public/genesis-grok-instructions.txt`, the OpenAPI schema at
`/genesis-intake-openapi.json`, and its dedicated token through a private credential setting.
The signed-in form and review inbox are under **Genesis Agent → Incoming Leads**.

## Routing

One business per request. `business_name` or `brand_name` is required, plus an
email, website, owner name, phone, or city.

Prequalified Grok submissions omit `source_agent`. Those keep the original path:

* With email: verify only with MillionVerifier; skip owner discovery and enrichment.
* Without email: existing owner discovery → existing email enrichment waterfall.
* Both paths save into `pipeline_prospects` and wait for review.
* The inbox's **Load into outreach campaign** button still uses the older sequence
  writer and `SMARTLEAD_CAMPAIGN_ID`. That button is not the Genesis Smartlead bridge.

Harbor, Claude, Scout, Donna, and sheet imports send `source_agent` (and usually
`brand_name`, `owner_first_name`, `owner_last_name`, `city`, and `state`). That
path:

* Dedupes against `genesis_leads`, `pipeline_prospects`, and confirmed franchises
  (`franchise_brands`, also exposed as the `pipeline_franchises` view).
* Runs the franchise gate before any name or email lookup. A confirmed franchise
  is saved on `franchise_brands` and is never sent to Smartlead.
* Runs the owner-name waterfall. Paid finders (Anymail, FullEnrich, Prospeo) run
  only when the first and last name are confirmed by two or more sources.
  `finder_override: true` is the explicit exception and still requires both names.
* Keeps verified work emails, confirmed-owner freemail, and confirmed-owner
  catch-all addresses on the business domain. Role inboxes stay rejected.
* Queues usable leads for Smartlead. Nothing is sent until live mode is on.

## Deployment

Apply this in the Supabase SQL editor before the new code serves traffic. It is
safe to run more than once, and it creates `genesis_intake` when
`20260917115046_genesis_intake.sql` was never applied:

`supabase/migrations/20261211190000_genesis_smartlead_bridge.sql`

`genesis_leads`, `pipeline_prospects`, and `franchise_brands` must already exist
(migrations `029_pipeline.sql`, `20261022170000_genesis_leads.sql`, and
`20261022220000_franchise_brands.sql`).

Set these Vercel environment variables on the production project:

| Variable | Required for | Notes |
| --- | --- | --- |
| `GENESIS_INTAKE_API_KEY` | Agent intake | Random token, at least 32 bytes. Share only this with sourcing agents. The intake cron returns 200 and skips the queue when it is missing. |
| `CRON_SECRET` | Intake cron | Vercel sends it as a bearer token. When it is missing the cron returns 200 and does no work, so an unconfigured project does not fail every minute. |
| `SMARTLEAD_API_KEY` | Live Smartlead loads | Used by the bridge and by the older manual outreach route. |
| `GENESIS_SMARTLEAD_CAMPAIGN_ID` | Live Smartlead loads | Campaign that contains the approved 3-step sequence. The bridge never falls back to `SMARTLEAD_CAMPAIGN_ID`. |
| `GENESIS_SMARTLEAD_LIVE` | Turning sends on | Must be the literal `true`. Until then the cron and the push endpoint do not call Smartlead. |
| `SMARTLEAD_WEBHOOK_SECRET` | Reply webhook | `POST /api/webhooks/pipeline-reply` checks `x-smartlead-signature` or `Authorization` against this value when it is set. |
| `SLACK_WEBHOOK_URL` | Reply alerts | Incoming `INTERESTED` and `QUESTION` replies are posted here. Replies are still saved when it is empty. |
| `PROSPEO_API_KEY` | Paid email finder | Last finder in the owner-name waterfall. Skipped when the key is empty, and never called unless the owner first and last name are confirmed by two sources or `finder_override` is true. |
| `ENROW_API_KEY` | Paid email finder | Runs after Anymail Finder and before FullEnrich, only when Anymail returned no usable email. Skipped with no error when the key is empty. |

Also keep the existing enrichment credentials (`MILLIONVERIFIER_API_KEY`,
`ANTHROPIC_API_KEY`, `ANYMAIL_FINDER_API_KEY`, `ENROW_API_KEY`, `FULLENRICH_API_KEY`, `SERP_API_KEY`).
`SMARTLEAD_CAMPAIGN_ID` remains the
older manual pipeline campaign. Do not point `GENESIS_SMARTLEAD_CAMPAIGN_ID` at
that campaign unless that campaign has the approved `halloway.co/franchiseyourbusiness`
sequence rather than the white-paper copy.

The intake cron is `GET /api/cron/genesis-intake` every minute. Previews do not
process the queue. After a lead is usable, the same cron loads it only when
`GENESIS_SMARTLEAD_LIVE=true`.

Dry-run the bridge before that, with a signed-in pipeline user or `CRON_SECRET`:

`POST /api/genesis/smartlead` with `{ "dry_run": true }`

The response lists who would be loaded and includes the approved sequence. It
does not call Smartlead. To write that sequence onto the campaign once, post
`{ "dry_run": false, "sync_sequence": true }` after live mode is on. Later loads
only add leads. A failed or ambiguous Smartlead response sets
`smartlead_status` to `outreach_needs_review` and is not retried until
`retry_held` is true. `smartlead_loaded_at` and `smartlead_campaign_id` are
written only after Smartlead accepts the lead.

The API fails closed until its token is configured. Its status endpoint requires
the same bearer token. The form uses the existing active-member and Genesis-page
permission checks; the API token is never returned to the browser.

## Reliability and review

POST returns 202 after the database saves the receipt. It requires an
`Idempotency-Key`; identical retries return the same receipt, changed data returns
409. Each cron tick claims at most three stage jobs using a conditional database
update. Results are checkpointed between verify/discover/enrich/save. Claims older
than ten minutes are recoverable; three failed attempts hold the receipt for a
manual retry. Saving uses the receipt UUID as the prospect UUID, preventing a
second prospect on retry. GET reports queue progress and final outcome.

Do not interpret 202 as verified or loaded. Never automatically retry an ambiguous
campaign load: check Smartlead first. The campaign-loading database claim prevents
double clicks from sending a lead twice. Failed or uncertain campaign requests need
manual reconciliation. Corrected contact details use a new submission key.

Intake website crawling pins requests to public IPv4 DNS answers and rechecks each
redirect. Private IPs, credentials, custom ports, IPv6 URLs, and excessive redirects
are rejected. Sites available only over IPv6 may rely on the search discovery fallback.

## Withdraw a submitted lead

`POST /api/genesis/intake` with `{ "action": "withdraw", ... }` or `DELETE` with the same JSON body pulls one RADAR lead back. It uses the same bearer token. It does not require an Idempotency-Key, does not send email, and does not start enrichment.

The body needs `registry_id` or `submission_id`, a `reason` of 10–500 characters, a `reason_code` (`rescored_low_priority`, `already_franchising`, `not_a_fit`, `bad_data`, `owner_asked_no_contact`, `duplicate`, `steve_request`, `other`), and a lowercase `withdrawn_by`. The owning agent can withdraw its own lead. `withdrawn_by: "donna"` can withdraw any lead. `to_watch` defaults to true and sets registry status `withdrawn`; `false` sets `disqualified`.

The call marks the intake job `failed` with `last_error` `withdrawn: <reason_code>` and sets `withdrawn`. The worker checks that flag before Anymail, Enrow, FullEnrich, Prospeo, and MillionVerifier. A loaded hold-campaign lead is paused (or deleted if pause is refused). A lead still `loading` returns `retry_later`: paid steps are already stopped, and the registry is left unchanged so the caller can remove the lead once the load finishes. If Smartlead cannot be reached the registry is still updated and the result is `partial` with `smartlead: "unconfirmed"`. Contacted and approved leads return `blocked_needs_steve` and are not changed. A second call returns `already_withdrawn`. Owner, opener, and dedupe lock columns are left in place.

Apply `supabase/migrations/20261215140000_genesis_intake_withdrawn.sql` before the worker runs this path. The cron skips the new column check if that migration is not installed yet.

## Local verification

`node --test tests/genesisIntake.test.mjs` exercises routing, validation, auth,
receipts, stage claims, retries, and persistence using synthetic data and mocked
vendors. `npm run build` checks Next.js compilation. These checks do not send email.
