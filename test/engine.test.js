import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEvent, bumpUpLayout, snake, validateHeatResult, computeRatings, heatsFromEvents, rankByHeats } from '../engine/index.js';

const pilots = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `Pilot ${i + 1}`, seedTime: 30 + i, team: i % 2 ? 'red' : 'blue' }));

// Run an event to completion. Faster seed (lower number) wins every heat unless `upset` says otherwise.
function runAll(event, order = (slots) => [...slots].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))) {
  event.results = event.results || {};
  for (let guard = 0; guard < 200; guard++) {
    const built = buildEvent(event);
    if (!built.nextHeat) return built;
    const finish = order(built.nextHeat.slots, built.nextHeat);
    event.results[built.nextHeat.id] = { entries: finish.map((pilotId, i) => ({ pilotId, position: i + 1 })) };
  }
  throw new Error('event never finished');
}

test('bump-up layout keeps seats for bumped pilots', () => {
  assert.deepEqual(bumpUpLayout(16, 4, 2).map((b) => b.seeded), [2, 2, 2, 2, 2, 2, 4]);
  assert.deepEqual(bumpUpLayout(4, 4, 2), [{ seeded: 4, bumped: 0 }]);
  const odd = bumpUpLayout(15, 4, 2);
  assert.equal(odd.reduce((n, b) => n + b.seeded, 0), 15);
  assert.ok(odd.at(-1).seeded > 2 && odd.at(-1).seeded <= 4);
});

test('bump-up: bottom bracket races first, winners bump up to the A final', () => {
  const ev = { id: 'e1', format: 'bump_up', pilots: pilots(16), settings: { bracketSize: 4, bumpCount: 2, heatsPerBracket: 3 } };
  const first = buildEvent(ev);
  assert.equal(first.nextHeat.bracket, 'G'); // lowest bracket of 7
  assert.deepEqual(first.nextHeat.slots, ['p13', 'p14', 'p15', 'p16']);
  // Upper brackets wait for bump-ups.
  assert.ok(first.rounds.find((r) => r.bracket === 'A').heats[0].slots.includes(null));

  // Slowest seed always wins: p16 should climb all the way to win the A bracket.
  const reverse = (slots) => [...slots].sort((a, b) => Number(b.slice(1)) - Number(a.slice(1)));
  const done = runAll(ev, reverse);
  assert.equal(done.complete, true);
  assert.equal(done.heats.length, 7 * 3);
  assert.equal(done.standings.length, 16);
  assert.equal(new Set(done.standings.map((s) => s.pilotId)).size, 16);
  assert.equal(done.standings[0].pilotId, 'p16');
  assert.equal(done.standings[0].bracket, 'A');
  assert.equal(done.standings.at(-1).bracket, 'G');
});

test('elimination: 16 pilots, heats of 4, top 2 advance', () => {
  const ev = { id: 'e2', format: 'single_elim', pilots: pilots(16), settings: { heatSize: 4, advanceCount: 2 } };
  const start = buildEvent(ev);
  assert.deepEqual(start.rounds.map((r) => r.heats.length), [4, 2, 1]);
  assert.deepEqual(snake(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], 4), [['a', 'h'], ['b', 'g'], ['c', 'f'], ['d', 'e']]);
  const done = runAll(ev);
  assert.equal(done.complete, true);
  assert.deepEqual(done.standings.slice(0, 4).map((s) => s.pilotId), ['p1', 'p2', 'p3', 'p4']);
  assert.equal(done.standings.length, 16);
});

test('points series and team totals', () => {
  const ev = { id: 'e3', format: 'points', pilots: pilots(8), teams: [{ id: 'red', name: 'Red' }, { id: 'blue', name: 'Blue' }], settings: { heatSize: 4, rounds: 3 } };
  const built = buildEvent(ev);
  assert.equal(built.heats.length, 6);
  // line-ups change between rounds
  assert.notDeepEqual(built.rounds[0].heats[0].slots, built.rounds[1].heats[0].slots);
  const done = runAll(ev);
  assert.equal(done.standings[0].pilotId, 'p1');
  assert.equal(done.teams.length, 2);
  assert.ok(done.teams[0].points > 0);
});

test('time trial ranks by time', () => {
  const ev = { id: 'e4', format: 'time_trial', pilots: [{ id: 'a', seedTime: 40 }, { id: 'b', seedTime: 35 }, { id: 'c' }] };
  assert.deepEqual(buildEvent(ev).standings.map((s) => s.pilotId), ['b', 'a', 'c']);
});

test('heat result validation', () => {
  const heat = { slots: ['a', 'b', 'c'] };
  assert.deepEqual(validateHeatResult(heat, [{ pilotId: 'a', position: 1 }, { pilotId: 'b', position: 2 }, { pilotId: 'c', position: 3 }]), []);
  assert.ok(validateHeatResult(heat, [{ pilotId: 'a', position: 1 }, { pilotId: 'b', position: 1 }, { pilotId: 'c', position: 3 }]).length);
  assert.ok(validateHeatResult(heat, [{ pilotId: 'a', position: 1 }]).length);
});

test('ratings reward winners and stay zero-sum-ish', () => {
  const heats = Array.from({ length: 10 }, (_, i) => ({ id: `h${i}`, entries: [{ pilotId: 'fast', position: 1 }, { pilotId: 'mid', position: 2 }, { pilotId: 'slow', position: 3 }] }));
  const r = computeRatings(heats);
  assert.ok(r.get('fast').rating > r.get('mid').rating && r.get('mid').rating > r.get('slow').rating);
  const total = [...r.values()].reduce((n, x) => n + x.rating, 0);
  assert.ok(Math.abs(total - 4500) <= 3);
  assert.equal(r.get('fast').wins, 10);

  const ev = { id: 'e5', startsAt: '2026-12-01', format: 'single_elim', pilots: pilots(8), settings: { heatSize: 4, advanceCount: 2 } };
  runAll(ev);
  assert.equal(heatsFromEvents([ev], buildEvent).length, 3);
});

import { teamRatings, pilotStats, badgesFor, PILOT_BADGES, TEAM_BADGES, addLeaderboardStats } from '../engine/index.js';

test('team rating is the average of the top 3, average of all members underneath', () => {
  const teams = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const members = new Map([['a', ['x1', 'x2', 'x3', 'x4']], ['b', ['y1', 'y2']], ['c', []]]);
  const ratingOf = new Map([['x1', 1700], ['x2', 1600], ['x3', 1500], ['x4', 1100], ['y1', 1650], ['y2', 1640]]);
  const r = teamRatings(teams, members, ratingOf);
  assert.deepEqual(r.map((t) => [t.teamId, t.rating, t.average, t.rank]), [['b', 1645, 1645, 1], ['a', 1600, 1475, 2], ['c', null, null, null]]);
});

test('achievements from a finished bump-up race', () => {
  const ev = { id: 'e', format: 'bump_up', status: 'finished', teamEvent: true, pilots: pilots(16), settings: { bracketSize: 4, bumpCount: 2, heatsPerBracket: 3 } };
  const reverse = (slots) => [...slots].sort((a, b) => Number(b.slice(1)) - Number(a.slice(1)));
  runAll(ev, reverse);
  const built = new Map([[ev.id, buildEvent(ev)]]);
  const identity = (p) => p.id;
  const heats = built.get('e').heats.map((h) => ({ id: h.id, entries: ev.results[h.id].entries }));
  const ratings = computeRatings(heats);
  const stats = pilotStats({ events: [ev], built, identity, ratings });
  const champ = badgesFor(PILOT_BADGES, stats.get('p16')).map((b) => b.id);
  for (const id of ['rookie', 'winner', 'hattrick', 'podium', 'champion', 'climber', 'teamplayer']) assert.ok(champ.includes(id), id);
  assert.equal(stats.get('p16').bestClimb, 6);
  // upset: a low-rated pilot beats a high-rated one
  const up = computeRatings([...Array(8)].map(() => ({ entries: [{ pilotId: 'hi', position: 1 }, { pilotId: 'lo', position: 2 }] })).concat([{ entries: [{ pilotId: 'lo', position: 1 }, { pilotId: 'hi', position: 2 }] }]));
  assert.ok(up.get('lo').bestUpset >= 100);
  addLeaderboardStats(stats, [{ name: 'Pilot 16', wins: 1, tracks: [{ rank: 1 }] }], (k) => `Pilot ${k.slice(1)}`);
  assert.ok(badgesFor(PILOT_BADGES, stats.get('p16')).some((b) => b.id === 'record'));
  assert.deepEqual(badgesFor(TEAM_BADGES, { rank: 1, soleTop: true, members: 5, rating: 1600, teamRaceWins: 1, memberRaceWins: 3 }).length, 5);
});

test('heat times: 1 min between heats of the same pilots, 3 min for new pilots, overdue heats push the rest', async () => {
  const { estimateSchedule, nextHeatFor } = await import('../engine/schedule.js');
  const pilots = ['a', 'b', 'c', 'd'].map((id, i) => ({ id, seedTime: 60 + i * 10 })); // slowest a/b heat = 70s, c/d = 90s
  const h = (id, slots, status = 'ready') => ({ id, slots, status });
  const heats = [h('h1', ['a', 'b']), h('h2', ['a', 'b']), h('h3', ['c', 'd'])];
  const start = Date.parse('2026-12-20T10:00:00Z');
  const ev = { status: 'open', startsAt: new Date(start).toISOString(), pilots, results: {} };
  let s = estimateSchedule(ev, heats, start - 3600e3);
  const dur12 = Math.round(70 * 1.1 + 20) * 1000; // 97 s
  const dur3 = Math.round(90 * 1.1 + 20) * 1000; // 119 s
  assert.equal(s[0].start, start);
  assert.equal(s[1].start, start + dur12 + 60e3, 'same pilots: 1 minute');
  assert.equal(s[2].start, s[1].end + 180e3, 'new pilots: 3 minutes');
  assert.equal(s[2].end - s[2].start, dur3);
  assert.equal(nextHeatFor(s, 'c').heat.id, 'h3');

  // Live: heat 1 finished at 10:02; heat 2 is late (no result by 10:10) so it ends "any moment" and h3 moves.
  heats[0].status = 'done';
  const live = { ...ev, status: 'live', results: { h1: { completedAt: '2026-12-20T10:02:00Z' } } };
  const now = Date.parse('2026-12-20T10:10:00Z');
  s = estimateSchedule(live, heats, now);
  assert.equal(s[1].start, Date.parse('2026-12-20T10:03:00Z'));
  assert.ok(s[1].overdue);
  assert.equal(s[1].end, now + 30e3);
  assert.equal(s[2].start, now + 30e3 + 180e3);
  assert.equal(nextHeatFor(s, 'a').heat.id, 'h2');
  assert.deepEqual(estimateSchedule({ ...live, status: 'finished' }, heats, now).map((x) => [x.heat.id, x.done]), [['h1', true]]);

  // Qualifying from 10:00 for 40 minutes: heats start 5 minutes after it closes, also while the race is live.
  heats[0].status = 'ready';
  const q = { ...ev, settings: { qualifying: { sync: true, opensAt: '2026-12-20T10:00:00Z', closesAt: '2026-12-20T10:40:00Z' } } };
  assert.equal(estimateSchedule(q, heats, start - 3600e3)[0].start, Date.parse('2026-12-20T10:45:00Z'));
  assert.equal(estimateSchedule({ ...q, status: 'live' }, heats, Date.parse('2026-12-20T10:15:00Z'))[0].start, Date.parse('2026-12-20T10:45:00Z'));
});

test('team points come from the pilots\' teams; time trials are individual only', () => {
  const ev = { id: 'pt', format: 'points', teamEvent: true, settings: { heatSize: 4, rounds: 1 }, pilots: [
    { id: 'a', name: 'A', team: 't1', seedTime: 30 }, { id: 'b', name: 'B', team: 't2', seedTime: 31 },
    { id: 'c', name: 'C', team: 't1', seedTime: 32 }, { id: 'd', name: 'D' },
  ] };
  const built = buildEvent(ev);
  assert.deepEqual(built.teams.map((t) => [t.teamId, t.pilots]).sort(), [['t1', 2], ['t2', 1]]);
  assert.deepEqual(buildEvent({ ...ev, teamEvent: false }).teams, []);
  assert.deepEqual(buildEvent({ ...ev, format: 'time_trial' }).teams, []);
});

test('a weighted heat (time trial) moves ratings only a little and adds no heats', () => {
  const entries = [{ pilotId: 'x', position: 1 }, { pilotId: 'y', position: 2 }];
  const full = computeRatings([{ entries }]).get('x');
  const tt = computeRatings([{ entries, weight: 0.1 }]).get('x');
  assert.ok(full.rating - 1500 > 20);
  assert.ok(tt.rating - 1500 > 0 && tt.rating - 1500 <= 3);
  assert.equal(tt.heats, 0);
});

test('team relay: teams race once they have enough pilots, seeded by summed times', () => {
  const ps = [['a', 'red', 60], ['b', 'red', 61], ['c', 'red', 70], ['d', 'blue', 59], ['e', 'blue', 59], ['f', 'green', 58], ['g', 'green'], ['h', null, 50]]
    .map(([id, team, seedTime]) => ({ id, name: id, team, seedTime }));
  const ev = { id: 'tr', format: 'points', teamEvent: true, status: 'live', settings: { relay: true, teamSize: 2, heatSize: 4, rounds: 1 }, pilots: ps, results: {} };
  let built = buildEvent(ev);
  assert.equal(built.unit, 'team');
  assert.deepEqual(built.racers.map((r) => [r.id, r.seedTime]), [['red', 121], ['blue', 118], ['green', undefined]]);
  assert.deepEqual(built.waitingTeams, []);
  assert.deepEqual(buildEvent({ ...ev, settings: { ...ev.settings, teamSize: 3 } }).waitingTeams.map((w) => [w.teamId, w.have]), [['blue', 2], ['green', 2]]);
  const h = built.heats[0];
  assert.deepEqual(h.slots, ['blue', 'red', 'green']);
  ev.results[h.id] = { entries: [{ pilotId: 'red', position: 1, time: 250.1 }, { pilotId: 'blue', position: 2 }, { pilotId: 'green', position: 3 }] };
  assert.deepEqual(validateHeatResult(h, ev.results[h.id].entries), []);
  built = buildEvent(ev);
  assert.deepEqual(built.teams.map((t) => [t.teamId, t.points, t.pilots]), [['red', 10, 3], ['blue', 7, 2], ['green', 5, 2]]);
  // Any bracket works for teams, e.g. single elimination of 1v1 team heats.
  const elim = buildEvent({ ...ev, format: 'single_elim', results: {}, settings: { ...ev.settings, heatSize: 2, advanceCount: 1 } });
  assert.equal(elim.unit, 'team');
  assert.ok(elim.heats.length >= 2);
});

test('round robin: every pair of racers meets at least once', () => {
  for (const [n, size] of [[5, 4], [8, 4], [10, 4], [6, 2], [7, 3]]) {
    const ev = { id: 'rr', format: 'round_robin', status: 'live', settings: { heatSize: size, rounds: 1 }, pilots: pilots(n), results: {} };
    const b = buildEvent(ev);
    const met = new Set();
    for (const h of b.heats) {
      assert.ok(h.slots.length <= size);
      for (const x of h.slots) for (const y of h.slots) if (x < y) met.add(`${x}|${y}`);
    }
    assert.equal(met.size, (n * (n - 1)) / 2, `${n} racers, heats of ${size}`);
    for (const r of b.rounds) { const ids = r.heats.flatMap((h) => h.slots); assert.equal(new Set(ids).size, ids.length, 'nobody races twice in a round'); }
  }
});

test('double elimination runs winners and losers brackets into a grand final', () => {
  for (const n of [5, 8, 12, 16, 24]) {
    const ev = { id: 'de', format: 'double_elim', status: 'live', settings: { heatSize: 4, advanceCount: 2 }, pilots: pilots(n), results: {} };
    let b = buildEvent(ev);
    const losses = new Map();
    for (let guard = 0; b.nextHeat && guard < 100; guard++) {
      const h = b.nextHeat;
      // Lowest seed numbers win.
      const order = [...h.slots].sort((x, y) => Number(x.slice(1)) - Number(y.slice(1)));
      ev.results[h.id] = { entries: order.map((pilotId, i) => ({ pilotId, position: i + 1 })) };
      b = buildEvent(ev);
    }
    assert.ok(b.complete, `${n} pilots finish`);
    assert.equal(b.standings.length, n);
    assert.equal(new Set(b.standings.map((r) => r.pilotId)).size, n);
    assert.deepEqual(b.standings.slice(0, 2).map((r) => r.pilotId), ['p1', 'p2']);
    assert.ok(b.rounds.some((r) => r.bracket === 'L') || n <= 5);
    // Nobody is in two heats of the same round.
    for (const r of b.rounds) { const ids = r.heats.flatMap((h) => h.slots); assert.equal(new Set(ids).size, ids.length); }
  }
  assert.throws(() => buildEvent({ id: 'x', format: 'double_elim', settings: { heatSize: 4, advanceCount: 3 }, pilots: pilots(8), results: {} }), /at most half/);
});

test('teammates in a relay are not rated against each other', () => {
  const heat = { weight: 0.25, entries: [{ pilotId: 'a', position: 1, group: 'red' }, { pilotId: 'b', position: 1, group: 'red' }, { pilotId: 'c', position: 2, group: 'blue' }] };
  const t = computeRatings([heat]);
  assert.equal(t.get('a').rating, t.get('b').rating);
  assert.ok(t.get('a').rating > 1500 && t.get('a').rating < 1510);
  assert.ok(t.get('c').rating < 1500);
});

test('new achievements: sweeps, flawless, pole, streak, comeback, time trials, relays, event badge, explorer, grinder, rising star', async () => {
  const { bestGain } = await import('../engine/achievements.js');
  const identity = (p) => p.id;
  const lowWins = (slots) => [...slots].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  const play = (ev, order = lowWins) => { for (let b = buildEvent(ev), n = 0; b.nextHeat && n < 200; b = buildEvent(ev), n++) ev.results[b.nextHeat.id] = { entries: order(b.nextHeat.slots).map((pilotId, i) => ({ pilotId, position: i + 1 })) }; return ev; };
  const day = (d) => new Date(Date.parse('2026-12-01T00:00:00Z') + d * 864e5).toISOString();
  const bump = (d) => play({ id: `b${d}`, format: 'bump_up', status: 'finished', startsAt: day(d), pilots: pilots(8), settings: { bracketSize: 4, bumpCount: 2, heatsPerBracket: 3, badge: { name: 'Xmas', icon: '🎄' } }, results: {} });
  // p1 finishes last in its first winners heat, drops to the losers bracket, then wins everything.
  const de = { id: 'de', format: 'double_elim', status: 'finished', startsAt: day(3), pilots: pilots(8), settings: { heatSize: 4, advanceCount: 2 }, results: {} };
  runAll(de, (slots, heat) => { const o = lowWins(slots); return heat.id.startsWith('W1') && o[0] === 'p1' ? [...o.slice(1), 'p1'] : o; });
  const tt = { id: 'tt', format: 'time_trial', status: 'finished', startsAt: day(4), pilots: pilots(4), settings: {}, results: {} };
  const relay = play({ id: 'r', format: 'points', status: 'finished', startsAt: day(5), teamEvent: true, pilots: pilots(4), settings: { relay: true, teamSize: 2, heatSize: 2, rounds: 1 }, results: {} });
  const events = [bump(1), bump(2), de, tt, relay];
  const built = new Map(events.map((e) => [e.id, buildEvent(e)]));
  const stats = pilotStats({ events, built, identity, ratings: new Map(), keys: ['nobody'] });
  const has = (k, id) => badgesFor(PILOT_BADGES, stats.get(k)).some((b) => b.id === id);
  assert.ok(stats.has('nobody'));
  assert.ok(has('p1', 'cleansweep') && has('p1', 'flawless') && has('p1', 'pole') && has('p1', 'streak'), 'p1 sweeps and wins twice');
  assert.equal(stats.get('p1').bestStreak, 3);
  assert.ok(has('p1', 'ttwinner') && has('p3', 'ttpodium') && !has('p4', 'ttpodium'));
  assert.equal(stats.get('p1').raceWins, 3, 'time trial and relay wins are not race wins');
  const relayWinner = built.get('r').standings[0].pilotId;
  for (const p of relay.pilots) assert.equal(has(p.id, 'relaywinner'), p.team === relayWinner, p.id);
  assert.ok(badgesFor(PILOT_BADGES, stats.get('p8')).some((b) => b.id === 'event:b1' && b.icon === '🎄'));
  // Comeback: the double-elimination winner came through the losers bracket.
  assert.equal(built.get('de').standings[0].pilotId, 'p1');
  assert.ok(has('p1', 'comeback'));
  assert.ok(!has('p2', 'comeback'));
  addLeaderboardStats(stats, [{ name: 'Pilot 2', wins: 0, tracks: [{ rank: 2 }, { rank: 5 }] }], (k) => `Pilot ${k.slice(1)}`, { trackCount: 2, history: Array(10).fill({ type: 'pb', pilot: 'pilot 2' }) });
  assert.ok(has('p2', 'explorer') && has('p2', 'grinder') && has('p2', 'top3'));
  assert.equal(bestGain([{ at: day(0), rating: 1520 }, { at: day(10), rating: 1610 }, { at: day(50), rating: 1650 }], 30 * 864e5), 110);
  assert.equal(bestGain([{ at: day(0), rating: 1550 }, { at: day(40), rating: 1640 }], 30 * 864e5), 90);
});

test('motocross rule: equal points go to the better finish in the last heat', () => {
  const heats = [{ id: 'h1' }, { id: 'h2' }];
  const res = (h1, h2) => ({ h1: { entries: h1.map((p, i) => ({ pilotId: p, position: i + 1 })) }, h2: { entries: h2.map((p, i) => ({ pilotId: p, position: i + 1 })) } });
  // a wins h1, b wins h2: both 10 + 7 = 17 points; b won the last heat.
  const r = rankByHeats(['a', 'b', 'c'], heats, res(['a', 'b', 'c'], ['b', 'a', 'c']), [10, 7, 5]);
  assert.deepEqual(r.map((x) => x.pilotId), ['b', 'a', 'c']);
  // Never met: the better finish in each one's own last heat (b won its last heat, a was 2nd).
  const four = [{ id: 'h1' }, { id: 'h2' }, { id: 'h3' }, { id: 'h4' }];
  const e = (...ids) => ({ entries: ids.map((p, i) => ({ pilotId: p, position: i + 1 })) });
  const r2 = rankByHeats(['a', 'b', 'x', 'y'], four, { h1: e('a', 'x'), h2: e('y', 'b'), h3: e('x', 'a'), h4: e('b', 'y') }, [10, 7]);
  assert.ok(r2.findIndex((x) => x.pilotId === 'b') < r2.findIndex((x) => x.pilotId === 'a'), 'b (won its last heat) ahead of a (2nd in its last heat)');
});
