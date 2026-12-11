import { api } from './api.js';
import { useAsync } from './lib.js';
import { buildEvent, computeRatings } from '../../engine/index.js';

/** Who an event entry is across events: their profile, or a guest by name. */
export const identity = (entry) => (entry.profileId ? `p:${entry.profileId}` : `g:${String(entry.name).toLowerCase()}`);

export function useLeague() {
  return useAsync(async () => {
    const [events, profiles, teams] = await Promise.all([api.events(), api.profiles(), api.teams()]);
    return makeLeague(events, profiles, teams);
  }, []);
}

export function makeLeague(events, profiles, teams) {
  const profileById = new Map(profiles.map((p) => [p.id, p]));
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const built = new Map();
  for (const ev of events) {
    try { built.set(ev.id, buildEvent(ev)); } catch (err) { built.set(ev.id, { error: err, rounds: [], heats: [], standings: [], teams: [] }); }
  }

  // Ratings across every finished heat, oldest event first.
  const heats = [];
  const names = new Map();
  for (const ev of [...events].sort((a, b) => a.startsAt.localeCompare(b.startsAt))) {
    const idOf = new Map(ev.pilots.map((p) => [p.id, identity(p)]));
    ev.pilots.forEach((p) => names.set(identity(p), { name: profileById.get(p.profileId)?.display_name || p.name, profileId: p.profileId }));
    const b = built.get(ev.id);
    for (const h of b.heats || []) {
      const res = ev.results?.[h.id];
      if (res?.entries?.length) heats.push({ at: res.completedAt || ev.startsAt, entries: res.entries.map((e) => ({ ...e, pilotId: idOf.get(e.pilotId) })).filter((e) => e.pilotId) });
    }
  }
  const ratingTable = computeRatings(heats);
  const ratings = [...ratingTable.values()].map((r) => ({ ...r, ...names.get(r.pilotId), profile: profileById.get(names.get(r.pilotId)?.profileId) }))
    .sort((a, b) => b.rating - a.rating);

  // Event wins and podiums per identity.
  const trophies = new Map();
  for (const ev of events) {
    const b = built.get(ev.id);
    if (ev.status !== 'finished' || !b?.standings?.length) continue;
    const idOf = new Map(ev.pilots.map((p) => [p.id, identity(p)]));
    b.standings.slice(0, 3).forEach((s, i) => {
      const k = idOf.get(s.pilotId);
      if (!k) return;
      const t = trophies.get(k) || { wins: 0, podiums: 0 };
      if (i === 0) t.wins++;
      t.podiums++;
      trophies.set(k, t);
    });
  }
  return { events, profiles, teams, profileById, teamById, built, ratings, trophies };
}

export const pilotName = (ev, id) => ev.pilots.find((p) => p.id === id)?.name ?? '—';
