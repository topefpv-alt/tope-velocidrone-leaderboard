// Pilot rating: multiplayer Elo. Each finished heat is scored as a set of
// head-to-head results (every pilot beat everyone who finished behind them).
// K is split across opponents so a 6-pilot heat moves ratings about as much as a 1v1.
// A heat can carry a weight: real head-to-head heats count fully, a finished time
// trial counts as one tiny "heat" (TIME_TRIAL_WEIGHT) and doesn't add to heats or wins.
export const TIME_TRIAL_WEIGHT = 0.1;

export const START_RATING = 1500;

export function expected(a, b) {
  return 1 / (1 + 10 ** ((b - a) / 400));
}

/**
 * heats: [{ id, at, weight?, entries: [{ pilotId, position, dnf? }] }] in race order.
 * Returns Map pilotId -> { rating, heats, wins, peak, history: [{ at, rating }] }
 */
export function computeRatings(heats, { k = 32, provisionalHeats = 5 } = {}) {
  const table = new Map();
  const get = (id) => {
    if (!table.has(id)) table.set(id, { pilotId: id, rating: START_RATING, heats: 0, wins: 0, peak: START_RATING, bestUpset: 0, history: [] });
    return table.get(id);
  };
  for (const heat of heats) {
    const entries = (heat.entries || []).filter((e) => e && e.pilotId);
    if (entries.length < 2) continue;
    const w = heat.weight ?? 1;
    const rank = (e) => (e.dnf ? 1e6 : e.position);
    const before = new Map(entries.map((e) => [e.pilotId, get(e.pilotId).rating]));
    const delta = new Map(entries.map((e) => [e.pilotId, 0]));
    for (let i = 0; i < entries.length; i++) {
      for (let j = i + 1; j < entries.length; j++) {
        const a = entries[i], b = entries[j];
        const score = rank(a) < rank(b) ? 1 : rank(a) > rank(b) ? 0 : 0.5;
        // Biggest rating gap a pilot has overcome (for the "giant killer" badge).
        if (score === 1) get(a.pilotId).bestUpset = Math.max(get(a.pilotId).bestUpset, before.get(b.pilotId) - before.get(a.pilotId));
        if (score === 0) get(b.pilotId).bestUpset = Math.max(get(b.pilotId).bestUpset, before.get(a.pilotId) - before.get(b.pilotId));
        const ea = expected(before.get(a.pilotId), before.get(b.pilotId));
        const ka = w * (get(a.pilotId).heats < provisionalHeats ? k * 1.5 : k) / (entries.length - 1);
        const kb = w * (get(b.pilotId).heats < provisionalHeats ? k * 1.5 : k) / (entries.length - 1);
        delta.set(a.pilotId, delta.get(a.pilotId) + ka * (score - ea));
        delta.set(b.pilotId, delta.get(b.pilotId) + kb * ((1 - score) - (1 - ea)));
      }
    }
    for (const e of entries) {
      const r = get(e.pilotId);
      r.rating = before.get(e.pilotId) + delta.get(e.pilotId);
      if (w >= 1) { r.heats++; if (!e.dnf && e.position === 1) r.wins++; }
      r.peak = Math.max(r.peak, r.rating);
      r.history.push({ at: heat.at || null, rating: Math.round(r.rating) });
    }
  }
  for (const r of table.values()) { r.rating = Math.round(r.rating); r.peak = Math.round(r.peak); r.bestUpset = Math.round(r.bestUpset); r.provisional = r.heats < provisionalHeats; }
  return table;
}

/** Collect every finished heat from built events, oldest event first. */
export function heatsFromEvents(events, build) {
  const out = [];
  const sorted = [...events].sort((a, b) => String(a.startsAt).localeCompare(String(b.startsAt)));
  for (const ev of sorted) {
    const built = build(ev);
    for (const h of built.heats) {
      const res = ev.results?.[h.id];
      if (res?.entries?.length) out.push({ id: `${ev.id}:${h.id}`, at: res.completedAt || ev.startsAt, entries: res.entries });
    }
  }
  return out;
}
