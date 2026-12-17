import { buildSampleSnapshot } from './sample.mjs';
import { normalizeSnapshot, presentSnapshot } from './snapshot.mjs';

function sampleView(now) {
  const normalized = normalizeSnapshot(buildSampleSnapshot(now));
  if (!normalized.ok) throw new Error(normalized.error);
  return presentSnapshot(normalized.value, { sample: true, generatedAt: now.toISOString() });
}

/** Sample when the read is missing or empty. Live when it normalizes to at least one project. */
export function viewFromRead(read, now = new Date()) {
  if (!read || read.missing || !read.payload?.projects?.length) return sampleView(now);
  const normalized = normalizeSnapshot(read.payload, { strict: false });
  if (!normalized.ok || normalized.value.projects.length === 0) return sampleView(now);
  return presentSnapshot(normalized.value, { sample: false, generatedAt: now.toISOString() });
}
