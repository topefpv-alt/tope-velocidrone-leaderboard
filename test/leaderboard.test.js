import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { diffLeaderboards, rankRows } from '../src/leaderboard.js';
import { normalizeRow, parseLapTime, createVelocidroneSource, findTrack } from '../src/sources/velocidrone.js';
import { resolveTracks } from '../src/update.js';
import { formatTime } from '../src/util.js';
import { runUpdate } from '../src/update.js';
import { createSource } from '../src/sources/index.js';
import { fileStore, supabaseStore } from '../src/store.js';
import { runNotify, eventToEmbed } from '../src/notify.js';

const track = { id: 1, name: 'Test Track', scenery: 'Test Scene' };
const row = (pilot, time, userId) => ({ pilot, time, userId, setAt: '2026-12-01T00:00:00.000Z' });

test('rankRows keeps each pilot best and ranks fastest first', () => {
  const ranked = rankRows([row('A', 50, 1), row('B', 48, 2), row('A', 47, 1), row('C', NaN, 3)]);
  assert.deepEqual(ranked.map((r) => [r.pilot, r.time, r.rank]), [['A', 47, 1], ['B', 48, 2]]);
});

test('first pull is a baseline with no events', () => {
  assert.deepEqual(diffLeaderboards(null, rankRows([row('A', 50, 1)]), track), []);
});

test('detects PBs, first runs and new records', () => {
  const prev = rankRows([row('A', 50, 1), row('B', 52, 2), row('C', 55, 3)]);
  const next = rankRows([row('A', 50, 1), row('B', 49, 2), row('C', 54, 3), row('D', 60, 4)]);
  const ev = diffLeaderboards(prev, next, track, '2026-12-02T00:00:00.000Z');
  assert.equal(ev.length, 3);
  assert.equal(ev[0].pilot, 'B');
  assert.equal(ev[0].record, true);
  assert.deepEqual(ev[0].prevRecord, { pilot: 'A', time: 50 });
  assert.equal(ev[1].pilot, 'C');
  assert.equal(ev[1].type, 'pb');
  assert.equal(ev[1].prevRank, 3);
  assert.equal(ev[2].type, 'new');
  assert.equal(ev[2].pilot, 'D');
});

test('parses API rows and lap times', () => {
  assert.equal(parseLapTime('48.123'), 48.123);
  assert.equal(parseLapTime('1:02.500'), 62.5);
  assert.equal(parseLapTime('00:01:23.456'), 83.456);
  assert.equal(parseLapTime('00:00:48.100'), 48.1);
  const r = normalizeRow({ lap_time: '48.123', playername: ' Ace ', model_name: 'Q', country: 'GB', user_id: '7', updated_at: '2026-12-01 10:00:00' });
  assert.equal(r.pilot, 'Ace');
  assert.equal(r.userId, 7);
  assert.equal(r.setAt, '2026-12-01T10:00:00.000Z');
  assert.equal(formatTime(62.5), '1:02.500');
});

test('API source sends post_data with a bearer token and rejects HTML replies', async () => {
  let seen;
  const ok = createVelocidroneSource({ token: 'tkn', retries: 0, pace: false, fetchImpl: async (url, opts) => {
    seen = { url, opts };
    return new Response(JSON.stringify({ success: true, tracktimes: [{ lap_time: '40.5', playername: 'Z', user_id: 1 }] }), { headers: { 'content-type': 'application/json' } });
  } });
  const rows = await ok.getLeaderboard({ id: 2207 }, { simVersion: '1.16', raceMode: 6, maxRows: 2000 });
  assert.equal(rows[0].time, 40.5);
  assert.equal(seen.url, 'https://velocidrone.co.uk/api/leaderboard');
  assert.equal(seen.opts.headers.Authorization, 'Bearer tkn');
  assert.equal(seen.opts.body.get('post_data'), 'track_id=2207&sim_version=1.16&offset=0&count=2000&race_mode=6&protected_track_value=1');
  await ok.getLeaderboard({ id: 5, official: false }, { raceMode: 3 }, { createdAfter: '2026-12-15T18:00:00.000Z' });
  assert.equal(seen.opts.body.get('post_data'), 'track_id=5&sim_version=1.16&offset=0&count=2000&race_mode=3&protected_track_value=0&created_after=2026-12-15+18%3A00%3A00');

  await ok.getLeaderboard({ id: 6, classModelId: 42 }, { raceMode: 6 });
  assert.match(seen.opts.body.get('post_data'), /&quad_class=1&model_id=42$/);

  const refused = createVelocidroneSource({ token: 'x', retries: 3, pace: false, sleep: async () => {}, fetchImpl: async () => new Response('{}', { status: 401, headers: { 'content-type': 'application/json' } }) });
  await assert.rejects(refused.getLeaderboard({ id: 1 }, {}), /token was refused/);

  const bad = createVelocidroneSource({ token: 'x', retries: 0, pace: false, fetchImpl: async () => new Response('<html>login</html>', { headers: { 'content-type': 'text/html' } }) });
  await assert.rejects(bad.getLeaderboard({ id: 1 }, {}), /expected JSON/);
});

test('mock update and Discord notify run end to end', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vdlb-'));
  const store = fileStore(dir);
  const config = { simVersion: '1.16', raceMode: 6, tracks: [{ id: 1001, name: 'A' }, { id: 1002, name: 'B' }] };
  const quiet = () => {};
  await runUpdate({ env: { VD_SOURCE: 'mock', MOCK_NOW: '2026-12-10T00:00:00Z' }, config, store, log: quiet });
  const r = await runUpdate({ env: { VD_SOURCE: 'mock', MOCK_NOW: '2026-12-11T00:00:00Z' }, config, store, log: quiet });
  assert.ok(r.newEvents > 0, 'a day of mock time should produce new results');
  const pilots = await store.get('pilots');
  assert.ok(pilots.length > 10 && pilots[0].overallRank === 1 && pilots[0].slug);
  assert.equal((await store.get('meta')).tracks.length, 2);
  assert.ok((await store.get('track:1001')).rows.length > 0);
  const names = await store.get('vd-names');
  assert.ok(names.names.length >= pilots.length && names.names.every(([n, ids]) => n && ids.length));

  const posts = [];
  const fetchImpl = async (url, opts) => { posts.push(JSON.parse(opts.body)); return new Response('{}', { status: 200 }); };
  const n = await runNotify({ env: { DISCORD_WEBHOOK_URL: 'https://discord.test/hook', SITE_URL: 'https://x.test' }, store, fetchImpl, log: quiet });
  assert.equal(n, Math.min(r.newEvents, 25));
  assert.ok(posts.every((p) => p.embeds ? p.embeds.length <= 10 : p.content));
  assert.deepEqual(await store.get('notify-queue'), []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Supabase store reads and upserts site_data with the service key', async () => {
  const calls = [];
  const fetchImpl = async (url, opts = {}) => {
    calls.push({ url, opts });
    if (!opts.method) return new Response(JSON.stringify([{ value: { a: 1 } }]), { status: 200 });
    return new Response('', { status: 201 });
  };
  const s = supabaseStore('https://proj.supabase.co/', 'svc', fetchImpl);
  assert.deepEqual(await s.get('meta'), { a: 1 });
  assert.equal(calls[0].url, 'https://proj.supabase.co/rest/v1/site_data?key=eq.meta&select=value');
  assert.equal(calls[0].opts.headers.Authorization, 'Bearer svc');
  await s.setMany({ meta: { b: 2 } });
  assert.match(calls[1].opts.headers.Prefer, /merge-duplicates/);
  assert.equal(JSON.parse(calls[1].opts.body)[0].key, 'meta');
});

test('record embed mentions the previous holder', () => {
  const e = { type: 'pb', record: true, trackId: 1, trackName: 'T', pilot: 'B', country: 'GB', time: 49, prevTime: 52, rank: 1, prevRank: 2, prevRecord: { pilot: 'A', time: 50 }, at: '2026-12-01T00:00:00Z' };
  const embed = eventToEmbed(e, 'https://x.test/');
  assert.match(embed.title, /record/);
  assert.match(embed.description, /A's 50\.000/);
  assert.equal(embed.url, 'https://x.test/#/tracks/1');
});

test('tracks can be named in the config and are looked up in the official list', () => {
  const catalog = new Map([[10, { name: 'Split-S Practice' }], [11, { name: 'Split S' }], [12, { name: 'Dynamic Weather' }]]);
  assert.equal(findTrack(catalog, 'Split-S').match.id, 11);
  const logs = [];
  const r = resolveTracks([{ find: 'Split-S', mockId: 2207 }, { find: 'Nope' }, { id: 99, name: 'By id' }], catalog, 'velocidrone', (m) => logs.push(m));
  assert.deepEqual(r.map((t) => [t.id, t.name]), [[11, 'Split S'], [99, 'By id']]);
  assert.match(logs.join(' '), /No official track called "Nope"/);
  assert.deepEqual(resolveTracks([{ find: 'Split-S', name: 'Split-S', mockId: 2207 }], new Map(), 'mock').map((t) => t.id), [2207]);
});

test('only registered pilots are kept, and a newly registered pilot is not news', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vdlb-reg-'));
  const store = fileStore(dir);
  const config = { simVersion: '1.16', raceMode: 6, tracks: [{ id: 1001, name: 'A' }] };
  const env = (t) => ({ VD_SOURCE: 'mock', MOCK_NOW: t });
  const first = (await createSource(env('2026-12-10T00:00:00Z')).getLeaderboard({ id: 1001 }, config)).map((r) => r.pilot);
  const [a, b] = first;
  await runUpdate({ env: env('2026-12-10T00:00:00Z'), config, store, raceDb: null, registry: new Set([a.toLowerCase()]), log: () => {} });
  let board = await store.get('track:1001');
  assert.deepEqual(board.rows.map((r) => r.pilot), [a]);
  assert.equal(board.rows[0].rank, 1);
  await runUpdate({ env: env('2026-12-10T00:10:00Z'), config, store, raceDb: null, registry: new Set([a.toLowerCase(), b.toLowerCase()]), log: () => {} });
  board = await store.get('track:1001');
  assert.equal(board.rows.length, 2);
  const history = await store.get('history', []);
  assert.ok(!history.some((e) => e.pilot === b && e.type === 'new'), 'registering is not a new result');
  assert.equal((await store.get('meta')).registeredOnly, true);
});

test('Supabase URL and key are accepted however they were pasted', async () => {
  const { projectUrl, restHeaders } = await import('../src/supabase-rest.js');
  for (const u of ['https://abc.supabase.co', 'https://abc.supabase.co/', 'https://abc.supabase.co/rest/v1/', ' https://abc.supabase.co/rest/v1 ']) assert.equal(projectUrl(u), 'https://abc.supabase.co');
  assert.deepEqual(restHeaders('sb_secret_x'), { apikey: 'sb_secret_x' });
  assert.deepEqual(restHeaders('eyJhbGci'), { apikey: 'eyJhbGci', Authorization: 'Bearer eyJhbGci' });
  let seen;
  const store = supabaseStore('https://abc.supabase.co/rest/v1/', 'sb_secret_x', async (url, opts) => { seen = { url, opts }; return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }); });
  await store.get('meta');
  assert.equal(seen.url, 'https://abc.supabase.co/rest/v1/site_data?key=eq.meta&select=value');
  assert.equal(seen.opts.headers.Authorization, undefined);
});

test('leaderboard tracks come from the site once it has some, with their own options', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vdlb-lbt-'));
  const store = fileStore(dir);
  const config = { simVersion: '1.16', raceMode: 6, tracks: [{ id: 1001, name: 'A' }] };
  const env = (t) => ({ VD_SOURCE: 'mock', MOCK_NOW: t });
  let rows = [];
  const raceDb = {
    leaderboardTracks: async () => rows,
    seedLeaderboardTracks: async () => { throw new Error('mock data is never copied to the site'); },
    registeredNames: async () => null,
    qualifyingEvents: async () => [],
  };
  const logs = [];
  await runUpdate({ env: env('2026-12-10T00:00:00Z'), config, store, raceDb, registry: null, log: (m) => logs.push(m) });
  assert.deepEqual((await store.get('meta')).tracks.map((t) => t.id), [1001], 'empty table: config tracks');

  rows = [
    { track_id: 1001, name: 'A', official: true, race_mode: 6, quad_class: null, removed_at: '2026-12-10T00:05:00Z' },
    { track_id: 2002, name: 'Custom', official: false, race_mode: 3, quad_class: null, removed_at: null },
  ];
  await runUpdate({ env: env('2026-12-10T00:10:00Z'), config, store, raceDb, registry: null, log: () => {} });
  const meta = await store.get('meta');
  assert.deepEqual(meta.tracks.map((t) => t.id), [2002], 'removed tracks are skipped');
  assert.equal(meta.tracks[0].raceModeLabel, '1 lap');
  assert.equal(meta.tracks[0].official, false);
  assert.ok(await store.get('track:1001'), 'a removed track keeps its saved leaderboard');

  rows[1].race_mode = 6;
  const log2 = [];
  await runUpdate({ env: env('2026-12-10T00:20:00Z'), config, store, raceDb, registry: null, log: (m) => log2.push(m) });
  assert.ok(log2.some((m) => /options changed/.test(m)), 'changing laps starts the board fresh');
});

test('fast qualifying mode only syncs open windows and leaves the leaderboards alone', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vdlb-fast-'));
  const store = fileStore(dir);
  const config = { simVersion: '1.16', raceMode: 6, tracks: [{ id: 1001, name: 'A' }] };
  let synced = 0;
  const raceDb = {
    leaderboardTracks: async () => null,
    registeredNames: async () => { throw new Error('not needed in fast mode'); },
    qualifyingEvents: async () => { synced++; return []; },
  };
  const r = await runUpdate({ env: { VD_SOURCE: 'mock', MOCK_NOW: '2026-12-10T00:00:00Z', UPDATE_MODE: 'qualifying' }, config, store, raceDb, log: () => {} });
  assert.equal(synced, 1);
  assert.equal(r.newEvents, 0);
  assert.equal(await store.get('meta'), null, 'no leaderboard writes');
});

test('long leaderboards are read page by page', async () => {
  const offsets = [];
  const src = createVelocidroneSource({ token: 't', retries: 0, pace: false, fetchImpl: async (_url, opts) => {
    const q = new URLSearchParams(opts.body.get('post_data'));
    const off = Number(q.get('offset'));
    offsets.push(off);
    const all = ['A', 'B', 'C', 'D', 'E'].map((p, i) => ({ lap_time: `00:01:0${i}.000`, playername: p, user_id: i }));
    return new Response(JSON.stringify({ success: true, tracktimes: all.slice(off, off + Number(q.get('count'))) }), { headers: { 'content-type': 'application/json' } });
  } });
  const rows = await src.getLeaderboard({ id: 1 }, { maxRows: 2 });
  assert.deepEqual(offsets, [0, 2, 4]);
  assert.deepEqual(rows.map((r) => r.pilot), ['A', 'B', 'C', 'D', 'E']);
});
