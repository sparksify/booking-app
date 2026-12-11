-- Central Genesis intake plus the Smartlead bridge.
-- Safe to run more than once. Creates genesis_intake when the earlier
-- migration was never applied, then adds the columns the bridge records.

CREATE TABLE IF NOT EXISTS public.genesis_intake (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_key text NOT NULL UNIQUE,
  payload_hash text NOT NULL,
  payload jsonb NOT NULL,
  result jsonb,
  stage text NOT NULL CHECK (stage IN ('verify', 'discover', 'enrich', 'save', 'genesis')),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'complete', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS genesis_intake_queue ON public.genesis_intake (status, updated_at);

ALTER TABLE public.genesis_intake ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.genesis_intake FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.genesis_intake TO service_role;
COMMENT ON TABLE public.genesis_intake IS 'Server-only intake receipts and resumable Genesis processing queue.';

ALTER TABLE public.genesis_leads
  ADD COLUMN IF NOT EXISTS state TEXT,
  ADD COLUMN IF NOT EXISTS source_agent TEXT,
  ADD COLUMN IF NOT EXISTS smartlead_status TEXT,
  ADD COLUMN IF NOT EXISTS smartlead_campaign_id TEXT,
  ADD COLUMN IF NOT EXISTS smartlead_loaded_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS genesis_leads_smartlead_pending_idx
  ON public.genesis_leads (updated_at DESC)
  WHERE smartlead_loaded_at IS NULL AND email IS NOT NULL AND dry_run = FALSE;

CREATE INDEX IF NOT EXISTS genesis_leads_email_lower_idx
  ON public.genesis_leads (lower(email))
  WHERE email IS NOT NULL;

CREATE INDEX IF NOT EXISTS pipeline_prospects_domain_lower_idx
  ON public.pipeline_prospects (lower(domain))
  WHERE domain IS NOT NULL AND domain <> '';

COMMENT ON COLUMN public.genesis_leads.smartlead_loaded_at IS 'Set only after Smartlead accepts the lead. Empty means it has not been loaded.';
COMMENT ON COLUMN public.genesis_leads.smartlead_campaign_id IS 'GENESIS_SMARTLEAD_CAMPAIGN_ID used for the load. Never the legacy SMARTLEAD_CAMPAIGN_ID.';
COMMENT ON COLUMN public.genesis_leads.smartlead_status IS 'loaded, loading, or outreach_needs_review. Null means not sent.';

-- Confirmed franchises already live in franchise_brands. This view is the
-- dedupe surface agents were told to call pipeline_franchises. Overridden
-- brands are independent again and are not listed.
CREATE OR REPLACE VIEW public.pipeline_franchises
WITH (security_invoker = true) AS
SELECT
  id,
  brand,
  brand AS brand_name,
  brand_key,
  domain,
  city,
  city_key,
  evidence_url,
  evidence_kind,
  evidence_detail,
  confidence,
  source,
  external_id,
  found_at,
  override_reason,
  overridden_at,
  created_at,
  updated_at
FROM public.franchise_brands
WHERE overridden_at IS NULL
  AND override_reason IS NULL;

COMMENT ON VIEW public.pipeline_franchises IS 'Confirmed franchises Genesis must not email. The franchise gate writes franchise_brands; this view is the dedupe name.';

REVOKE ALL ON public.pipeline_franchises FROM anon, authenticated;
GRANT SELECT ON public.pipeline_franchises TO service_role;
