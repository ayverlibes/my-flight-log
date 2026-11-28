import type { AirportMap, CsvRow } from './types';

/**
 * Changes made in the app (flights added, published flights deleted) live in this browser's localStorage (the site is static, so there is
 * no server to send them to). The airports they use are stored alongside, so the big airport list
 * doesn't have to load on every visit.
 */
const KEY = 'my-flight-log:imported:v1';

export interface ImportedData {
  /** flights added on this device */
  rows: CsvRow[];
  airports: AirportMap;
  /** keys (see rowKey) of published flights deleted on this device */
  deleted: string[];
}

export const EMPTY: ImportedData = { rows: [], airports: {}, deleted: [] };

export function loadImported(): ImportedData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const data = JSON.parse(raw) as Partial<ImportedData>;
    return {
      rows: Array.isArray(data.rows) ? data.rows : [],
      airports: data.airports ?? {},
      deleted: Array.isArray(data.deleted) ? data.deleted : [],
    };
  } catch {
    return EMPTY;
  }
}

/** Returns false if the browser refused to save (private mode, storage full). */
export function saveImported(data: ImportedData): boolean {
  try {
    if (!data.rows.length && !data.deleted.length) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}
