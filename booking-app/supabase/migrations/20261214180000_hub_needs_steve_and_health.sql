-- Hub lists Donna keeps for Steve.
--
-- needs_steve: an open decision or action. Donna inserts with the service
-- role. The signed-in Hub marks status open or done.
-- business_health: one row per business. Donna updates status and reason.
-- The Hub only reads it.
--
-- Same lock as 20261214160000_lock_anon_from_exposed_tables.sql:
-- row level security with no policies denies anon and authenticated,
-- and those roles have no table privileges. The service role keeps
-- select, insert, update, and delete. No seed rows.

CREATE TABLE public.needs_steve (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 140),
  detail text NOT NULL CHECK (char_length(btrim(detail)) BETWEEN 1 AND 280),
  business text NOT NULL CHECK (business IN ('radar', 'kanso', 'deal_flow', 'wendbury')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  due_at timestamptz,
  link text CHECK (link IS NULL OR char_length(link) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  done_at timestamptz
);

COMMENT ON TABLE public.needs_steve IS
  'Decisions waiting on Steve. Donna inserts rows with the service role. business is radar, kanso, deal_flow, or wendbury. status is open or done.';

COMMENT ON COLUMN public.needs_steve.detail IS 'One short line of context.';
COMMENT ON COLUMN public.needs_steve.due_at IS 'Optional. Null when there is no due date.';
COMMENT ON COLUMN public.needs_steve.link IS 'Optional http(s) or in-app path. Null when there is no link.';
COMMENT ON COLUMN public.needs_steve.done_at IS 'Set when status becomes done. Null while open.';

CREATE INDEX needs_steve_open_created_idx
  ON public.needs_steve (created_at DESC)
  WHERE status = 'open';

CREATE TABLE public.business_health (
  business text PRIMARY KEY CHECK (business IN ('radar', 'kanso', 'deal_flow', 'wendbury')),
  status text NOT NULL CHECK (status IN ('green', 'yellow', 'red')),
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 280),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.business_health IS
  'One health light per business. Donna upserts with the service role. status is green, yellow, or red. reason is one line. updated_at is the time the Hub shows.';

COMMENT ON COLUMN public.business_health.updated_at IS
  'Stamped on every update. The Hub shows this as the last change.';

CREATE OR REPLACE FUNCTION public.hub_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.hub_set_updated_at() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.hub_set_updated_at() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hub_set_updated_at() TO service_role;

CREATE TRIGGER needs_steve_set_updated_at
  BEFORE UPDATE ON public.needs_steve
  FOR EACH ROW EXECUTE FUNCTION public.hub_set_updated_at();

CREATE TRIGGER business_health_set_updated_at
  BEFORE UPDATE ON public.business_health
  FOR EACH ROW EXECUTE FUNCTION public.hub_set_updated_at();

ALTER TABLE public.needs_steve ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.needs_steve FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.needs_steve TO service_role;

ALTER TABLE public.business_health ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.business_health FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.business_health TO service_role;

REVOKE ALL ON SEQUENCE public.needs_steve_id_seq FROM anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.needs_steve_id_seq TO service_role;
