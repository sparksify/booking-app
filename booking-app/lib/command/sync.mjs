/** The caller has already validated the complete snapshot and its references. */
export async function applySnapshot(db, snapshot, { preview = false, confirmation = null } = {}) {
  // Convert normalized fields once. The database takes its lock before planning any deletes.
  const board = {};
  for (const section of ['agents', 'projects', 'assignments', 'items', 'activity', 'documents']) {
    board[section] = snapshot[section].map(row => Object.fromEntries(
      Object.entries(row).map(([field, value]) => [
        field === 'type' ? 'doc_type' : field.replace(/[A-Z]/g, c => '_' + c.toLowerCase()),
        value,
      ]),
    ));
  }
  const { data, error } = await db.rpc('cc_sync_snapshot', {
    p_board: board, p_preview: preview, p_confirmation: confirmation,
  });
  if (error) throw error;
  if (typeof data?.applied !== 'boolean') throw new Error('Missing sync result');
  return data;
}
