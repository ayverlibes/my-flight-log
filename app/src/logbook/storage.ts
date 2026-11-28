import type { AirportMap, CsvRow } from './types';

/**
 * Flights added in the app live in this browser's localStorage (the site is static, so there is
 * no server to send them to). The airports they use are stored alongside, so the big airport list
 * doesn't have to load on every visit.
 */
const KEY = 'my-flight-log:imported:v1';

export interface ImportedData {
  rows: CsvRow[];
  airports: AirportMap;
}

export function loadImported(): ImportedData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { rows: [], airports: {} };
    const data = JSON.parse(raw) as ImportedData;
    return { rows: Array.isArray(data.rows) ? data.rows : [], airports: data.airports ?? {} };
  } catch {
    return { rows: [], airports: {} };
  }
}

/** Returns false if the browser refused to save (private mode, storage full). */
export function saveImported(data: ImportedData): boolean {
  try {
    if (!data.rows.length) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}
