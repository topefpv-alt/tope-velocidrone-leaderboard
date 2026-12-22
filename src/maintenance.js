// One-off changes from config/maintenance.json, applied once each by the update job
// (it has the service key). Done keys are kept in site_data 'maintenance'.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export function loadMaintenance(file = path.join(here, '..', 'config', 'maintenance.json')) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')).tasks || []; } catch { return []; }
}

/**
 * Applies the tasks not done yet. Returns { purged }: true when a removal deleted
 * races or badges this run, so the achievement sync deletes (instead of marking lost)
 * badges that are no longer held.
 */
export async function runMaintenance({ db, store, tasks = loadMaintenance(), log = () => {} }) {
  if (!db?.maint || !tasks.length) return { purged: false };
  const state = (await store.get('maintenance')) || { done: [] };
  let purged = false;
  for (const task of tasks) {
    if (state.done.includes(task.key)) continue;
    log(`Maintenance "${task.key}":`);
    const m = db.maint;
    if (task.addTracks?.length) {
      await m.addTracks(task.addTracks.map((t, i) => ({ track_id: t.id, name: t.name, official: t.official !== false, race_mode: t.raceMode || 6, sort: 100 + i })));
      log(`  leaderboard tracks added: ${task.addTracks.map((t) => `${t.name} (${t.id})`).join(', ')}`);
    }
    for (const t of task.setTracks || []) {
      const { id, ...change } = t;
      await m.updateTrack(id, change);
      log(`  leaderboard track ${id} changed: ${JSON.stringify(change)}`);
    }
    if (task.raceBadge) {
      const rb = task.raceBadge;
      const evs = (await m.eventsOnTrack(rb.trackId)).filter((e) => e.format === 'time_trial' && (!rb.track2Id || String(e.settings?.track2?.id) === String(rb.track2Id)));
      for (const e of evs) await m.updateEvent(e.id, { settings: { ...(e.settings || {}), badge: rb.badge } });
      log(`  finisher badge ${rb.badge.icon} "${rb.badge.name}" set on ${evs.length} race(s): ${evs.map((e) => e.name).join(', ')}`);
      if (!evs.length) throw new Error('no race found for the badge');
    }
    const oldEvents = task.removeTrack ? await m.eventsOnTrack(task.removeTrack) : [];
    const d = task.draftTimeTrial;
    const already = d ? (await m.eventsOnTrack(d.track.id)).find((e) => e.format === 'time_trial' && (!d.track2 || String(e.settings?.track2?.id) === String(d.track2.id))) : null;
    if (already) log(`  draft time trial already there: "${already.name}" (${already.id})`);
    if (d && !already) {
      const old = d.copyFromTrack ? (await m.eventsOnTrack(d.copyFromTrack)).find((e) => e.format === 'time_trial') : null;
      const os = old?.settings || {};
      const settings = {
        quadClass: os.quadClass || d.quadClass || "open",
        ...(os.badge ? { badge: os.badge } : {}),
        trackOfficial: d.track.official !== false,
        ...(d.track2 ? { track2: d.track2 } : {}),
        qualifying: { sync: true, opensAt: d.opensAt, closesAt: d.closesAt, ...(os.qualifying?.autoJoin !== false ? { autoJoin: true } : {}) },
      };
      const ev = await m.addEvent({
        name: (old?.name || d.name).slice(0, 80), description: old?.description || '', format: 'time_trial', status: 'draft',
        starts_at: d.opensAt, track_id: d.track.id, track_name: d.track.name, team_event: false, settings,
      });
      log(`  draft time trial "${ev?.name}" (${ev?.id}): class ${settings.quadClass}, ${d.opensAt} to ${d.closesAt}${old ? `, settings copied from "${old.name}"` : ''}`);
    }
    if (task.removeTrack) {
      const id = Number(task.removeTrack);
      const ids = oldEvents.map((e) => e.id);
      const badges = await m.deleteAchievements(ids, [`track:${id}`, `world:${id}`]);
      const chat = ids.length ? await m.deleteChat(ids.map((e) => `event:${e}`)) : 0;
      if (ids.length) await m.deleteEvents(ids);
      const tracks = await m.deleteTrack(id);
      const history = (await store.get('history', [])) || [];
      const queue = (await store.get('notify-queue', [])) || [];
      const keep = (e) => Number(e.trackId) !== id;
      await store.setMany({ history: history.filter(keep), 'notify-queue': queue.filter(keep) });
      if (store.remove) await store.remove(`track:${id}`);
      log(`  track ${id} removed: ${ids.length} race(s) [${oldEvents.map((e) => e.name).join(', ')}], ${badges} badge row(s), ${chat} chat message(s), ${tracks} leaderboard track row(s), ${history.length - history.filter(keep).length} history item(s)`);
      purged = true;
    }
    state.done.push(task.key);
    await store.setMany({ maintenance: state });
  }
  return { purged };
}
