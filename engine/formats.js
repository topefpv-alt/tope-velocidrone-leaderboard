// Race format engine. Pure functions, no I/O: runs in the browser and in Node.
//
// An event is plain JSON:
//   { id, name, format, startsAt, settings, pilots: [{ id, name, team?, seedTime? }],
//     teams: [{ id, name, color }], results: { [heatId]: HeatResult } }
// A HeatResult is { entries: [{ pilotId, position, time?, dnf? }], completedAt? }.
//
// buildEvent(event) derives every round and heat from the pilots, the settings
// and the results entered so far. Heat ids are deterministic, so stored results
// keep pointing at the right heat when the bracket is rebuilt.

export const FORMATS = {
  bump_up: {
    label: 'Bump-up brackets',
    blurb: 'Qualifying seeds pilots into brackets. Each bracket races several heats and its top pilots bump up into the next bracket, all the way to the A final.',
    defaults: { bracketSize: 4, bumpCount: 2, heatsPerBracket: 3, pointsTable: [10, 7, 5, 3, 2, 1, 0, 0] },
  },
  single_elim: {
    label: 'Elimination',
    blurb: 'Heats of a few pilots; the top finishers advance each round until the final.',
    defaults: { heatSize: 4, advanceCount: 2, pointsTable: [10, 7, 5, 3, 2, 1, 0, 0] },
  },
  points: {
    label: 'Points series',
    blurb: 'Several rounds of heats with mixed line-ups. Points for every finish, most points wins.',
    defaults: { heatSize: 4, rounds: 4, pointsTable: [10, 7, 5, 3, 2, 1, 0, 0] },
  },
  team_relay: {
    label: 'Team relay',
    blurb: 'VelociDrone team races: up to 4 teams per heat, each team flies as a relay. Enter the team finishing order and team time. Points per place, most points wins.',
    defaults: { heatSize: 4, rounds: 1, pointsTable: [10, 7, 5, 3, 2, 1, 0, 0] },
    teams: true,
  },
  time_trial: {
    label: 'Time trial',
    blurb: 'Fastest lap time wins. Times can be typed in or taken from the VelociDrone leaderboard.',
    defaults: {},
  },
};

export const BRACKET_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function settingsFor(event) {
  return { ...(FORMATS[event.format]?.defaults || {}), ...(event.settings || {}) };
}

/** Qualifying order: seed time ascending, pilots without a time last in entry order. */
export function seedOrder(pilots) {
  return pilots
    .map((p, i) => ({ p, i }))
    .sort((a, b) => (a.p.seedTime ?? Infinity) - (b.p.seedTime ?? Infinity) || a.i - b.i)
    .map(({ p }) => p.id);
}

const pointsFor = (table, position, dnf) => (dnf ? 0 : table[position - 1] ?? 0);

function heatStatus(heat, results) {
  if (heat.slots.some((s) => s == null)) return 'waiting';
  return results[heat.id]?.entries?.length ? 'done' : 'ready';
}

/**
 * Rank pilots by their results across a set of heats.
 * Order: points, then wins, then best position, then best time, then seed.
 */
export function rankByHeats(pilotIds, heats, results, table, seedIndex = new Map()) {
  const stats = new Map(pilotIds.map((id) => [id, { pilotId: id, points: 0, wins: 0, best: Infinity, bestTime: Infinity, heats: 0 }]));
  for (const h of heats) {
    for (const e of results[h.id]?.entries || []) {
      const s = stats.get(e.pilotId);
      if (!s) continue;
      s.points += pointsFor(table, e.position, e.dnf);
      s.heats++;
      if (!e.dnf) {
        if (e.position === 1) s.wins++;
        s.best = Math.min(s.best, e.position);
        if (Number.isFinite(e.time)) s.bestTime = Math.min(s.bestTime, e.time);
      }
    }
  }
  return [...stats.values()].sort((a, b) =>
    b.points - a.points || b.wins - a.wins || a.best - b.best || a.bestTime - b.bestTime ||
    (seedIndex.get(a.pilotId) ?? 1e9) - (seedIndex.get(b.pilotId) ?? 1e9));
}

// ---------------------------------------------------------------- bump-up

/**
 * Bracket layout for bump-up: the bottom bracket is full of seeded pilots,
 * every bracket above keeps (bracketSize - bumpCount) seats for seeded pilots
 * and bumpCount seats for pilots bumping up from below.
 */
export function bumpUpLayout(fieldSize, bracketSize, bumpCount) {
  if (bumpCount >= bracketSize) throw new Error('Bump count must be smaller than bracket size.');
  if (fieldSize <= bracketSize) return [{ seeded: fieldSize, bumped: 0 }];
  const seededPerUpper = bracketSize - bumpCount;
  const upper = Math.ceil((fieldSize - bracketSize) / seededPerUpper);
  const bottom = fieldSize - upper * seededPerUpper; // between bumpCount+1 and bracketSize
  return [...Array.from({ length: upper }, () => ({ seeded: seededPerUpper, bumped: bumpCount })), { seeded: bottom, bumped: 0 }];
}

function buildBumpUp(event, s, results) {
  const order = seedOrder(event.pilots);
  const seedIndex = new Map(order.map((id, i) => [id, i]));
  const layout = bumpUpLayout(order.length, s.bracketSize, s.bumpCount);
  const letters = layout.map((_, i) => BRACKET_LETTERS[i]);

  // Assign seeded pilots top-down.
  let cursor = 0;
  const brackets = layout.map((l, i) => {
    const seeded = order.slice(cursor, cursor + l.seeded);
    cursor += l.seeded;
    return { letter: letters[i], seeded, bumpSeats: l.bumped, bumpedIn: [], heats: [], standings: [], complete: false };
  });

  // Run from the bottom bracket up.
  const rounds = [];
  for (let i = brackets.length - 1; i >= 0; i--) {
    const b = brackets[i];
    const below = brackets[i + 1];
    if (below) {
      b.bumpedIn = below.complete ? below.standings.slice(0, b.bumpSeats).map((x) => x.pilotId) : [];
    }
    const field = [...b.seeded, ...b.bumpedIn];
    const known = !below || below.complete;
    const slots = known ? field : [...b.seeded, ...Array(b.bumpSeats).fill(null)];
    for (let h = 0; h < s.heatsPerBracket; h++) {
      const heat = { id: `${b.letter}-${h + 1}`, name: `${b.letter} bracket · Heat ${h + 1}`, bracket: b.letter, slots: [...slots] };
      heat.status = heatStatus(heat, results);
      b.heats.push(heat);
    }
    b.complete = known && b.heats.every((h) => h.status === 'done');
    b.standings = known ? rankByHeats(field, b.heats, results, s.pointsTable, seedIndex) : [];
    b.advancing = i > 0 ? s.bumpCount : 0;
    rounds.push({ id: `bracket-${b.letter}`, name: `${b.letter} bracket`, bracket: b.letter, heats: b.heats, standings: b.standings, advancing: b.advancing, complete: b.complete, seededCount: b.seeded.length, bumpSeats: below ? b.bumpSeats : 0 });
  }

  // Final order: A bracket in full, then each lower bracket minus those who bumped up.
  const standings = [];
  brackets.forEach((b, i) => {
    const rows = i === 0 ? b.standings : b.standings.slice(s.bumpCount);
    for (const r of rows) standings.push({ ...r, bracket: b.letter });
  });
  const complete = brackets.every((b) => b.complete);
  return { rounds, standings: complete ? standings : provisional(standings, order, seedIndex), complete };
}

function provisional(standings, order, seedIndex) {
  const placed = new Set(standings.map((s) => s.pilotId));
  const rest = order.filter((id) => !placed.has(id)).map((id) => ({ pilotId: id, points: 0, provisional: true }));
  return [...standings, ...rest].sort((a, b) => (a.bracket || 'Z').localeCompare(b.bracket || 'Z') || 0);
}

// ---------------------------------------------------------------- elimination

/** Spread seeds across heats in a snake so heat strength is balanced. */
export function snake(ids, heatCount) {
  const heats = Array.from({ length: heatCount }, () => []);
  ids.forEach((id, i) => {
    const row = Math.floor(i / heatCount);
    const col = i % heatCount;
    heats[row % 2 === 0 ? col : heatCount - 1 - col].push(id);
  });
  return heats;
}

function buildElimination(event, s, results) {
  const order = seedOrder(event.pilots);
  const seedIndex = new Map(order.map((id, i) => [id, i]));
  const rounds = [];
  let field = order.map((id) => id); // may contain nulls when unknown
  let fieldSize = order.length;
  let roundNo = 1;
  const eliminated = []; // [{pilotId, round, rankInHeat}]
  while (true) {
    const isFinal = fieldSize <= s.heatSize;
    const heatCount = Math.ceil(fieldSize / s.heatSize);
    const known = field.every((x) => x != null);
    const groups = known ? snake(field, heatCount) : snake(field.map((_, i) => i), heatCount).map((g) => g.map((i) => field[i] ?? null));
    const heats = groups.map((g, i) => {
      const heat = { id: `R${roundNo}-H${i + 1}`, name: isFinal ? 'Final' : `Round ${roundNo} · Heat ${i + 1}`, slots: g };
      heat.status = heatStatus(heat, results);
      heat.ranking = heat.status === 'done' ? rankByHeats(g, [heat], results, s.pointsTable, seedIndex) : [];
      return heat;
    });
    rounds.push({ id: `R${roundNo}`, name: isFinal ? 'Final' : `Round ${roundNo}`, heats, advancing: isFinal ? 0 : s.advanceCount });
    if (isFinal) {
      const final = heats[0];
      const standings = final.status === 'done' ? final.ranking.map((r) => ({ ...r, round: 'Final' })) : [];
      // Then pilots knocked out later rank higher.
      const out = eliminated.sort((a, b) => b.round - a.round || a.rankInHeat - b.rankInHeat || (seedIndex.get(a.pilotId) ?? 0) - (seedIndex.get(b.pilotId) ?? 0));
      return { rounds, standings: [...standings, ...out.map((e) => ({ pilotId: e.pilotId, round: `Round ${e.round}`, points: e.points }))], complete: final.status === 'done' };
    }
    // Next field: top advanceCount from each heat, kept in heat-rank order for seeding.
    const next = [];
    heats.forEach((h) => {
      const adv = Math.min(s.advanceCount, h.slots.length);
      if (h.status === 'done') {
        h.ranking.forEach((r, idx) => {
          if (idx < adv) next.push(r.pilotId);
          else eliminated.push({ pilotId: r.pilotId, round: roundNo, rankInHeat: idx, points: r.points });
        });
      } else {
        for (let k = 0; k < adv; k++) next.push(null);
      }
    });
    // Re-seed known advancers by original seed so the snake stays fair.
    field = next.every((x) => x != null) ? next.sort((a, b) => seedIndex.get(a) - seedIndex.get(b)) : next;
    fieldSize = next.length;
    roundNo++;
    if (roundNo > 20) throw new Error('Elimination settings never reach a final. Make advance count smaller than heat size.');
  }
}

// ---------------------------------------------------------------- points series

function buildPoints(event, s, results) {
  const order = seedOrder(event.pilots);
  const seedIndex = new Map(order.map((id, i) => [id, i]));
  const heatCount = Math.max(1, Math.ceil(order.length / s.heatSize));
  const rounds = [];
  const allHeats = [];
  for (let r = 0; r < s.rounds; r++) {
    // Rotate line-ups each round so pilots meet different opponents.
    const groups = Array.from({ length: heatCount }, () => []);
    order.forEach((id, i) => {
      const row = Math.floor(i / heatCount);
      groups[(i + row * r) % heatCount].push(id);
    });
    const heats = groups.filter((g) => g.length).map((g, i) => {
      const heat = { id: `P${r + 1}-H${i + 1}`, name: `Round ${r + 1} · Heat ${i + 1}`, slots: g };
      heat.status = heatStatus(heat, results);
      return heat;
    });
    allHeats.push(...heats);
    rounds.push({ id: `P${r + 1}`, name: `Round ${r + 1}`, heats });
  }
  const standings = rankByHeats(order, allHeats, results, s.pointsTable, seedIndex);
  return { rounds, standings, complete: allHeats.every((h) => h.status === 'done') };
}

// ---------------------------------------------------------------- team relay

/** The teams in a relay: every team that has an entered pilot, in sign-up order. */
export function relayTeams(event) {
  return [...new Set(event.pilots.map((p) => p.team).filter(Boolean))];
}

/**
 * Team relay: the racers are teams, not pilots. Heats, results and standings use team
 * ids where other formats use pilot ids (a result entry's pilotId is the team id).
 */
function buildTeamRelay(event, s, results) {
  const teams = relayTeams(event).map((id) => ({ id }));
  const built = buildPoints({ ...event, pilots: teams }, s, results);
  return { ...built, unit: 'team' };
}

// ---------------------------------------------------------------- time trial

function buildTimeTrial(event) {
  const timed = event.pilots.filter((p) => Number.isFinite(p.seedTime)).sort((a, b) => a.seedTime - b.seedTime);
  const untimed = event.pilots.filter((p) => !Number.isFinite(p.seedTime));
  return {
    rounds: [],
    standings: [...timed.map((p) => ({ pilotId: p.id, time: p.seedTime })), ...untimed.map((p) => ({ pilotId: p.id, time: null }))],
    complete: event.status === 'finished',
  };
}

// ---------------------------------------------------------------- teams

/** Team standings: every member's heat points count for the team. Time trials are individual only. */
export function teamStandings(event, built) {
  if (event.format === 'time_trial') return [];
  if (event.format === 'team_relay') {
    const count = (id) => event.pilots.filter((p) => p.team === id).length;
    return built.standings.map((r) => ({ teamId: r.pilotId, points: r.points, pilots: count(r.pilotId), wins: r.wins, bestTime: Number.isFinite(r.bestTime) ? r.bestTime : null }));
  }
  // Teams come from the event's list when it has one, otherwise from the teams its pilots ride for.
  const teamIds = event.teams?.length ? event.teams.map((t) => t.id) : event.teamEvent ? [...new Set(event.pilots.map((p) => p.team).filter(Boolean))] : [];
  if (!teamIds.length) return [];
  const teamOf = new Map(event.pilots.map((p) => [p.id, p.team]));
  const totals = new Map(teamIds.map((id) => [id, { teamId: id, points: 0, pilots: 0 }]));
  for (const p of event.pilots) if (totals.has(p.team)) totals.get(p.team).pilots++;
  const s = settingsFor(event);
  for (const round of built.rounds) for (const h of round.heats) {
    for (const e of event.results?.[h.id]?.entries || []) {
      const t = totals.get(teamOf.get(e.pilotId));
      if (t) t.points += pointsFor(s.pointsTable, e.position, e.dnf);
    }
  }
  return [...totals.values()].sort((a, b) => b.points - a.points);
}

// ---------------------------------------------------------------- entry point

export function buildEvent(event) {
  const s = settingsFor(event);
  const results = event.results || {};
  let built;
  switch (event.format) {
    case 'bump_up': built = buildBumpUp(event, s, results); break;
    case 'single_elim': built = buildElimination(event, s, results); break;
    case 'points': built = buildPoints(event, s, results); break;
    case 'team_relay': built = buildTeamRelay(event, s, results); break;
    case 'time_trial': built = buildTimeTrial(event); break;
    default: throw new Error(`Unknown race format "${event.format}"`);
  }
  const heats = built.rounds.flatMap((r) => r.heats);
  const next = heats.find((h) => h.status === 'ready') || null;
  return { ...built, settings: s, heats, nextHeat: next, teams: teamStandings(event, built) };
}

/** Check a heat result before saving it. Returns a list of problems (empty when fine). */
export function validateHeatResult(heat, entries) {
  const problems = [];
  const ids = new Set(heat.slots);
  const positions = entries.map((e) => e.position).sort((a, b) => a - b);
  if (entries.length !== heat.slots.length) problems.push('Every pilot in the heat needs a result.');
  for (const e of entries) if (!ids.has(e.pilotId)) problems.push('A result names a pilot who is not in this heat.');
  if (positions.some((p, i) => p !== i + 1)) problems.push('Positions must run 1, 2, 3… with no gaps or repeats.');
  return [...new Set(problems)];
}
