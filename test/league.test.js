import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEvent, makeLeague, PILOT_BADGES, badgesFor, addLeaderboardStats } from '../engine/index.js';
import { syncAchievements } from '../src/update.js';

const day = (d) => new Date(Date.parse('2026-12-01T18:00:00Z') + d * 864e5).toISOString();
const profiles = [1, 2, 3, 4].map((i) => ({ id: `u${i}`, display_name: `Pilot ${i}`, velocidrone_name: `VD${i}`, status: 'approved', team_id: i % 2 ? 't1' : 't2' }));
const teams = [{ id: 't1', name: 'Blue' }, { id: 't2', name: 'Red' }];
const entries = () => profiles.map((p, i) => ({ id: `e${i + 1}`, profileId: p.id, name: p.display_name, seedTime: 30 + i }));
function play(ev) {
  for (let b = buildEvent(ev), n = 0; b.nextHeat && n < 100; b = buildEvent(ev), n++) {
    const order = [...b.nextHeat.slots].sort();
    ev.results[b.nextHeat.id] = { entries: order.map((pilotId, i) => ({ pilotId, position: i + 1 })) };
  }
  return ev;
}
const race = (id, d) => play({ id, name: `Race ${id}`, format: 'points', status: 'finished', startsAt: day(d), pilots: entries(), settings: { heatSize: 4, rounds: 2 }, results: {} });

test('badges carry the date and race they were earned at; the feed lists wins and badges', () => {
  const L = makeLeague([race('a', 1), race('b', 3)], profiles, teams);
  const champ = L.pilotBadges('p:u1').find((b) => b.id === 'champion');
  assert.equal(champ.eventId, 'a', 'first won at race a');
  assert.ok(champ.at.startsWith('2026-12-02'));
  const feed = L.feed();
  assert.equal(feed.filter((f) => f.type === 'race_win').length, 2);
  assert.ok(feed.some((f) => f.type === 'badge' && f.profileId === 'u1' && f.badge.name === 'Race champion'));
  assert.ok(feed.every((f, i) => i === 0 || String(feed[i - 1].at) >= String(f.at)), 'newest first');
});

test('the achievement log keeps badges that were lost, with dates', () => {
  const log = [
    { subject_type: 'pilot', subject_id: 'u2', badge_id: 'record', name: 'FRL Record Holder', icon: '🏁', earned_at: day(0), lost_at: day(2), event_id: null },
    { subject_type: 'pilot', subject_id: 'u1', badge_id: 'champion', name: 'Race champion', icon: '🏆', earned_at: day(1), lost_at: null, event_id: 'a' },
  ];
  const L = makeLeague([race('a', 1)], profiles, teams, [], { log });
  const h = L.badgeHistory('pilot', 'u2');
  assert.ok(h.some((b) => b.id === 'record' && b.lostAt === day(2)), 'old record kept with its end date');
  assert.equal(L.pilotBadges('p:u1').find((b) => b.id === 'champion').at, day(1), 'logged date wins');
});

test('rating club badges go to 2000; FRL and VelociDrone record and top badges', () => {
  const has = (s, id) => badgesFor(PILOT_BADGES, s).some((b) => b.id === id);
  assert.ok(has({ peak: 2001 }, 'r2000') && has({ peak: 1950 }, 'r1900') && !has({ peak: 1950 }, 'r2000'));
  const stats = new Map([['p:u1', {}], ['p:u2', {}]]);
  addLeaderboardStats(stats, [
    { name: 'VD1', wins: 1, tracks: [{ trackId: 7, trackName: 'Split-S', official: true, rank: 1, vdRank: 1, setAt: day(1) }, { trackId: 41234, trackName: 'ER', official: false, rank: 2, vdRank: 1 }] },
    { name: 'VD2', wins: 0, tracks: [{ trackId: 7, trackName: 'Split-S', official: true, rank: 2, vdRank: 9 }] },
  ], (k) => `VD${k.slice(3)}`, { trackCount: 2 });
  const p1 = badgesFor(PILOT_BADGES, stats.get('p:u1'));
  const p2 = badgesFor(PILOT_BADGES, stats.get('p:u2'));
  const ids = (l) => l.map((b) => b.id);
  assert.deepEqual(['record', 'top3', 'vdrecord', 'vdtop10', 'track:7', 'world:7'].filter((x) => !ids(p1).includes(x)), []);
  assert.ok(!ids(p1).includes('world:41234'), 'custom tracks have no VelociDrone record badge');
  assert.equal(p1.find((b) => b.id === 'record').name, 'FRL Record Holder');
  assert.equal(p1.find((b) => b.id === 'vdrecord').name, 'Record Holder');
  assert.ok(ids(p2).includes('vdtop10') && ids(p2).includes('top3') && !ids(p2).includes('vdrecord') && !ids(p2).includes('record'));
});

test('unbeaten: a team that wins every heat of a round robin relay', () => {
  const ev = play({ id: 'rr', name: 'RR', format: 'round_robin', status: 'finished', startsAt: day(1), teamEvent: true,
    pilots: entries().map((e, i) => ({ ...e, team: i % 2 ? 't2' : 't1' })), settings: { relay: true, teamSize: 2, heatSize: 2 }, results: {} });
  const L = makeLeague([ev], profiles, teams);
  const winner = L.built.get('rr').standings[0].pilotId;
  assert.ok(L.teamBadges(winner).some((b) => b.id === 'unbeaten'));
  assert.ok(!L.teamBadges(winner === 't1' ? 't2' : 't1').some((b) => b.id === 'unbeaten'));
});

test('syncAchievements logs new badges and closes ones no longer held', async () => {
  const rowsOf = (ev) => ({ id: ev.id, name: ev.name, format: ev.format, status: ev.status, starts_at: ev.startsAt, settings: ev.settings, results: ev.results, team_event: false,
    event_pilots: ev.pilots.map((p, i) => ({ id: p.id, profile_id: p.profileId, name: p.name, seed_time: p.seedTime, created_at: `0${i}` })) });
  const stored = [{ id: 99, subject_type: 'pilot', subject_id: 'u3', badge_id: 'explorer', earned_at: day(0), lost_at: null }];
  const added = [], lost = [];
  const db = {
    openAchievements: async () => stored,
    leagueData: async () => ({ events: [rowsOf(race('a', 1))], profiles, teams }),
    addAchievements: async (rows) => added.push(...rows),
    loseAchievements: async (ids, at) => lost.push({ ids, at }),
  };
  const res = await syncAchievements({ db, pilots: [], meta: { tracks: [] }, history: [], now: day(5) });
  assert.equal(res.lost, 1);
  assert.deepEqual(lost[0], { ids: [99], at: day(5) });
  const champ = added.find((r) => r.subject_id === 'u1' && r.badge_id === 'champion');
  assert.ok(champ && champ.event_id === 'a' && champ.earned_at.startsWith('2026-12-02'));
  assert.equal(await syncAchievements({ db: { ...db, openAchievements: async () => null }, now: day(5) }), null, 'no table: skipped');
});

test('FRL leaderboard badges on a time trial track wait until the time trial ends', () => {
  const tt = (closesAt) => ({ id: 'tt', name: 'Xmas TT', format: 'time_trial', status: 'open', trackId: 41914, startsAt: day(0), pilots: entries(), settings: { qualifying: { sync: true, opensAt: day(0), closesAt } }, results: {} });
  const vd = [{ name: 'VD1', wins: 1, tracks: [{ trackId: 41914, trackName: 'Xmas', official: false, rank: 1, vdRank: 1, setAt: day(1) }, { trackId: 7, trackName: 'Split-S', official: true, rank: 4, vdRank: 50, setAt: day(1) }] }];
  const ids = (L) => L.pilotBadges('p:u1').map((b) => b.id);
  const running = makeLeague([tt(day(30))], profiles, teams, vd, { trackCount: 2, now: day(5) });
  assert.ok(!ids(running).includes('record') && !ids(running).includes('top3') && !ids(running).includes('track:41914'), 'held back while it runs');
  const over = makeLeague([tt(day(3))], profiles, teams, vd, { trackCount: 2, now: day(5) });
  assert.ok(ids(over).includes('record') && ids(over).includes('track:41914'));
  assert.equal(over.pilotBadges('p:u1').find((b) => b.id === 'record').at, day(3), 'dated from the end of the time trial');
});

test('top team needs team races and a rating no other team matches', () => {
  const L = makeLeague([], profiles, teams);
  assert.ok(!L.teamBadges('t1').some((b) => b.id === 'topteam') && !L.teamBadges('t2').some((b) => b.id === 'topteam'), 'level at the start: nobody');
  const ev = play({ id: 'rr', name: 'RR', format: 'round_robin', status: 'finished', startsAt: day(1), teamEvent: true,
    pilots: entries().map((e, i) => ({ ...e, team: i % 2 ? 't2' : 't1' })), settings: { relay: true, teamSize: 2, heatSize: 2 }, results: {} });
  const L2 = makeLeague([ev], profiles, teams);
  const top = L2.teamTable[0].teamId;
  assert.ok(L2.teamBadges(top).some((b) => b.id === 'topteam'));
});

test('a badge given under an old rule is removed, not kept as history; tied teams share a rank', async () => {
  const L = makeLeague([], profiles, teams);
  assert.deepEqual(L.teamTable.map((t) => t.rank), [1, 1]);
  const stored = [{ id: 5, subject_type: 'team', subject_id: 't1', badge_id: 'topteam', created_at: '2026-12-17T00:20:46Z', lost_at: null, earned_at: '2026-12-17T00:20:46Z' }];
  const L2 = makeLeague([], profiles, teams, [], { log: stored });
  assert.ok(!L2.badgeHistory('team', 't1').some((b) => b.id === 'topteam'), 'open row for a badge not held is hidden');
  const calls = { lost: [], deleted: [] };
  const db = { openAchievements: async () => stored, leagueData: async () => ({ events: [], profiles, teams }), addAchievements: async () => {},
    loseAchievements: async (ids) => calls.lost.push(...ids), deleteAchievements: async (ids) => calls.deleted.push(...ids) };
  const res = await syncAchievements({ db, pilots: [], meta: { tracks: [] }, history: [], now: '2026-12-17T00:50:00Z' });
  assert.deepEqual(calls.deleted, [5]);
  assert.deepEqual(calls.lost, []);
  assert.equal(res.removed, 1);
});

test('FRL leaderboard badges on a track wait for its minimum number of pilots', () => {
  const vd = (entries) => [{ name: 'VD1', wins: 1, tracks: [{ trackId: 7, trackName: 'Split-S', official: true, rank: 1, vdRank: 400, entries, minPilots: 7, setAt: day(1) }] }];
  const ids = (L) => L.pilotBadges('p:u1').map((b) => b.id);
  const few = makeLeague([], profiles, teams, vd(5), { trackCount: 1 });
  assert.ok(!ids(few).includes('record') && !ids(few).includes('top3') && !ids(few).includes('track:7'));
  const enough = makeLeague([], profiles, teams, vd(7), { trackCount: 1 });
  assert.ok(ids(enough).includes('record') && ids(enough).includes('track:7'));
  assert.equal(enough.pilotBadges('p:u1').find((b) => b.id === 'record').at, null, 'dated when first logged');
});

test('FRL record badges logged before the minimum-pilots rule are removed', async () => {
  const stored = [{ id: 7, subject_type: 'pilot', subject_id: 'u2', badge_id: 'track:41234', created_at: '2026-12-17T00:20:46Z' }, { id: 8, subject_type: 'pilot', subject_id: 'u2', badge_id: 'top3', created_at: '2026-12-17T00:20:46Z' }];
  const deleted = [], closed = [];
  const db = { openAchievements: async () => stored, leagueData: async () => ({ events: [], profiles, teams }), addAchievements: async () => {},
    loseAchievements: async () => {}, deleteAchievements: async (ids) => deleted.push(...ids), deleteClosedBefore: async (b) => closed.push(b) };
  await syncAchievements({ db, pilots: [], meta: { tracks: [] }, history: [], now: '2026-12-17T01:50:00Z' });
  assert.deepEqual(deleted.sort(), [7, 8]);
  assert.ok(closed.includes('track:*') && closed.includes('record'));
});

test('two-track time trial: the finisher badge goes to everyone with a time on either track', () => {
  const pilots = entries().map((e, i) => ({ ...e, seedTime: i === 0 ? 61 : null }));
  const tt = { id: 'xmas', name: 'Christmas TT', format: 'time_trial', status: 'finished', startsAt: day(1), pilots, results: {},
    settings: { track2: { id: 42082 }, badge: { name: 'Christmas Time Trials 2026', icon: '🎄' }, qualifying: { sync: true, opensAt: day(1), closesAt: day(2) } },
    qualifyingStatus: { trackTimes: { e1: [30, 31], e2: [29, null], e3: [null, 33] } } };
  const L = makeLeague([tt], profiles, teams);
  const has = (u) => L.pilotBadges(`p:${u}`).some((b) => b.id === 'event:xmas' && b.icon === '🎄');
  assert.deepEqual(['u1', 'u2', 'u3', 'u4'].map(has), [true, true, true, false]);
});
