// @ts-check
import { mockSource } from './mock.mjs';

/** @typedef {import('./types').KansoDataSource} KansoDataSource */

/**
 * Register a source here to make it selectable with KANSO_DATA_SOURCE.
 * A Supabase-backed source returns the shapes in ./types and nothing else changes.
 * @type {Record<string, KansoDataSource>}
 */
const SOURCES = {
  mock: mockSource,
};

/** @returns {KansoDataSource} */
export function getDataSource(name = process.env.KANSO_DATA_SOURCE || 'mock') {
  const source = SOURCES[name];
  if (!source) throw new Error(`Unknown KANSO_DATA_SOURCE "${name}". Known: ${Object.keys(SOURCES).join(', ')}`);
  return source;
}
