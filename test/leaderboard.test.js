import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { diffLeaderboards, rankRows } from '../src/leaderboard.js';
import { normalizeRow, parseLapTime, createVelocidroneSource } from '../src/sources/velocidrone.js';
import { formatTime } from '../src/util.js';
import { runUpdate } from '../src/update.js';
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
  const r = normalizeRow({ lap_time: '48.123', playername: ' Ace ', model_name: 'Q', country: 'GB', user_id: '7', updated_at: '2026-12-01 10:00:00' });
  assert.equal(r.pilot, 'Ace');
  assert.equal(r.userId, 7);
  assert.equal(r.setAt, '2026-12-01T10:00:00.000Z');
  assert.equal(formatTime(62.5), '1:02.500');
});

test('API source sends post_data with a bearer token and rejects HTML replies', async () => {
  let seen;
  const ok = createVelocidroneSource({ token: 'tkn', retries: 0, fetchImpl: async (url, opts) => {
    seen = { url, opts };
    return new Response(JSON.stringify({ success: true, tracktimes: [{ lap_time: '40.5', playername: 'Z', user_id: 1 }] }), { headers: { 'content-type': 'application/json' } });
  } });
  const rows = await ok.getLeaderboard({ id: 2207 }, { simVersion: '1.16', raceMode: 6, maxRows: 2000 });
  assert.equal(rows[0].time, 40.5);
  assert.equal(seen.url, 'https://velocidrone.co.uk/api/leaderboard');
  assert.equal(seen.opts.headers.Authorization, 'Bearer tkn');
  assert.equal(seen.opts.body.get('post_data'), 'track_id=2207&sim_version=1.16&offset=0&count=2000&race_mode=6');

  const bad = createVelocidroneSource({ token: 'x', retries: 0, fetchImpl: async () => new Response('<html>login</html>', { headers: { 'content-type': 'text/html' } }) });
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
