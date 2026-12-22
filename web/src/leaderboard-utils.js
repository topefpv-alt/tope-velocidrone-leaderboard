export { formatTime, formatDelta } from './lib.js';
export const pilotKey = (r) => (r.userId != null ? `u${r.userId}` : `n${String(r.pilot || r.name).toLowerCase()}`);
/** Map from pilot key to slug, built from pilots.json. */
export const slugMap = (pilots) => new Map((pilots || []).map((p) => [p.key, p.slug]));
export const slugOf = (row, map) => map?.get(pilotKey(row));

/** Leaderboard tracks newest first (most recently added to the site); tracks without a date keep list order, later ones first. */
export function newestFirst(tracks = []) {
  return tracks.map((t, i) => ({ t, i })).sort((a, b) => String(b.t.addedAt || '').localeCompare(String(a.t.addedAt || '')) || b.i - a.i).map((x) => x.t);
}
