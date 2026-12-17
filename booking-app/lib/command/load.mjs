import { isMissingRelation } from '../pipeline/genesisRoom.mjs';
import { getSupabaseAdmin } from '../supabase.js';
import { viewFromRead } from './view.mjs';

const READS = [
  ['cc_projects', 'id,name,summary,goal,status,owner_agent_id,next_milestone,next_due_at,blocked,blocked_reason,sort_order'],
  ['cc_agents', 'id,name,role,current_work,last_active_at'],
  ['cc_project_agents', 'project_id,agent_id,role_on_project'],
  ['cc_items', 'id,project_id,ask,recommendation,status,raised_at,href,answer'],
  ['cc_activity', 'id,project_id,agent_id,kind,title,detail,href,occurred_at'],
  ['cc_documents', 'id,project_id,title,doc_type,href,doc_date'],
];

function payloadFrom(rows) {
  return {
    projects: (rows.cc_projects || []).map(row => ({
      id: row.id,
      name: row.name,
      summary: row.summary,
      goal: row.goal,
      status: row.status,
      ownerAgentId: row.owner_agent_id,
      nextMilestone: row.next_milestone,
      nextDueAt: row.next_due_at,
      blocked: row.blocked,
      blockedReason: row.blocked_reason,
      sortOrder: row.sort_order,
    })),
    agents: (rows.cc_agents || []).map(row => ({
      id: row.id,
      name: row.name,
      role: row.role,
      currentWork: row.current_work,
      lastActiveAt: row.last_active_at,
    })),
    assignments: (rows.cc_project_agents || []).map(row => ({
      projectId: row.project_id,
      agentId: row.agent_id,
      roleOnProject: row.role_on_project,
    })),
    items: (rows.cc_items || []).map(row => ({
      id: row.id,
      projectId: row.project_id,
      ask: row.ask,
      recommendation: row.recommendation,
      status: row.status,
      raisedAt: row.raised_at,
      href: row.href,
      answer: row.answer,
    })),
    activity: (rows.cc_activity || []).map(row => ({
      id: row.id,
      projectId: row.project_id,
      agentId: row.agent_id,
      kind: row.kind,
      title: row.title,
      detail: row.detail,
      href: row.href,
      occurredAt: row.occurred_at,
    })),
    documents: (rows.cc_documents || []).map(row => ({
      id: row.id,
      projectId: row.project_id,
      title: row.title,
      type: row.doc_type,
      href: row.href,
      docDate: row.doc_date,
    })),
  };
}

async function readTables(db) {
  const results = await Promise.all(READS.map(async ([table, columns]) => {
    const { data, error } = await db.from(table).select(columns);
    return { table, data, error };
  }));
  if (results.some(result => result.error && isMissingRelation(result.error))) return { missing: true };
  const failed = results.find(result => result.error);
  if (failed) {
    console.error('command center', failed.table, failed.error.code || failed.error.message);
    return { missing: true };
  }
  const rows = {};
  for (const result of results) rows[result.table] = result.data || [];
  return { missing: false, payload: payloadFrom(rows) };
}

/** Live snapshot, or labeled sample data when the tables are missing, empty, or unreadable. */
export async function loadCommandCenter(now = new Date()) {
  try {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return viewFromRead({ missing: true }, now);
    return viewFromRead(await readTables(getSupabaseAdmin()), now);
  } catch (error) {
    console.error('command center', error?.code || error?.message);
    return viewFromRead({ missing: true }, now);
  }
}
