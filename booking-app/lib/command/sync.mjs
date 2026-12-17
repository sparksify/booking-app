/**
 * Replace the command center tables with one full snapshot.
 * Upsert first, then delete rows the snapshot no longer contains.
 * An empty snapshot is rejected by normalizeSnapshot before this runs.
 */

const CHUNK = 200;

function chunks(rows) {
  const out = [];
  for (let i = 0; i < rows.length; i += CHUNK) out.push(rows.slice(i, i + CHUNK));
  return out;
}

async function upsert(db, table, rows, onConflict) {
  for (const part of chunks(rows)) {
    const { error } = await db.from(table).upsert(part, { onConflict });
    if (error) throw error;
  }
}

async function deleteMissing(db, table, keepIds) {
  const { data, error } = await db.from(table).select('id');
  if (error) throw error;
  const keep = new Set(keepIds);
  const extra = (data || []).map(row => row.id).filter(id => !keep.has(id));
  for (const part of chunks(extra)) {
    const { error: del } = await db.from(table).delete().in('id', part);
    if (del) throw del;
  }
}

async function deleteMissingAssignments(db, keep) {
  const { data, error } = await db.from('cc_project_agents').select('project_id,agent_id');
  if (error) throw error;
  const keepSet = new Set(keep.map(row => `${row.projectId}:${row.agentId}`));
  for (const row of data || []) {
    if (keepSet.has(`${row.project_id}:${row.agent_id}`)) continue;
    const { error: del } = await db.from('cc_project_agents').delete().eq('project_id', row.project_id).eq('agent_id', row.agent_id);
    if (del) throw del;
  }
}

export async function applySnapshot(db, snapshot) {
  await upsert(db, 'cc_agents', snapshot.agents.map(agent => ({
    id: agent.id,
    name: agent.name,
    role: agent.role,
    current_work: agent.currentWork,
    last_active_at: agent.lastActiveAt,
  })), 'id');

  await upsert(db, 'cc_projects', snapshot.projects.map(project => ({
    id: project.id,
    name: project.name,
    summary: project.summary,
    goal: project.goal,
    status: project.status,
    owner_agent_id: project.ownerAgentId,
    next_milestone: project.nextMilestone,
    next_due_at: project.nextDueAt,
    blocked: project.blocked,
    blocked_reason: project.blockedReason,
    sort_order: project.sortOrder,
  })), 'id');

  if (snapshot.assignments.length) {
    await upsert(db, 'cc_project_agents', snapshot.assignments.map(link => ({
      project_id: link.projectId,
      agent_id: link.agentId,
      role_on_project: link.roleOnProject,
    })), 'project_id,agent_id');
  }

  if (snapshot.items.length) {
    await upsert(db, 'cc_items', snapshot.items.map(item => ({
      id: item.id,
      project_id: item.projectId,
      ask: item.ask,
      recommendation: item.recommendation,
      status: item.status,
      raised_at: item.raisedAt,
      href: item.href,
      answer: item.answer,
    })), 'id');
  }

  if (snapshot.activity.length) {
    await upsert(db, 'cc_activity', snapshot.activity.map(entry => ({
      id: entry.id,
      project_id: entry.projectId,
      agent_id: entry.agentId,
      kind: entry.kind,
      title: entry.title,
      detail: entry.detail,
      href: entry.href,
      occurred_at: entry.occurredAt,
    })), 'id');
  }

  if (snapshot.documents.length) {
    await upsert(db, 'cc_documents', snapshot.documents.map(doc => ({
      id: doc.id,
      project_id: doc.projectId,
      title: doc.title,
      doc_type: doc.type,
      href: doc.href,
      doc_date: doc.docDate,
    })), 'id');
  }

  await deleteMissing(db, 'cc_documents', snapshot.documents.map(doc => doc.id));
  await deleteMissing(db, 'cc_activity', snapshot.activity.map(entry => entry.id));
  await deleteMissing(db, 'cc_items', snapshot.items.map(item => item.id));
  await deleteMissingAssignments(db, snapshot.assignments);
  await deleteMissing(db, 'cc_projects', snapshot.projects.map(project => project.id));
  await deleteMissing(db, 'cc_agents', snapshot.agents.map(agent => agent.id));

  return {
    projects: snapshot.projects.length,
    agents: snapshot.agents.length,
    assignments: snapshot.assignments.length,
    items: snapshot.items.length,
    activity: snapshot.activity.length,
    documents: snapshot.documents.length,
  };
}
