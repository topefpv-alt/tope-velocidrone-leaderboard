import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickTimes, qualifyingState, runQualifying, trackSpec } from '../src/qualifying.js';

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
  await runQualifying({ db, source, config: {}, now: '2026-12-12T19:00:00Z', rowsByTrack: new Map([[2207, rows]]), log: () => {} });
  assert.equal([...db.seeds.values()].filter((v) => v != null).length, 2);
});

test('custom tracks are read as user tracks', () => {
  const known = [{ id: 41234, name: 'ER LEVEL 5 LAP', official: false }, { id: 2207, name: 'Split-S' }];
  assert.equal(trackSpec({ settings: {} }, 41234, known).official, false);
  assert.equal(trackSpec({ settings: {} }, 2207, known).official, undefined);
  assert.equal(trackSpec({ settings: { trackOfficial: false }, trackName: 'My track' }, 999, known).official, false);
  assert.equal(trackSpec({ settings: { trackOfficial: true } }, 41234, known).official, true);
});
