// Deterministic mock data. Lap times evolve every 10 minutes, so repeated runs
// produce new personal bests and records just like a live leaderboard would.
import { rng } from '../util.js';

const EPOCH = Date.parse('2026-11-01T00:00:00Z');
const BUCKET_MS = 10 * 60 * 1000;
const IMPROVE_CHANCE = 0.006;
const DECAY = 0.975;

const FIRST = ['Ace', 'Blaze', 'Cobra', 'Drift', 'Echo', 'Flux', 'Ghost', 'Havoc', 'Ion', 'Jett', 'Kilo', 'Lynx', 'Mako', 'Nova', 'Orbit', 'Pulse', 'Quark', 'Rogue', 'Spark', 'Turbo', 'Umbra', 'Vex', 'Wraith', 'Xeno', 'Yaw', 'Zephyr'];
const SUFFIX = ['FPV', '', 'Rips', '_', 'Quads', 'Air', '77', 'Pro', 'X', 'Lines'];
const COUNTRIES = ['GB', 'US', 'DE', 'LV', 'UA', 'PL', 'FR', 'NL', 'AU', 'CA', 'SE', 'ES', 'IT', 'BR', 'JP'];
const MODELS = ['TBS Source One 5"', 'Velocidrone Freestyle 5"', 'Armattan Chameleon', 'Stingy Ripper', 'Tinyhawk', 'Mini Race 3"'];
const PILOT_COUNT = 48;

function pilots() {
  const r = rng('pilots');
  const used = new Set();
  const list = [];
  while (list.length < PILOT_COUNT) {
    const name = FIRST[Math.floor(r() * FIRST.length)] + SUFFIX[Math.floor(r() * SUFFIX.length)] + (r() < 0.3 ? Math.floor(r() * 99) : '');
    if (used.has(name)) continue;
    used.add(name);
    list.push({
      name,
      userId: 10000 + list.length * 37,
      country: COUNTRIES[Math.floor(r() * COUNTRIES.length)],
      model: MODELS[Math.floor(r() * MODELS.length)],
      skill: r(),
    });
  }
  return list;
}

export function createMockSource(env = process.env) {
  const roster = pilots();
  const now = () => (env.MOCK_NOW ? Date.parse(env.MOCK_NOW) : Date.now());
  return {
    name: 'mock',
    async getLeaderboard(track, config) {
      const lastBucket = Math.max(0, Math.floor((now() - EPOCH) / BUCKET_MS));
      const tr = rng(`track:${track.id}`);
      const floor = 25 + tr() * 60; // world-class time for this track
      const rows = [];
      for (const p of roster) {
        const r = rng(`run:${track.id}:${p.name}`);
        if (r() < 0.15) continue; // some pilots never fly this track
        const joinBucket = r() < 0.6 ? 0 : Math.floor(r() * 12000); // joins sometime in the first ~80 days
        const initial = floor * (1.03 + (1 - p.skill) * 0.4 + r() * 0.08);
        if (joinBucket > lastBucket) continue;
        let time = initial;
        let setBucket = joinBucket;
        for (let b = joinBucket + 1; b <= lastBucket; b++) {
          if (r() < IMPROVE_CHANCE) {
            time = floor + (time - floor) * (DECAY - r() * 0.02);
            setBucket = b;
          }
        }
        rows.push({
          pilot: p.name,
          userId: p.userId,
          time: Math.round(time * 1000) / 1000,
          model: p.model,
          country: p.country,
          simVersion: config.simVersion ?? '1.16',
          device: 0,
          setAt: new Date(Math.min(now(), EPOCH + setBucket * BUCKET_MS + Math.floor(rng(`t:${track.id}:${p.name}:${setBucket}`)() * BUCKET_MS))).toISOString(),
        });
      }
      return rows;
    },
  };
}
