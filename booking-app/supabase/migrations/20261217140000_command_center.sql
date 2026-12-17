-- Command Center snapshot tables.
--
-- Donna (the operator) upserts a full snapshot through the service role.
-- Text ids are stable slugs so the same row updates in place.
-- A sync then deletes rows whose ids are absent from that snapshot.
--
-- Same lock as 20261214160000_lock_anon_from_exposed_tables.sql:
-- row level security with no policies, and no privileges for anon or
-- authenticated. The service role keeps select, insert, update, and delete.
-- No seed rows. The app shows sample data until a snapshot arrives.

CREATE OR REPLACE FUNCTION public.cc_set_updated_at()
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

REVOKE ALL ON FUNCTION public.cc_set_updated_at() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cc_set_updated_at() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cc_set_updated_at() TO service_role;

CREATE TABLE public.cc_projects (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  summary text NOT NULL DEFAULT '' CHECK (char_length(summary) <= 600),
  goal text NOT NULL DEFAULT '' CHECK (char_length(goal) <= 600),
  status text NOT NULL CHECK (status IN ('on_track', 'watch', 'paused', 'done')),
  owner_agent_id text,
  next_milestone text NOT NULL DEFAULT '' CHECK (char_length(next_milestone) <= 160),
  next_due_at timestamptz,
  blocked boolean NOT NULL DEFAULT false,
  blocked_reason text NOT NULL DEFAULT '' CHECK (char_length(blocked_reason) <= 280),
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 10000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.cc_projects IS
  'One row per project on Steve''s command center. id is a stable slug. Donna upserts with the service role. status is on_track, watch, paused, or done. blocked is a separate flag.';

CREATE TABLE public.cc_agents (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  role text NOT NULL CHECK (char_length(btrim(role)) BETWEEN 1 AND 80),
  current_work text NOT NULL DEFAULT '' CHECK (char_length(current_work) <= 280),
  last_active_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.cc_agents IS
  'An AI agent on the command center. id is a stable slug. current_work is the one line Steve sees. last_active_at is when that agent last did something.';

CREATE TABLE public.cc_project_agents (
  project_id text NOT NULL REFERENCES public.cc_projects (id) ON DELETE CASCADE,
  agent_id text NOT NULL REFERENCES public.cc_agents (id) ON DELETE CASCADE,
  role_on_project text NOT NULL DEFAULT '' CHECK (char_length(role_on_project) <= 80),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, agent_id)
);

COMMENT ON TABLE public.cc_project_agents IS
  'Which agents are assigned to which project. The pair is the upsert key. role_on_project is optional.';

ALTER TABLE public.cc_projects
  ADD CONSTRAINT cc_projects_owner_agent_fk
  FOREIGN KEY (owner_agent_id) REFERENCES public.cc_agents (id) ON DELETE SET NULL;

CREATE TABLE public.cc_items (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  project_id text NOT NULL REFERENCES public.cc_projects (id) ON DELETE CASCADE,
  ask text NOT NULL CHECK (char_length(btrim(ask)) BETWEEN 1 AND 280),
  recommendation text NOT NULL DEFAULT '' CHECK (char_length(recommendation) <= 600),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'answered')),
  raised_at timestamptz NOT NULL DEFAULT now(),
  href text CHECK (href IS NULL OR char_length(href) <= 2000),
  answer text NOT NULL DEFAULT '' CHECK (char_length(answer) <= 600),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.cc_items IS
  'Decisions waiting on Steve. status is open or answered. recommendation is the suggested answer. href is an optional http(s) link or in-app path.';

CREATE TABLE public.cc_activity (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  project_id text REFERENCES public.cc_projects (id) ON DELETE CASCADE,
  agent_id text REFERENCES public.cc_agents (id) ON DELETE SET NULL,
  kind text NOT NULL DEFAULT 'update' CHECK (kind IN ('update', 'deliverable', 'decision')),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  detail text NOT NULL DEFAULT '' CHECK (char_length(detail) <= 600),
  href text CHECK (href IS NULL OR char_length(href) <= 2000),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.cc_activity IS
  'Recent work and deliverables. kind is update, deliverable, or decision. occurred_at is when it happened.';

CREATE TABLE public.cc_documents (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  project_id text NOT NULL REFERENCES public.cc_projects (id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  doc_type text NOT NULL CHECK (char_length(btrim(doc_type)) BETWEEN 1 AND 40),
  href text NOT NULL CHECK (char_length(btrim(href)) BETWEEN 1 AND 2000),
  doc_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.cc_documents IS
  'A file Steve can open. href is an http(s) URL, usually Google Drive, or an in-app path. doc_type is a short label such as brief, draft, deck, sheet, memo, or spec.';

CREATE INDEX cc_projects_owner_idx ON public.cc_projects (owner_agent_id);
CREATE INDEX cc_projects_sort_idx ON public.cc_projects (sort_order, name);
CREATE INDEX cc_project_agents_agent_idx ON public.cc_project_agents (agent_id);
CREATE INDEX cc_items_project_idx ON public.cc_items (project_id);
CREATE INDEX cc_items_open_raised_idx ON public.cc_items (raised_at DESC) WHERE status = 'open';
CREATE INDEX cc_activity_project_idx ON public.cc_activity (project_id);
CREATE INDEX cc_activity_agent_idx ON public.cc_activity (agent_id);
CREATE INDEX cc_activity_occurred_idx ON public.cc_activity (occurred_at DESC);
CREATE INDEX cc_documents_project_idx ON public.cc_documents (project_id);
CREATE INDEX cc_documents_type_idx ON public.cc_documents (doc_type);

CREATE TRIGGER cc_projects_set_updated_at
  BEFORE INSERT OR UPDATE ON public.cc_projects
  FOR EACH ROW EXECUTE FUNCTION public.cc_set_updated_at();

CREATE TRIGGER cc_agents_set_updated_at
  BEFORE INSERT OR UPDATE ON public.cc_agents
  FOR EACH ROW EXECUTE FUNCTION public.cc_set_updated_at();

CREATE TRIGGER cc_project_agents_set_updated_at
  BEFORE INSERT OR UPDATE ON public.cc_project_agents
  FOR EACH ROW EXECUTE FUNCTION public.cc_set_updated_at();

CREATE TRIGGER cc_items_set_updated_at
  BEFORE INSERT OR UPDATE ON public.cc_items
  FOR EACH ROW EXECUTE FUNCTION public.cc_set_updated_at();

CREATE TRIGGER cc_activity_set_updated_at
  BEFORE INSERT OR UPDATE ON public.cc_activity
  FOR EACH ROW EXECUTE FUNCTION public.cc_set_updated_at();

CREATE TRIGGER cc_documents_set_updated_at
  BEFORE INSERT OR UPDATE ON public.cc_documents
  FOR EACH ROW EXECUTE FUNCTION public.cc_set_updated_at();

ALTER TABLE public.cc_projects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.cc_projects FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cc_projects TO service_role;

ALTER TABLE public.cc_agents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.cc_agents FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cc_agents TO service_role;

ALTER TABLE public.cc_project_agents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.cc_project_agents FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cc_project_agents TO service_role;

ALTER TABLE public.cc_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.cc_items FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cc_items TO service_role;

ALTER TABLE public.cc_activity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.cc_activity FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cc_activity TO service_role;

ALTER TABLE public.cc_documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.cc_documents FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cc_documents TO service_role;
