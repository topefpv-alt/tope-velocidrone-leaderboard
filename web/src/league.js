import { api } from './api.js';
import { useAsync } from './lib.js';
import { makeLeague } from '../../engine/index.js';

export { identity, profileKey, withProfileTeams, raceView, makeLeague } from '../../engine/index.js';

export function useLeague() {
  return useAsync(async () => {
    const [events, profiles, teams, vdPilots, meta, history, log] = await Promise.all([api.events(), api.profiles(), api.teams(), api.siteData('pilots').catch(() => null), api.siteData('meta').catch(() => null), api.siteData('history').catch(() => null), api.achievementLog().catch(() => null)]);
    return makeLeague(events, profiles, teams, vdPilots || [], { trackCount: meta?.tracks?.length || 0, tracks: meta?.tracks || [], history: history || [], log });
  }, []);
}
