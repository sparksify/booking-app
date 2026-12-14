-- Lock the 17 public tables that were exposed to the anon key.
--
-- This app never queries these tables from the browser. Dashboard routes,
-- booking availability, and the Facebook ads cron all use the service role
-- (getSupabaseAdmin), which bypasses row level security. pipeline_engine and
-- pipeline_cells are not referenced in this repo; they get the same lock.
--
-- Enabling row level security with no policies denies anon and authenticated.
-- REVOKE removes their table privileges as well. The service role keeps
-- SELECT, INSERT, UPDATE, and DELETE, so existing server calls keep working.
-- No rows are deleted or updated.

-- Closings and follow-ups. Written and read by the dashboard APIs
-- (record-closing, revenue-attribution, schedule-followup).
ALTER TABLE public.closings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.closings FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.closings TO service_role;

ALTER TABLE public.followups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.followups FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.followups TO service_role;

-- Nurture records: client contact details, brand progress, and touchpoints.
-- Read and written by the nurture dashboard APIs and mark-cq-received.
ALTER TABLE public.nurture_clients ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.nurture_clients FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.nurture_clients TO service_role;

ALTER TABLE public.nurture_touchpoints ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.nurture_touchpoints FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.nurture_touchpoints TO service_role;

ALTER TABLE public.nurture_brands ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.nurture_brands FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.nurture_brands TO service_role;

-- Calendar busy-time cache. Read and upserted by the booking availability
-- server (lib/googleCalendar.js) while it builds public slot lists.
ALTER TABLE public.freebusy_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.freebusy_cache FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.freebusy_cache TO service_role;

-- Meeting reassignment for calendars that have no bookings row.
-- Read by the meetings list; written by assign-booking and transfer-bookings.
ALTER TABLE public.meeting_transfers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.meeting_transfers FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.meeting_transfers TO service_role;

-- SMS confirmation results for meetings keyed by a contact id.
-- Read and upserted by check-confirmation.
ALTER TABLE public.confirmation_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.confirmation_cache FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.confirmation_cache TO service_role;

-- Outreach engine settings and work cells. Not queried by this app.
-- Locked the same way so the anon key cannot read or change them.
ALTER TABLE public.pipeline_engine ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.pipeline_engine FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.pipeline_engine TO service_role;

ALTER TABLE public.pipeline_cells ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.pipeline_cells FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.pipeline_cells TO service_role;

-- Facebook ad rules, daily snapshots, and breach flags.
-- The ads cron writes them; the admin ads APIs read and edit them.
ALTER TABLE public.fb_ad_rules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.fb_ad_rules FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.fb_ad_rules TO service_role;

ALTER TABLE public.fb_ad_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.fb_ad_snapshots FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.fb_ad_snapshots TO service_role;

ALTER TABLE public.fb_ad_flags ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.fb_ad_flags FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.fb_ad_flags TO service_role;

-- Ad studio: reference docs, saved ads, briefs, and generated copy.
-- All access is through the ad-studio API routes.
ALTER TABLE public.ad_reference_docs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ad_reference_docs FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ad_reference_docs TO service_role;

ALTER TABLE public.ad_library ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ad_library FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ad_library TO service_role;

ALTER TABLE public.ad_briefs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ad_briefs FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ad_briefs TO service_role;

ALTER TABLE public.ad_generations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ad_generations FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ad_generations TO service_role;
