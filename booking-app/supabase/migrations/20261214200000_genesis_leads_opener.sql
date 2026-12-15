-- RADAR opener captured by the sourcing agent, or extracted later as one line.
-- Nullable so leads found before a quote exists still save.
-- Safe to run more than once.

ALTER TABLE public.genesis_leads
  ADD COLUMN IF NOT EXISTS opener_type TEXT,
  ADD COLUMN IF NOT EXISTS opener_quote TEXT,
  ADD COLUMN IF NOT EXISTS opener_url TEXT,
  ADD COLUMN IF NOT EXISTS opener_date TEXT,
  ADD COLUMN IF NOT EXISTS opener_platform TEXT,
  ADD COLUMN IF NOT EXISTS opener_verified BOOLEAN,
  ADD COLUMN IF NOT EXISTS opener_captured_by TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'genesis_leads_opener_type_check'
      AND conrelid = 'public.genesis_leads'::regclass
  ) THEN
    ALTER TABLE public.genesis_leads
      ADD CONSTRAINT genesis_leads_opener_type_check
      CHECK (opener_type IS NULL OR opener_type IN ('a', 'b', 'c'));
  END IF;
END $$;

COMMENT ON COLUMN public.genesis_leads.opener_type IS 'RADAR opener kind: a customer asking for another city, b a verbatim review, c a concrete expansion or website fact.';
COMMENT ON COLUMN public.genesis_leads.opener_quote IS 'Verbatim RADAR opener text. Empty when no real quote was found.';
COMMENT ON COLUMN public.genesis_leads.opener_url IS 'Page the opener quote was taken from.';
COMMENT ON COLUMN public.genesis_leads.opener_date IS 'When the opener was captured, copied from radar_registry when the lead came from there.';
COMMENT ON COLUMN public.genesis_leads.opener_platform IS 'Where the quote was published, such as Google or Yelp.';
COMMENT ON COLUMN public.genesis_leads.opener_verified IS 'True only when the quote appears verbatim in the fetched text or the sourcing agent already verified it.';
COMMENT ON COLUMN public.genesis_leads.opener_captured_by IS 'Who captured the RADAR opener.';
