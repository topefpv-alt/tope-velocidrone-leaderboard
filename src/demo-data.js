// Write a few days of mock leaderboard history for the website's demo mode
// (used when no Supabase project is configured). Output: web/public/demo/
import path from 'node:path';
import { ROOT, loadConfig } from './util.js';
import { fileStore } from './store.js';
import { runUpdate } from './update.js';

const dir = path.join(ROOT, 'web', 'public', 'demo');
const store = fileStore(dir);
await store.clear();
const now = Date.now();
let real = false;
// With a VelociDrone token (and no Supabase yet) the leaderboards are a real
// snapshot taken at build time; races and logins stay demo.
if ((process.env.VD_SOURCE || '').toLowerCase() === 'velocidrone' && process.env.VELOCIDRONE_TOKEN) {
  try {
    await runUpdate({ env: { VD_SOURCE: 'velocidrone', VELOCIDRONE_TOKEN: process.env.VELOCIDRONE_TOKEN }, config: loadConfig(), store, raceDb: null, log: console.log });
    real = true;
  } catch (e) {
    console.log(`Real leaderboard snapshot failed (${e.message}); using mock data.`);
    await store.clear();
  }
}
if (!real) {
  for (const hoursAgo of [72, 48, 24, 12, 3, 0]) {
    const MOCK_NOW = new Date(now - hoursAgo * 3600e3).toISOString();
    await runUpdate({ env: { VD_SOURCE: 'mock', MOCK_NOW }, config: loadConfig(), store, raceDb: null, log: () => {} });
  }
}
await store.setMany({ 'notify-queue': [] });
console.log(`${real ? 'Real VelociDrone' : 'Mock'} leaderboard data written to ${path.relative(process.cwd(), dir)}`);
