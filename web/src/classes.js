// Quad classes. VelociDrone groups its quads into numbered classes; a leaderboard or race
// is either "Open class" (any quad) or limited to one class.
import { useSite } from './lib.js';

export const OPEN = 'open';
export const classTitle = (id) => (!id || id === OPEN ? 'Open class' : /^\d+$/.test(String(id)) ? `Class ${id}` : String(id));

/** Every class with its quads, from VelociDrone's quad list (kept by the update job). */
export function useClasses() {
  const cat = useSite('vd-catalog');
  const models = cat.data?.models || [];
  const byClass = new Map();
  for (const m of models) {
    if (m.quadClass == null) continue;
    const k = String(m.quadClass);
    if (!byClass.has(k)) byClass.set(k, []);
    byClass.get(k).push(m.name);
  }
  const classes = [...byClass].map(([id, quads]) => ({ id, title: classTitle(id), quads: quads.sort((a, b) => a.localeCompare(b)) }))
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
  return { loading: cat.loading, classes, quadsOf: (id) => byClass.get(String(id)) || [] };
}

/** A leaderboard track's class id from the leaderboard summary (older summaries only have the label). */
export const trackClassId = (t) => t?.quadClassId ?? (t?.quadClass ? (String(t.quadClass).match(/^Class (\S+)/)?.[1] ?? t.quadClass) : null);

/**
 * The class a race is flown in: the race's own setting, or (races made before the setting
 * existed) the class of its leaderboard track. null = Open class.
 */
export function raceClassId(event, metaTracks = []) {
  const c = event?.settings?.quadClass;
  if (c) return c === OPEN ? null : String(c);
  const t = metaTracks.find((x) => String(x.id) === String(event?.trackId));
  return trackClassId(t);
}
