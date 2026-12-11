export { formatTime, formatDelta } from './lib.js';
export const pilotKey = (r) => (r.userId != null ? `u${r.userId}` : `n${String(r.pilot || r.name).toLowerCase()}`);
/** Map from pilot key to slug, built from pilots.json. */
export const slugMap = (pilots) => new Map((pilots || []).map((p) => [p.key, p.slug]));
export const slugOf = (row, map) => map?.get(pilotKey(row));
