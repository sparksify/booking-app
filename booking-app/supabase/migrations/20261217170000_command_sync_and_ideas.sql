-- A single service-role RPC owns the entire board replacement. Never touch the vault.
CREATE FUNCTION public.cc_sync_snapshot(p_board jsonb, p_preview boolean, p_confirmation text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog
AS $$
DECLARE
  section_name text;
  removed jsonb := '{}'::jsonb;
  counts jsonb := '{}'::jsonb;
  revision jsonb;
  fingerprint text;
BEGIN
  FOREACH section_name IN ARRAY ARRAY['projects','agents','assignments','items','activity','documents'] LOOP
    IF jsonb_typeof(p_board -> section_name) IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Missing or malformed % array', section_name;
    END IF;
    counts := counts || jsonb_build_object(section_name, jsonb_array_length(p_board -> section_name));
  END LOOP;
  IF jsonb_array_length(p_board -> 'projects') = 0 THEN
    RAISE EXCEPTION 'At least one project is required';
  END IF;

  -- Keep readers available and serialize writers before computing the deletion plan.
  LOCK TABLE public.cc_agents, public.cc_projects, public.cc_project_agents,
    public.cc_items, public.cc_activity, public.cc_documents IN SHARE ROW EXCLUSIVE MODE;

  WITH current_keys(section, key, stamp) AS (
    SELECT 'agents', id, updated_at FROM public.cc_agents
    UNION ALL
    SELECT 'projects', id, updated_at FROM public.cc_projects
    UNION ALL
    SELECT 'assignments', project_id || ':' || agent_id, updated_at FROM public.cc_project_agents
    UNION ALL
    SELECT 'items', id, updated_at FROM public.cc_items
    UNION ALL
    SELECT 'activity', id, updated_at FROM public.cc_activity
    UNION ALL
    SELECT 'documents', id, updated_at FROM public.cc_documents
  ), incoming AS (
    SELECT b.key AS section, CASE WHEN b.key = 'assignments'
      THEN (r->>'project_id') || ':' || (r->>'agent_id') ELSE r->>'id' END AS key
    FROM jsonb_each(p_board) b CROSS JOIN LATERAL jsonb_array_elements(b.value) r
  ), diff AS (
    SELECT c.section, jsonb_agg(c.key ORDER BY c.key) AS ids
    FROM current_keys c LEFT JOIN incoming i USING (section, key)
    WHERE i.key IS NULL GROUP BY c.section
  )
  SELECT coalesce((SELECT jsonb_object_agg(section, ids) FROM diff), '{}'::jsonb),
         (SELECT jsonb_agg(jsonb_build_array(section, key, stamp) ORDER BY section, key)
          FROM current_keys)
    INTO removed, revision;

  fingerprint := encode(sha256(convert_to(jsonb_build_array(revision, p_board)::text, 'UTF8')), 'hex');
  IF p_preview IS NOT FALSE OR
     ((removed <> '{}'::jsonb OR p_confirmation IS NOT NULL) AND p_confirmation IS DISTINCT FROM fingerprint) THEN
    RETURN jsonb_build_object('applied', false, 'counts', counts, 'deletions', removed,
                              'confirmation', fingerprint);
  END IF;

  INSERT INTO public.cc_agents (id, name, role, current_work, last_active_at)
  SELECT id, name, role, current_work, last_active_at
    FROM jsonb_populate_recordset(NULL::public.cc_agents, p_board -> 'agents')
  ON CONFLICT (id) DO UPDATE SET
    name = excluded.name,
    role = excluded.role,
    current_work = excluded.current_work,
    last_active_at = excluded.last_active_at;

  INSERT INTO public.cc_projects (id, name, summary, goal, status, owner_agent_id, next_milestone, next_due_at, blocked, blocked_reason, sort_order)
  SELECT id, name, summary, goal, status, owner_agent_id, next_milestone, next_due_at, blocked, blocked_reason, sort_order
    FROM jsonb_populate_recordset(NULL::public.cc_projects, p_board -> 'projects')
  ON CONFLICT (id) DO UPDATE SET
    name = excluded.name,
    summary = excluded.summary,
    goal = excluded.goal,
    status = excluded.status,
    owner_agent_id = excluded.owner_agent_id,
    next_milestone = excluded.next_milestone,
    next_due_at = excluded.next_due_at,
    blocked = excluded.blocked,
    blocked_reason = excluded.blocked_reason,
    sort_order = excluded.sort_order;

  INSERT INTO public.cc_project_agents (project_id, agent_id, role_on_project)
  SELECT project_id, agent_id, role_on_project
    FROM jsonb_populate_recordset(NULL::public.cc_project_agents, p_board -> 'assignments')
  ON CONFLICT (project_id, agent_id) DO UPDATE SET
    role_on_project = excluded.role_on_project;

  INSERT INTO public.cc_items (id, project_id, ask, recommendation, status, raised_at, href, answer)
  SELECT id, project_id, ask, recommendation, status, raised_at, href, answer
    FROM jsonb_populate_recordset(NULL::public.cc_items, p_board -> 'items')
  ON CONFLICT (id) DO UPDATE SET
    project_id = excluded.project_id,
    ask = excluded.ask,
    recommendation = excluded.recommendation,
    status = excluded.status,
    raised_at = excluded.raised_at,
    href = excluded.href,
    answer = excluded.answer;

  INSERT INTO public.cc_activity (id, project_id, agent_id, kind, title, detail, href, occurred_at)
  SELECT id, project_id, agent_id, kind, title, detail, href, occurred_at
    FROM jsonb_populate_recordset(NULL::public.cc_activity, p_board -> 'activity')
  ON CONFLICT (id) DO UPDATE SET
    project_id = excluded.project_id,
    agent_id = excluded.agent_id,
    kind = excluded.kind,
    title = excluded.title,
    detail = excluded.detail,
    href = excluded.href,
    occurred_at = excluded.occurred_at;

  INSERT INTO public.cc_documents (id, project_id, title, doc_type, href, doc_date)
  SELECT id, project_id, title, doc_type, href, doc_date
    FROM jsonb_populate_recordset(NULL::public.cc_documents, p_board -> 'documents')
  ON CONFLICT (id) DO UPDATE SET
    project_id = excluded.project_id,
    title = excluded.title,
    doc_type = excluded.doc_type,
    href = excluded.href,
    doc_date = excluded.doc_date;

  DELETE FROM public.cc_documents WHERE (removed -> 'documents') ? (id);
  DELETE FROM public.cc_activity WHERE (removed -> 'activity') ? (id);
  DELETE FROM public.cc_items WHERE (removed -> 'items') ? (id);
  DELETE FROM public.cc_project_agents WHERE (removed -> 'assignments') ? (project_id || ':' || agent_id);
  DELETE FROM public.cc_projects WHERE (removed -> 'projects') ? (id);
  DELETE FROM public.cc_agents WHERE (removed -> 'agents') ? (id);

  RETURN jsonb_build_object('applied', true, 'counts', counts, 'deletions', removed);
END;
$$;

REVOKE ALL ON FUNCTION public.cc_sync_snapshot(jsonb, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cc_sync_snapshot(jsonb, boolean, text) TO service_role;

-- Private to each signed-in admin. No project FK or cascade from a board replacement.
CREATE TABLE public.cc_ideas (
  owner_email text NOT NULL,
  id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 12000),
  category text NOT NULL CHECK (char_length(btrim(category)) BETWEEN 1 AND 60),
  source text NOT NULL CHECK (source IN ('idea','video','transcript','observation')),
  status text NOT NULL CHECK (status IN ('Parked','Researching','Promoted')),
  captured_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_email, id)
);
CREATE INDEX cc_ideas_owner_order ON public.cc_ideas (owner_email, captured_at DESC, id DESC);
CREATE TRIGGER cc_ideas_updated BEFORE UPDATE ON public.cc_ideas
  FOR EACH ROW EXECUTE FUNCTION public.cc_set_updated_at();
ALTER TABLE public.cc_ideas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cc_ideas FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON public.cc_ideas TO service_role;
