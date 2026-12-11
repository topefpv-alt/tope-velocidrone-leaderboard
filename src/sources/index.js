import { createMockSource } from './mock.js';
import { createVelocidroneSource } from './velocidrone.js';

/**
 * A data source returns normalized leaderboard rows:
 *   { pilot, userId, time (seconds, number), model, country, simVersion, device, setAt (ISO string) }
 * Interface:
 *   name: string
 *   getLeaderboard(track, config) -> Promise<Row[]>
 *   getTrackInfo?(config) -> Promise<Map<trackId, {name, scenery}>>   (optional)
 */
export function createSource(env = process.env) {
  const kind = (env.VD_SOURCE || 'mock').toLowerCase();
  if (kind === 'mock') return createMockSource(env);
  if (kind === 'velocidrone' || kind === 'api') {
    if (!env.VELOCIDRONE_TOKEN) throw new Error('VD_SOURCE=velocidrone needs the VELOCIDRONE_TOKEN secret.');
    return createVelocidroneSource({ token: env.VELOCIDRONE_TOKEN, baseUrl: env.VELOCIDRONE_BASE_URL });
  }
  throw new Error(`Unknown VD_SOURCE "${kind}". Use "mock" or "velocidrone".`);
}
