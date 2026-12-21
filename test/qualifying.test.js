import test from 'node:test';
import assert from 'node:assert/strict';
import { pickTimes, qualifyingState, runQualifying, trackSpec, specKey } from '../src/qualifying.js';

const win = { sync: true, opensAt: '2026-12-12T18:00:00Z', closesAt: '2026-12-12T20:00:00Z' };
const rows = [
  { pilot: 'FastOld', time: 60.1, setAt: '2026-12-01T10:00:00Z' }, // before the window: ignored
  { pilot: 'InWindow', time: 61.5, setAt: '2026-12-12T18:30:00Z' },
  { pilot: 'vd_name', time: 62.0, setAt: '2026-12-12T19:59:59Z' },
  { pilot: 'TooLate', time: 59.0, setAt: '2026-12-12T20:00:01Z' }, // after it closed: ignored
];
const entries = () => [
  { id: 'e1', name: 'FastOld', vdName: null, seedTime: 60.1 }, // seeded earlier from the all-time board
  { id: 'e2', name: 'inwindow', vdName: null, seedTime: null },
  { id: 'e3', name: 'Display Name', vdName: 'VD_Name', seedTime: 70 },
  { id: 'e4', name: 'TooLate', vdName: null, seedTime: null },
];

test('qualifying state follows the window', () => {
  const ev = { settings: { qualifying: win } };
  assert.equal(qualifyingState(ev, '2026-12-12T17:59:00Z'), 'waiting');
  assert.equal(qualifyingState(ev, '2026-12-12T19:00:00Z'), 'open');
  assert.equal(qualifyingState(ev, '2026-12-12T20:05:00Z'), 'closing');
  assert.equal(qualifyingState({ ...ev, qualifyingStatus: { done: true } }, '2026-12-12T20:15:00Z'), 'done');
  assert.equal(qualifyingState({ settings: {} }, '2026-12-12T19:00:00Z'), 'off');
});

test('only laps set inside the window count, matched by VelociDrone name', () => {
  const t = pickTimes(entries(), rows, win);
  assert.deepEqual([...t].map(([id, v]) => [id, v.time]), [['e2', 61.5], ['e3', 62.0]]);
});

function fakeDb(event) {
  const seeds = new Map();
  let status = event.qualifyingStatus || null;
  return {
    seeds, get status() { return status; },
    async qualifyingEvents() { return [{ ...event, qualifyingStatus: status, entries: event.entries.map((e) => ({ ...e, seedTime: seeds.get(e.id) ?? e.seedTime })) }]; },
    async setSeed(id, time) { seeds.set(id, time); },
    async saveStatus(_id, s) { status = s; },
  };
}

test('sync reads only while open, does one final read after closing, then stops', async () => {
  const event = { id: 'r1', name: 'Qualifier', trackId: 4242, settings: { qualifying: win }, entries: entries() };
  const db = fakeDb(event);
  let reads = 0;
  const source = { async getLeaderboard() { reads++; return rows; } };
  const run = (now) => runQualifying({ db, source, config: {}, now, log: () => {} });

  await run('2026-12-12T17:50:00Z');
  assert.equal(reads, 0, 'no read before the window opens');

  await run('2026-12-12T18:40:00Z');
  assert.equal(reads, 1);
  // e1's fast lap is from before the window: no time. e3's old manual 70 is replaced.
  assert.deepEqual(Object.fromEntries(db.seeds), { e1: null, e2: 61.5, e3: 62.0 });
  assert.deepEqual(Object.keys(db.status.laps), ['e2', 'e3']);
  assert.equal(db.status.done, undefined);

  await run('2026-12-12T20:04:00Z');
  assert.equal(reads, 2, 'one final read after the window closes');
  assert.equal(db.status.done, true);

  await run('2026-12-12T20:14:00Z');
  await run('2026-12-13T08:00:00Z');
  assert.equal(reads, 2, 'never reads again once done');
});

test('a failed final read does not close qualifying', async () => {
  const event = { id: 'r2', name: 'Q2', trackId: 7, settings: { qualifying: win }, entries: entries() };
  const db = fakeDb(event);
  const source = { async getLeaderboard() { throw new Error('down'); } };
  await runQualifying({ db, source, config: {}, now: '2026-12-12T20:04:00Z', log: () => {} });
  assert.equal(db.status, null);
});

test('reuses leaderboards the update job already fetched', async () => {
  const event = { id: 'r3', name: 'Q3', trackId: 2207, settings: { qualifying: win }, entries: entries() };
  const db = fakeDb(event);
  const source = { async getLeaderboard() { throw new Error('should not be called'); } };
  await runQualifying({ db, source, config: {}, now: '2026-12-12T19:00:00Z', rowsByTrack: new Map([['2207|6|1|0', rows]]), log: () => {} });
  assert.equal([...db.seeds.values()].filter((v) => v != null).length, 2);
});

test('a race in another quad class than its leaderboard reads its own board', () => {
  const known = [{ id: 2207, name: 'Split-S', classModelId: 50, quadClass: '3' }];
  const models = [{ id: 11, name: 'A', quadClass: '1' }, { id: 50, name: 'B', quadClass: '3' }];
  assert.equal(trackSpec({ settings: {} }, 2207, known, models).classModelId, 50, 'older races: the leaderboard class');
  assert.equal(trackSpec({ settings: { quadClass: 'open' } }, 2207, known, models).classModelId, undefined);
  assert.equal(trackSpec({ settings: { quadClass: '1' } }, 2207, known, models).classModelId, 11);
  assert.equal(trackSpec({ settings: { quadClass: '9' } }, 2207, known, models).classMissing, '9');
  assert.notEqual(specKey(trackSpec({ settings: { quadClass: '1' } }, 2207, known, models)), specKey(trackSpec({ settings: {} }, 2207, known, models)));
});

test('custom tracks are read as user tracks', () => {
  const known = [{ id: 41234, name: 'ER LEVEL 5 LAP', official: false }, { id: 2207, name: 'Split-S' }];
  assert.equal(trackSpec({ settings: {} }, 41234, known).official, false);
  assert.equal(trackSpec({ settings: {} }, 2207, known).official, undefined);
  assert.equal(trackSpec({ settings: { trackOfficial: false }, trackName: 'My track' }, 999, known).official, false);
  assert.equal(trackSpec({ settings: { trackOfficial: true } }, 41234, known).official, true);
});

test('a lap beaten after the close still counts at the final read', async () => {
  const event = { id: 'r2', name: 'TT', format: 'time_trial', trackId: 4242, settings: { qualifying: win }, entries: [{ id: 'e2', name: 'InWindow', vdName: null, seedTime: null }] };
  const db = fakeDb(event);
  let board = [{ pilot: 'InWindow', time: 61.5, setAt: '2026-12-12T18:30:00Z' }];
  const source = { async getLeaderboard() { return board; } };
  await runQualifying({ db, source, config: {}, now: '2026-12-12T19:00:00Z', log: () => {} });
  assert.equal(db.seeds.get('e2'), 61.5);
  // After the close the pilot flies faster; VelociDrone now only shows the new lap.
  board = [{ pilot: 'InWindow', time: 58.0, setAt: '2026-12-12T21:30:00Z' }];
  await runQualifying({ db, source, config: {}, now: '2026-12-12T22:00:00Z', log: () => {} });
  assert.equal(db.seeds.get('e2'), 61.5, 'keeps the in-window lap');
  assert.equal(db.status.done, true);
  assert.equal(db.status.laps.e2, '2026-12-12T18:30:00Z');
});

test('open time trials add registered pilots who set a lap in the window', async () => {
  const long = { sync: true, autoJoin: true, opensAt: '2026-12-20T08:00:00Z', closesAt: '2027-01-10T15:00:00Z' };
  const event = { id: 'r3', name: 'Winter TT', format: 'time_trial', trackId: 41234, settings: { qualifying: long }, entries: [] };
  const db = fakeDb(event);
  db.registeredProfiles = async () => [
    { id: 'p1', display_name: 'Alpha', velocidrone_name: 'AlphaVD', team_id: null },
    { id: 'p2', display_name: 'Bravo', velocidrone_name: 'BravoVD', team_id: null },
    { id: 'p3', display_name: 'Charlie', velocidrone_name: 'CharlieVD', team_id: null },
  ];
  db.addEntries = async (_id, ps) => {
    const made = ps.map((p) => ({ id: `x-${p.id}`, profile_id: p.id, name: p.display_name }));
    event.entries.push(...made.map((m, i) => ({ id: m.id, profileId: m.profile_id, name: m.name, vdName: ps[i].velocidrone_name, seedTime: null })));
    return made;
  };
  const board = [
    { pilot: 'AlphaVD', time: 40.2, setAt: '2026-12-28T12:00:00Z' },
    { pilot: 'BravoVD', time: 39.9, setAt: '2026-12-01T12:00:00Z' }, // before it opened
    { pilot: 'Stranger', time: 35.0, setAt: '2026-12-28T12:00:00Z' }, // not an FRL member
  ];
  const source = { async getLeaderboard() { return board; } };
  await runQualifying({ db, source, config: {}, now: '2026-12-28T12:10:00Z', log: () => {} });
  assert.deepEqual(event.entries.map((e) => e.name), ['Alpha']);
  assert.equal(db.seeds.get('x-p1'), 40.2);
  await runQualifying({ db, source, config: {}, now: '2026-12-28T12:20:00Z', log: () => {} });
  assert.equal(event.entries.length, 1, 'joins once');
});

test('a two-track time trial places pilots by the sum of both tracks', async () => {
  const w = { sync: true, opensAt: '2026-12-12T18:00:00Z', closesAt: '2026-12-12T20:00:00Z' };
  const event = { id: 'tt2', name: 'Double', format: 'time_trial', trackId: 100, settings: { qualifying: w, track2: { id: 200, name: 'Second', official: false } },
    entries: [{ id: 'a', name: 'Alpha', vdName: null, seedTime: null }, { id: 'b', name: 'Bravo', vdName: null, seedTime: null }] };
  const db = fakeDb(event);
  const asked = [];
  const boards = {
    100: [{ pilot: 'Alpha', time: 60, setAt: '2026-12-12T18:10:00Z' }, { pilot: 'Bravo', time: 59, setAt: '2026-12-12T18:20:00Z' }],
    200: [{ pilot: 'Alpha', time: 30.5, setAt: '2026-12-12T18:40:00Z' }],
  };
  const source = { async getLeaderboard(spec) { asked.push(spec); return boards[spec.id]; } };
  await runQualifying({ db, source, config: {}, now: '2026-12-12T19:00:00Z', log: () => {} });
  assert.equal(db.seeds.get('a'), 90.5, 'Alpha: 60 + 30.5');
  assert.equal(db.seeds.get('b') ?? null, null, 'Bravo has no lap on track 2 yet');
  assert.equal(asked.find((s) => s.id === 200).official, false, 'second track read as a custom track');
  assert.deepEqual(db.status.trackTimes, { a: [60, 30.5], b: [59, null] });
});
