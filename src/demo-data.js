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
for (const hoursAgo of [72, 48, 24, 12, 3, 0]) {
  const MOCK_NOW = new Date(now - hoursAgo * 3600e3).toISOString();
  await runUpdate({ env: { VD_SOURCE: 'mock', MOCK_NOW }, config: loadConfig(), store, log: () => {} });
}
await store.setMany({ 'notify-queue': [] });
console.log(`Demo data written to ${path.relative(process.cwd(), dir)}`);
