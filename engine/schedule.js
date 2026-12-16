// Estimated heat times for race day.
// A heat lasts about as long as its slowest pilot's qualifying time (a 3-lap race), plus a
// little for arming and the start. Between heats with the same pilots (a bracket's H1, H2, H3)
// there is about 1 minute; when new pilots line up, about 3 minutes.
// The estimate moves with the race: it starts from the last entered result, and a heat that
// runs past its estimate pushes every later heat back.

export const SCHEDULE_DEFAULTS = {
  heatPauseSec: 60, // same pilots again
  changePauseSec: 180, // new pilots line up
  startSec: 20, // arming, countdown, start
  slowerFactor: 1.1, // racing in a heat is a bit slower than a hot qualifying lap
  fallbackRaceSec: 90, // when nobody in the heat has a time
  overdueGraceSec: 30, // an overdue heat is assumed to finish this long from now
  afterQualifyingSec: 300, // break between the end of qualifying and the first heat
};

const sameField = (a, b) => {
  if (!a || !b) return false;
  const x = [...a.slots].filter(Boolean).sort();
  const y = [...b.slots].filter(Boolean).sort();
  return x.length > 0 && x.length === y.length && x.every((v, i) => v === y[i]);
};

const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/** Seconds a heat should take, from the pilots' qualifying times. */
export function heatSeconds(heat, seedOf, opts = {}) {
  const o = { ...SCHEDULE_DEFAULTS, ...opts };
  const times = heat.slots.map((id) => (id ? seedOf(id) : null)).filter((t) => Number.isFinite(t) && t > 0);
  const race = times.length ? Math.max(...times) : o.typicalRaceSec ?? o.fallbackRaceSec;
  return Math.round(race * o.slowerFactor + o.startSec);
}

/** When automatic qualifying closes (ms), for races that have it. Time trials have no heats. */
export function qualifyingCloses(event) {
  const q = event.settings?.qualifying;
  if (!q?.sync || event.format === 'time_trial') return NaN;
  return Date.parse(q.closesAt);
}

/** When the first heat is due: the start time, or 5 minutes after qualifying closes if that is later. */
export function heatsStartAt(event, gapSec = SCHEDULE_DEFAULTS.afterQualifyingSec) {
  const start = Date.parse(event.startsAt);
  const qClose = qualifyingCloses(event);
  if (!Number.isFinite(qClose)) return start;
  const first = qClose + gapSec * 1000;
  return Number.isFinite(start) ? Math.max(start, first) : first;
}

/**
 * Estimated start and end of every heat, in run order.
 * event: { status, startsAt, pilots: [{ id, seedTime }], results: { heatId: { completedAt } } }
 * heats: built.heats (run order). now: ms or ISO.
 * Returns [{ heat, start, end, done, overdue }] with times in ms, or [] when nothing to plan.
 */
export function estimateSchedule(event, heats, now, opts = {}) {
  const o = { ...SCHEDULE_DEFAULTS, ...opts };
  const t = typeof now === 'number' ? now : Date.parse(now);
  if (!heats?.length) return [];
  // A finished race keeps the heats it ran, at the times their results came in.
  if (event.status === 'finished') heats = heats.filter((h) => h.status === 'done');
  const seed = new Map(event.pilots.map((p) => [p.id, Number(p.seedTime)]));
  const seedOf = (id) => seed.get(id);
  o.typicalRaceSec = median(event.pilots.map((p) => Number(p.seedTime)).filter((x) => Number.isFinite(x) && x > 0)) ?? o.fallbackRaceSec;

  const out = [];
  let clock = null; // when the previous heat ended
  let prev = null;
  for (const heat of heats) {
    const done = heat.status === 'done';
    const at = Date.parse(event.results?.[heat.id]?.completedAt);
    const dur = heatSeconds(heat, seedOf, o) * 1000;
    if (done) {
      // Results are entered right after a heat: that's when it ended.
      const end = Number.isFinite(at) ? at : clock ?? t;
      out.push({ heat, start: end - dur, end, done: true, overdue: false });
      clock = Math.max(clock ?? end, end);
      prev = heat;
      continue;
    }
    const pause = (prev ? (sameField(prev, heat) ? o.heatPauseSec : o.changePauseSec) : 0) * 1000;
    let start;
    if (clock == null) {
      // Nothing raced yet: heats start at the race's start time, or when qualifying
      // closes if that is later (or now, if that has passed).
      const first = heatsStartAt(event, o.afterQualifyingSec);
      const planned = Number.isFinite(first) ? first : t;
      const afterQ = qualifyingCloses(event) + o.afterQualifyingSec * 1000;
      start = event.status === 'live' ? (Number.isFinite(afterQ) && t < afterQ ? afterQ : Math.min(planned, t)) : Math.max(planned, t);
    } else start = clock + pause;
    let end = start + dur;
    let overdue = false;
    // The first unfinished heat: if it should be over already, it ends any moment now.
    if (!out.some((x) => !x.done) && end < t + o.overdueGraceSec * 1000 && event.status === 'live') {
      overdue = end < t;
      end = Math.max(end, t + o.overdueGraceSec * 1000);
    }
    out.push({ heat, start, end, done: false, overdue });
    clock = end;
    prev = heat;
  }
  return out;
}

/** The next unfinished heat a pilot is in, with its estimate. */
export function nextHeatFor(schedule, pilotId) {
  return schedule.find((s) => !s.done && s.heat.slots.includes(pilotId)) || null;
}
