-- Lets a RADAR agent stop a genesis_intake job before the next paid lookup.
-- The worker reads `withdrawn` before Anymail, Enrow, FullEnrich, Prospeo, and
-- MillionVerifier. Status stays inside the existing check constraint (`failed`),
-- and last_error is set to 'withdrawn: <reason_code>'.
--
-- radar_registry has no status check, so the new registry value `withdrawn`
-- needs no change here. Apply this file before the intake worker runs the new
-- code. Do not apply it from an automated deploy.

ALTER TABLE public.genesis_intake
  ADD COLUMN IF NOT EXISTS withdrawn boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.genesis_intake.withdrawn IS
  'True after withdraw_radar_lead. The intake worker must not call a paid enrichment vendor while this is true.';

CREATE INDEX IF NOT EXISTS genesis_intake_open_queue_idx
  ON public.genesis_intake (updated_at)
  WHERE withdrawn = false AND status IN ('queued', 'processing');
