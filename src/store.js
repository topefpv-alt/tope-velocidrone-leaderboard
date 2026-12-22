// Where leaderboard state lives.
//  - Supabase (production): the site_data table, written with the service key.
//    Only approved members can read it through the website.
//  - Local files (development and tests): data/<key>.json
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, readJson, writeJson } from './util.js';
import { projectUrl, restHeaders } from './supabase-rest.js';

export function createStore(env = process.env, { dataDir = DATA_DIR, fetchImpl = fetch } = {}) {
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_KEY) return supabaseStore(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, fetchImpl);
  return fileStore(dataDir);
}

const fileName = (key) => key.replace(/[^a-z0-9-]+/gi, '_') + '.json';

export function fileStore(dir) {
  return {
    name: 'files',
    async get(key, fallback = null) { return readJson(path.join(dir, fileName(key)), fallback); },
    async setMany(entries) { for (const [k, v] of Object.entries(entries)) writeJson(path.join(dir, fileName(k)), v); },
    async remove(k) { fs.rmSync(path.join(dir, fileName(k)), { force: true }); },
    async clear() { fs.rmSync(dir, { recursive: true, force: true }); },
  };
}

export function supabaseStore(url, key, fetchImpl = fetch) {
  const base = `${projectUrl(url)}/rest/v1/site_data`;
  const headers = { ...restHeaders(key), 'Content-Type': 'application/json' };
  async function check(res, what) {
    if (!res.ok) throw new Error(`Supabase ${what}: HTTP ${res.status} ${await res.text().catch(() => '')}`);
    return res;
  }
  return {
    name: 'supabase',
    async get(k, fallback = null) {
      const res = await check(await fetchImpl(`${base}?key=eq.${encodeURIComponent(k)}&select=value`, { headers }), `read ${k}`);
      const rows = await res.json();
      return rows.length ? rows[0].value : fallback;
    },
    async setMany(entries) {
      const now = new Date().toISOString();
      const body = Object.entries(entries).map(([k, value]) => ({ key: k, value, updated_at: now }));
      await check(await fetchImpl(`${base}?on_conflict=key`, { method: 'POST', headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(body) }), 'write');
    },
    async remove(k) {
      await check(await fetchImpl(`${base}?key=eq.${encodeURIComponent(k)}`, { method: 'DELETE', headers }), `delete ${k}`);
    },
    async clear() {
      await check(await fetchImpl(`${base}?key=neq.__none__`, { method: 'DELETE', headers }), 'clear');
    },
  };
}
