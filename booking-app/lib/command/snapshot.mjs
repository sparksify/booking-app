/**
 * Command Center snapshot contract.
 * CamelCase or snake_case keys are accepted. See docs/command-center-sync.md.
 */

const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const STATUSES = new Set(['on_track', 'watch', 'paused', 'done']);
const ITEM_STATUSES = new Set(['open', 'answered']);
const KINDS = new Set(['update', 'deliverable', 'decision']);
const LIMITS = { projects: 80, agents: 200, assignments: 800, items: 400, activity: 1000, documents: 800 };
const RETIRED = /^(wendbury|franchise deal flow|fdf|deal flow)$/i;

export const STATUS_LABEL = {
  on_track: 'On track',
  watch: 'Needs a look',
  paused: 'Paused',
  done: 'Done',
};

const TYPE_LABEL = {
  brief: 'Brief',
  draft: 'Draft',
  deck: 'Deck',
  sheet: 'Sheet',
  memo: 'Memo',
  spec: 'Spec',
  note: 'Note',
};

function text(value, max) {
  if (value == null) return '';
  return String(value).replace(/\s+/g, ' ').trim().slice(0, max);
}

function pick(row, ...keys) {
  for (const key of keys) {
    if (row[key] != null && row[key] !== '') return row[key];
  }
  return undefined;
}

function arrayOf(value) {
  return Array.isArray(value) ? value : null;
}

function boolish(value) {
  if (value == null || value === '') return { value: null };
  if (value === true || value === false) return { value };
  if (value === 'true' || value === 1 || value === '1') return { value: true };
  if (value === 'false' || value === 0 || value === '0') return { value: false };
  return { error: true };
}

function isoOrEmpty(value) {
  if (value == null || value === '') return { value: null };
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { error: true };
  return { value: date.toISOString() };
}

function dayOrEmpty(value) {
  if (value == null || value === '') return { value: null };
  const match = String(value).trim().match(/^(\d{4}-\d{2}-\d{2})/);
  if (!match) return { error: true };
  const [year, month, day] = match[1].split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return { error: true };
  return { value: match[1] };
}

/** http(s) URL or a same-app path. Anything else is dropped. */
export function safeLink(value) {
  const raw = text(value, 2000);
  if (!raw) return '';
  if (raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\')) return raw;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return url.href;
  } catch {
    return '';
  }
}

function retired(id, name) {
  return RETIRED.test(name) || RETIRED.test(String(id).replace(/-/g, ' '));
}

function fail(error) {
  return { ok: false, error };
}

function takeList(input, key, strict) {
  const value = input[key];
  if (value == null) return strict ? { error: `Snapshot needs a "${key}" array.` } : { value: [] };
  if (!arrayOf(value)) return { error: `"${key}" must be an array.` };
  if (value.length > LIMITS[key]) return { error: `"${key}" has too many rows.` };
  return { value };
}

function normalizeProject(row, index) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return { error: `Project ${index + 1} must be an object.` };
  const id = text(pick(row, 'id', 'slug'), 64).toLowerCase();
  if (!ID.test(id)) return { error: `Project ${index + 1} needs a lowercase slug id.` };
  const name = text(pick(row, 'name', 'title'), 80);
  if (!name) return { error: `Project "${id}" needs a name.` };
  if (retired(id, name)) return { error: `Project "${id}" is not on this dashboard.` };
  const statusRaw = text(pick(row, 'status'), 40).toLowerCase().replace(/[\s-]+/g, '_');
  let status = STATUSES.has(statusRaw) ? statusRaw : '';
  const flagged = statusRaw === 'blocked';
  if (!status && flagged) status = 'watch';
  if (!status) return { error: `Project "${id}" has an unknown status. Use on_track, watch, paused, or done.` };
  const blocked = boolish(pick(row, 'blocked', 'is_blocked', 'isBlocked'));
  if (blocked.error) return { error: `Project "${id}" has a blocked value that is not true or false.` };
  const owner = text(pick(row, 'ownerAgentId', 'owner_agent_id'), 64).toLowerCase();
  if (owner && !ID.test(owner)) return { error: `Project "${id}" has an invalid owner agent id.` };
  const due = isoOrEmpty(pick(row, 'nextDueAt', 'next_due_at'));
  if (due.error) return { error: `Project "${id}" has a next due date that is not a date.` };
  const sort = pick(row, 'sortOrder', 'sort_order');
  let sortOrder = 0;
  if (sort != null && sort !== '') {
    const parsed = Number(sort);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 10000) return { error: `Project "${id}" has an invalid sort order.` };
    sortOrder = parsed;
  }
  return {
    value: {
      id,
      name,
      summary: text(pick(row, 'summary'), 600),
      goal: text(pick(row, 'goal'), 600),
      status,
      ownerAgentId: owner || null,
      nextMilestone: text(pick(row, 'nextMilestone', 'next_milestone'), 160),
      nextDueAt: due.value,
      blocked: blocked.value == null ? flagged : blocked.value,
      blockedReason: text(pick(row, 'blockedReason', 'blocked_reason'), 280),
      sortOrder,
    },
  };
}

function normalizeAgent(row, index) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return { error: `Agent ${index + 1} must be an object.` };
  const id = text(pick(row, 'id', 'slug'), 64).toLowerCase();
  if (!ID.test(id)) return { error: `Agent ${index + 1} needs a lowercase slug id.` };
  const name = text(pick(row, 'name'), 80);
  if (!name) return { error: `Agent "${id}" needs a name.` };
  const role = text(pick(row, 'role'), 80);
  if (!role) return { error: `Agent "${id}" needs a role.` };
  const last = isoOrEmpty(pick(row, 'lastActiveAt', 'last_active_at'));
  if (last.error) return { error: `Agent "${id}" has a last active time that is not a date.` };
  return {
    value: {
      id,
      name,
      role,
      currentWork: text(pick(row, 'currentWork', 'current_work'), 280),
      lastActiveAt: last.value,
    },
  };
}

function normalizeAssignment(row, index) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return { error: `Assignment ${index + 1} must be an object.` };
  const projectId = text(pick(row, 'projectId', 'project_id'), 64).toLowerCase();
  const agentId = text(pick(row, 'agentId', 'agent_id'), 64).toLowerCase();
  if (!ID.test(projectId) || !ID.test(agentId)) return { error: `Assignment ${index + 1} needs a project id and an agent id.` };
  return {
    value: {
      projectId,
      agentId,
      roleOnProject: text(pick(row, 'roleOnProject', 'role_on_project'), 80),
    },
  };
}

function normalizeItem(row, index) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return { error: `Item ${index + 1} must be an object.` };
  const id = text(pick(row, 'id'), 64).toLowerCase();
  if (!ID.test(id)) return { error: `Item ${index + 1} needs a lowercase slug id.` };
  const projectId = text(pick(row, 'projectId', 'project_id'), 64).toLowerCase();
  if (!ID.test(projectId)) return { error: `Item "${id}" needs a project id.` };
  const ask = text(pick(row, 'ask', 'title'), 280);
  if (!ask) return { error: `Item "${id}" needs an ask.` };
  const statusRaw = text(pick(row, 'status') ?? 'open', 40).toLowerCase();
  if (!ITEM_STATUSES.has(statusRaw)) return { error: `Item "${id}" has an unknown status. Use open or answered.` };
  const raised = isoOrEmpty(pick(row, 'raisedAt', 'raised_at'));
  if (raised.error || !raised.value) return { error: `Item "${id}" needs a raised date.` };
  const href = safeLink(pick(row, 'href', 'link', 'url'));
  if (pick(row, 'href', 'link', 'url') && !href) return { error: `Item "${id}" has a link that is not http(s) or an in-app path.` };
  return {
    value: {
      id,
      projectId,
      ask,
      recommendation: text(pick(row, 'recommendation', 'recommended', 'recommendedAnswer', 'recommended_answer'), 600),
      status: statusRaw,
      raisedAt: raised.value,
      href: href || null,
      answer: text(pick(row, 'answer'), 600),
    },
  };
}

function normalizeActivity(row, index) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return { error: `Activity ${index + 1} must be an object.` };
  const id = text(pick(row, 'id'), 64).toLowerCase();
  if (!ID.test(id)) return { error: `Activity ${index + 1} needs a lowercase slug id.` };
  const title = text(pick(row, 'title'), 160);
  if (!title) return { error: `Activity "${id}" needs a title.` };
  const projectId = text(pick(row, 'projectId', 'project_id'), 64).toLowerCase();
  const agentId = text(pick(row, 'agentId', 'agent_id'), 64).toLowerCase();
  if (projectId && !ID.test(projectId)) return { error: `Activity "${id}" has an invalid project id.` };
  if (agentId && !ID.test(agentId)) return { error: `Activity "${id}" has an invalid agent id.` };
  const kindRaw = text(pick(row, 'kind') ?? 'update', 40).toLowerCase();
  if (!KINDS.has(kindRaw)) return { error: `Activity "${id}" has an unknown kind. Use update, deliverable, or decision.` };
  const occurred = isoOrEmpty(pick(row, 'occurredAt', 'occurred_at'));
  if (occurred.error || !occurred.value) return { error: `Activity "${id}" needs an occurred date.` };
  const href = safeLink(pick(row, 'href', 'link', 'url'));
  if (pick(row, 'href', 'link', 'url') && !href) return { error: `Activity "${id}" has a link that is not http(s) or an in-app path.` };
  return {
    value: {
      id,
      projectId: projectId || null,
      agentId: agentId || null,
      kind: kindRaw,
      title,
      detail: text(pick(row, 'detail'), 600),
      href: href || null,
      occurredAt: occurred.value,
    },
  };
}

function normalizeDocument(row, index) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return { error: `Document ${index + 1} must be an object.` };
  const id = text(pick(row, 'id'), 64).toLowerCase();
  if (!ID.test(id)) return { error: `Document ${index + 1} needs a lowercase slug id.` };
  const projectId = text(pick(row, 'projectId', 'project_id'), 64).toLowerCase();
  if (!ID.test(projectId)) return { error: `Document "${id}" needs a project id.` };
  const title = text(pick(row, 'title', 'name'), 160);
  if (!title) return { error: `Document "${id}" needs a title.` };
  const type = text(pick(row, 'type', 'docType', 'doc_type'), 40).toLowerCase().replace(/[\s_]+/g, '-');
  if (!/^[a-z0-9-]{1,40}$/.test(type)) return { error: `Document "${id}" needs a type such as brief, draft, or memo.` };
  const href = safeLink(pick(row, 'href', 'link', 'url'));
  if (!href) return { error: `Document "${id}" needs an http(s) link or an in-app path.` };
  const docDate = dayOrEmpty(pick(row, 'docDate', 'doc_date', 'date'));
  if (docDate.error) return { error: `Document "${id}" has a date that is not YYYY-MM-DD.` };
  return {
    value: {
      id,
      projectId,
      title,
      type,
      href,
      docDate: docDate.value,
    },
  };
}

function collect(list, normalize, label, strict) {
  const values = [];
  const seen = new Set();
  for (let index = 0; index < list.length; index += 1) {
    const parsed = normalize(list[index], index);
    if (parsed.error) {
      if (strict) return parsed;
      continue;
    }
    const key = label === 'assignments' ? `${parsed.value.projectId}:${parsed.value.agentId}` : parsed.value.id;
    if (seen.has(key)) {
      if (strict) return { error: `Duplicate ${label === 'assignments' ? 'assignment' : 'id'} "${key}".` };
      continue;
    }
    seen.add(key);
    values.push(parsed.value);
  }
  return { value: values };
}

/**
 * @param {unknown} input
 * @param {{ strict?: boolean }} [options]
 * Strict mode is the sync contract: a full snapshot with at least one project.
 * Lenient mode drops bad references so a live read can still render.
 */
export function normalizeSnapshot(input, { strict = true } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return fail('Snapshot must be a JSON object.');
  const lists = {};
  for (const key of Object.keys(LIMITS)) {
    const taken = takeList(input, key, strict);
    if (taken.error) return fail(taken.error);
    lists[key] = taken.value;
  }
  if (strict && lists.projects.length === 0) return fail('Snapshot needs at least one project.');

  const projects = collect(lists.projects, normalizeProject, 'projects', strict);
  if (projects.error) return fail(projects.error);
  const agents = collect(lists.agents, normalizeAgent, 'agents', strict);
  if (agents.error) return fail(agents.error);
  const assignments = collect(lists.assignments, normalizeAssignment, 'assignments', strict);
  if (assignments.error) return fail(assignments.error);
  const items = collect(lists.items, normalizeItem, 'items', strict);
  if (items.error) return fail(items.error);
  const activity = collect(lists.activity, normalizeActivity, 'activity', strict);
  if (activity.error) return fail(activity.error);
  const documents = collect(lists.documents, normalizeDocument, 'documents', strict);
  if (documents.error) return fail(documents.error);

  const projectIds = new Set(projects.value.map(project => project.id));
  const agentIds = new Set(agents.value.map(agent => agent.id));
  const keep = (row, field, ids, message) => {
    if (!row[field]) return true;
    if (ids.has(row[field])) return true;
    return strict ? message : false;
  };

  const nextProjects = [];
  for (const project of projects.value) {
    const ok = keep(project, 'ownerAgentId', agentIds, `Project "${project.id}" names an owner who is not in agents.`);
    if (ok === true) nextProjects.push(project);
    else if (typeof ok === 'string') return fail(ok);
    else nextProjects.push({ ...project, ownerAgentId: null });
  }

  const nextAssignments = [];
  for (const link of assignments.value) {
    if (!projectIds.has(link.projectId) || !agentIds.has(link.agentId)) {
      if (strict) return fail(`Assignment ${link.projectId}/${link.agentId} points at a project or agent that is not in the snapshot.`);
      continue;
    }
    nextAssignments.push(link);
  }

  const nextItems = [];
  for (const item of items.value) {
    if (!projectIds.has(item.projectId)) {
      if (strict) return fail(`Item "${item.id}" points at a project that is not in the snapshot.`);
      continue;
    }
    nextItems.push(item);
  }

  const nextActivity = [];
  for (const entry of activity.value) {
    if (entry.projectId && !projectIds.has(entry.projectId)) {
      if (strict) return fail(`Activity "${entry.id}" points at a project that is not in the snapshot.`);
      continue;
    }
    if (entry.agentId && !agentIds.has(entry.agentId)) {
      if (strict) return fail(`Activity "${entry.id}" points at an agent that is not in the snapshot.`);
      continue;
    }
    nextActivity.push(entry);
  }

  const nextDocuments = [];
  for (const doc of documents.value) {
    if (!projectIds.has(doc.projectId)) {
      if (strict) return fail(`Document "${doc.id}" points at a project that is not in the snapshot.`);
      continue;
    }
    nextDocuments.push(doc);
  }

  return {
    ok: true,
    value: {
      projects: nextProjects,
      agents: agents.value,
      assignments: nextAssignments,
      items: nextItems,
      activity: nextActivity,
      documents: nextDocuments,
    },
  };
}

function typeLabel(type) {
  if (TYPE_LABEL[type]) return TYPE_LABEL[type];
  return type.split('-').filter(Boolean).map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
}

/** Join the normalized snapshot into the shape the screens render. */
export function presentSnapshot(snapshot, { sample, generatedAt }) {
  const agentsById = new Map(snapshot.agents.map(agent => [agent.id, agent]));
  const projectsById = new Map(snapshot.projects.map(project => [project.id, project]));
  const linksByProject = new Map();
  const projectIdsByAgent = new Map();
  for (const link of snapshot.assignments) {
    if (!linksByProject.has(link.projectId)) linksByProject.set(link.projectId, []);
    linksByProject.get(link.projectId).push(link);
    if (!projectIdsByAgent.has(link.agentId)) projectIdsByAgent.set(link.agentId, []);
    projectIdsByAgent.get(link.agentId).push(link.projectId);
  }

  const projects = [...snapshot.projects]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
    .map(project => {
      const owner = project.ownerAgentId ? agentsById.get(project.ownerAgentId) : null;
      const agents = (linksByProject.get(project.id) || [])
        .map(link => {
          const agent = agentsById.get(link.agentId);
          if (!agent) return null;
          return {
            id: agent.id,
            name: agent.name,
            role: agent.role,
            roleOnProject: link.roleOnProject || agent.role,
            currentWork: agent.currentWork,
            lastActiveAt: agent.lastActiveAt,
          };
        })
        .filter(Boolean)
        .sort((a, b) => a.name.localeCompare(b.name));
      return {
        id: project.id,
        name: project.name,
        summary: project.summary,
        goal: project.goal,
        status: project.status,
        statusLabel: STATUS_LABEL[project.status] || project.status,
        ownerAgentId: owner ? owner.id : null,
        ownerName: owner ? owner.name : null,
        nextMilestone: project.nextMilestone,
        nextDueAt: project.nextDueAt,
        blocked: project.blocked,
        blockedReason: project.blockedReason,
        agents,
      };
    });

  const agents = [...snapshot.agents]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(agent => ({
      id: agent.id,
      name: agent.name,
      role: agent.role,
      currentWork: agent.currentWork,
      lastActiveAt: agent.lastActiveAt,
      projects: (projectIdsByAgent.get(agent.id) || [])
        .map(id => projectsById.get(id))
        .filter(Boolean)
        .map(project => ({ id: project.id, name: project.name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    }));

  const items = [...snapshot.items]
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
      return new Date(b.raisedAt).getTime() - new Date(a.raisedAt).getTime();
    })
    .map(item => ({
      id: item.id,
      projectId: item.projectId,
      projectName: projectsById.get(item.projectId)?.name || item.projectId,
      ask: item.ask,
      recommendation: item.recommendation,
      status: item.status,
      raisedAt: item.raisedAt,
      href: item.href,
      answer: item.answer,
    }));

  const activity = [...snapshot.activity]
    .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
    .map(entry => ({
      id: entry.id,
      projectId: entry.projectId,
      projectName: entry.projectId ? (projectsById.get(entry.projectId)?.name || '') : '',
      agentId: entry.agentId,
      agentName: entry.agentId ? (agentsById.get(entry.agentId)?.name || '') : '',
      kind: entry.kind,
      title: entry.title,
      detail: entry.detail,
      href: entry.href,
      occurredAt: entry.occurredAt,
    }));

  const documents = [...snapshot.documents]
    .sort((a, b) => String(b.docDate || '').localeCompare(String(a.docDate || '')))
    .map(doc => ({
      id: doc.id,
      projectId: doc.projectId,
      projectName: projectsById.get(doc.projectId)?.name || doc.projectId,
      title: doc.title,
      type: doc.type,
      typeLabel: typeLabel(doc.type),
      href: doc.href,
      docDate: doc.docDate,
    }));

  return { sample: Boolean(sample), generatedAt, projects, agents, items, activity, documents };
}
