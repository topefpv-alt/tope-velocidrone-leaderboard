import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runMaintenance, loadMaintenance } from '../src/maintenance.js';

function fakes() {
  const kv = { history: [{ id: 'a', trackId: 41914 }, { id: 'b', trackId: 2207 }], 'notify-queue': [{ id: 'a', trackId: 41914 }], 'track:41914': {} };
  const store = { get: async (k, f = null) => (k in kv ? kv[k] : f), setMany: async (e) => Object.assign(kv, e), remove: async (k) => { delete kv[k]; } };
  const calls = [];
  const created = [];
  const events = [{ id: 'old', name: 'Christmas TT', format: 'time_trial', description: 'Merry', settings: { quadClass: '1', qualifying: { autoJoin: true } } }];
  const db = { maint: {
    addTracks: async (r) => calls.push(['addTracks', r]),
    eventsOnTrack: async (id) => (id === 41914 ? events : id === 42081 ? created : []),
    addEvent: async (row) => { calls.push(['addEvent', row]); created.push({ id: 'new', ...row }); return { id: 'new', name: row.name }; },
    deleteAchievements: async (ids, badges) => { calls.push(['badges', ids, badges]); return 3; },
    deleteChat: async () => 1, deleteEvents: async (ids) => { calls.push(['events', ids]); return ids.length; }, deleteTrack: async () => 1, updateEvent: async (id, c) => calls.push(['updateEvent', id, c]), updateTrack: async (id, c) => calls.push(['update', id, c]),
  } };
  return { kv, store, db, calls };
}

test('maintenance: adds tracks, drafts the two-track time trial from the old one, removes the old track once', async () => {
  const { kv, store, db, calls } = fakes();
  const tasks = loadMaintenance();
  const r = await runMaintenance({ db, store, tasks });
  assert.equal(r.purged, true);
  const ev = calls.find((c) => c[0] === 'addEvent')[1];
  assert.equal(ev.status, 'draft');
  assert.equal(ev.track_id, 42081);
  assert.equal(ev.settings.track2.id, 42082);
  assert.equal(ev.settings.quadClass, '1');
  assert.equal(ev.settings.qualifying.closesAt, '2027-01-15T14:00:00Z');
  assert.equal(ev.description, 'Merry');
  assert.deepEqual(calls.find((c) => c[0] === 'events')[1], ['old']);
  assert.deepEqual(kv.history.map((e) => e.id), ['b']);
  assert.equal(kv['notify-queue'].length, 0);
  assert.ok(!('track:41914' in kv));
  assert.deepEqual(calls.filter((c) => c[0] === 'update').map((c) => [c[1], c[2].quad_class]), [[42081, '1'], [42082, '1']]);
  const ub = calls.find((c) => c[0] === 'updateEvent');
  assert.equal(ub[1], 'new');
  assert.deepEqual(ub[2].settings.badge, { name: 'Christmas Time Trials 2026', icon: '🎄' });
  assert.equal(ub[2].settings.track2.id, 42082);
  calls.length = 0;
  assert.equal((await runMaintenance({ db, store, tasks })).purged, false);
  assert.equal(calls.length, 0);
});
