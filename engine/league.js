// League state from races, members and teams: ratings, team ratings, stats and
// badges. Pure: runs in the browser and in the update job (Node).
import { buildEvent, isRelay } from './formats.js';
import { computeRatings, START_RATING, TIME_TRIAL_WEIGHT, RELAY_PILOT_WEIGHT } from './ratings.js';
import { teamRatings } from './teams.js';
import { pilotStats, addLeaderboardStats, badgesFor, eventEnd, timeTrialGates, PILOT_BADGES, TEAM_BADGES } from './achievements.js';

// DB row <-> engine event
export function fromRow(r) {
  return {
    id: r.id, name: r.name, description: r.description, format: r.format, status: r.status,
    startsAt: r.starts_at, trackId: r.track_id, trackName: r.track_name, teamEvent: r.team_event,
    settings: r.settings || {}, results: r.results || {}, qualifyingStatus: r.qualifying_status || null,
    pilots: (r.event_pilots || []).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
      .map((p) => ({ id: p.id, profileId: p.profile_id, name: p.name, team: p.team_id, seedTime: p.seed_time == null ? undefined : Number(p.seed_time) })),
  };
}
/** Who an event entry is across events: their profile, or a guest by name. */
export const identity = (entry) => (entry.profileId ? `p:${entry.profileId}` : `g:${String(entry.name).toLowerCase()}`);
export const profileKey = (id) => `p:${id}`;

/** Entries saved without a team (signed up before joining one) ride for the pilot's current team. */
export function withProfileTeams(event, profileById) {
  if (!event.teamEvent) return event;
  return { ...event, pilots: event.pilots.map((p) => (p.team || !p.profileId ? p : { ...p, team: profileById.get(p.profileId)?.team_id || null })) };
}

/**
 * The race as its racers see it. In a team relay the racers are teams: they stand in
 * for pilots (name, colour, logo, the pilots who signed up for them, summed seed time).
 */
export function raceView(event, built, teamById) {
  if (built?.unit !== 'team') return event;
  return {
    ...event,
    pilots: built.racers.map((r) => {
      const t = teamById.get(r.id);
      return { ...r, name: t?.name || 'Team', color: t?.color || null, teamObj: t || null, crewNames: event.pilots.filter((p) => r.crew.includes(p.id)).map((p) => p.name) };
    }),
  };
}

/**
 * site: { trackCount, history, log } — log is the achievement log from the database
 * (rows with subject_type, subject_id, badge_id, name, icon, earned_at, lost_at, event_id),
 * or null where there is none (demo, or before the update job wrote it).
 * bare: skip badge dates (used when replaying races to find them).
 */
const FEED_SKIP = new Set(['rookie', 'winner', 'teamplayer']);

export function makeLeague(rawEvents, profiles, teams, vdPilots = [], site = {}, bare = false) {
  const profileById = new Map(profiles.map((p) => [p.id, p]));
  const events = rawEvents.map((ev) => withProfileTeams(ev, profileById));
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const built = new Map();
  for (const ev of events) {
    try { built.set(ev.id, buildEvent(ev)); } catch (err) { built.set(ev.id, { error: err, rounds: [], heats: [], standings: [], teams: [] }); }
  }

  // ----- pilot ratings: every finished heat, oldest race first
  const heats = [];
  const teamHeats = [];
  const names = new Map();
  for (const ev of [...events].sort((a, b) => a.startsAt.localeCompare(b.startsAt))) {
    const idOf = new Map(ev.pilots.map((p) => [p.id, identity(p)]));
    ev.pilots.forEach((p) => names.set(identity(p), { name: profileById.get(p.profileId)?.display_name || p.name, profileId: p.profileId }));
    const b = built.get(ev.id);
    // A finished time trial nudges ratings a tiny bit: everyone with a time, in finishing order.
    if (ev.format === 'time_trial' && ev.status === 'finished') {
      const timed = (b.standings || []).filter((r) => r.time != null);
      if (timed.length >= 2) heats.push({ at: ev.settings?.qualifying?.closesAt || ev.startsAt, weight: TIME_TRIAL_WEIGHT, entries: timed.map((r, i) => ({ pilotId: idOf.get(r.pilotId), position: i + 1 })).filter((e) => e.pilotId) });
    }
    // Team relay: teams race each other (team rating); every pilot of a team gets a small
    // share (RELAY_PILOT_WEIGHT) of a head-to-head result against the other teams' pilots.
    if (isRelay(ev)) {
      for (const h of b.heats || []) {
        const res = ev.results?.[h.id];
        if (!res?.entries?.length) continue;
        const at = res.completedAt || ev.startsAt;
        teamHeats.push({ at, entries: res.entries.map((e) => ({ pilotId: e.pilotId, position: e.position, dnf: e.dnf })) });
        const entries = res.entries.flatMap((e) => ev.pilots.filter((p) => p.team === e.pilotId).map((p) => ({ pilotId: idOf.get(p.id), position: e.position, dnf: e.dnf, group: e.pilotId })));
        heats.push({ at, weight: RELAY_PILOT_WEIGHT, entries });
      }
      continue;
    }
    for (const h of b.heats || []) {
      const res = ev.results?.[h.id];
      if (res?.entries?.length) heats.push({ at: res.completedAt || ev.startsAt, entries: res.entries.map((e) => ({ ...e, pilotId: idOf.get(e.pilotId) })).filter((e) => e.pilotId) });
    }
  }
  const ratingTable = computeRatings(heats);
  const ratings = [...ratingTable.values()].map((r) => ({ ...r, ...names.get(r.pilotId), profile: profileById.get(names.get(r.pilotId)?.profileId) }))
    .sort((a, b) => b.rating - a.rating)
    .map((r, i) => ({ ...r, rank: i + 1 }));
  const ratingByKey = new Map(ratings.map((r) => [r.pilotId, r]));

  // ----- team ratings: average of the top 3 members, plus the average of all members
  const approved = profiles.filter((p) => p.status === 'approved');
  const members = new Map(teams.map((t) => [t.id, approved.filter((p) => p.team_id === t.id).map((p) => profileKey(p.id))]));
  // Team rating comes from team races (Elo between teams, everyone starts at START_RATING).
  // Under it: the average of the team's 3 best pilot ratings, and of all its pilots.
  const teamElo = computeRatings(teamHeats);
  const teamTable = teamRatings(teams, members, new Map(ratings.map((r) => [r.pilotId, r.rating])))
    .map((t) => {
      const elo = teamElo.get(t.teamId);
      return { ...t, top3: t.rating, rating: elo || t.members ? elo?.rating ?? START_RATING : null, teamRaces: elo?.heats || 0, peak: elo?.peak ?? null };
    })
    .sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || (b.top3 ?? -1) - (a.top3 ?? -1))
    .map((t, i, all) => ({ ...t, rank: t.rating == null ? null : all.filter((o) => o.rating != null && o.rating > t.rating).length + 1 }));

  // ----- achievements
  const stats = pilotStats({ events, built, identity, ratings: ratingTable, keys: profiles.filter((p) => p.status === 'approved').map((p) => profileKey(p.id)) });
  addLeaderboardStats(stats, vdPilots, (k) => {
    const p = profileById.get(k.slice(2));
    return p ? p.velocidrone_name || p.display_name : names.get(k)?.name;
  }, { ...site, gates: timeTrialGates(events, site.now ? Date.parse(site.now) : Date.now()) });
  const pilotBadgesNow = (k) => badgesFor(PILOT_BADGES, stats.get(k) || {});
  const raceWins = (k) => stats.get(k)?.raceWins || 0;
  const teamStats = new Map(teamTable.map((t) => [t.teamId, {
    ...t,
    teamRaceWins: events.filter((ev) => ev.teamEvent && ev.status === 'finished' && built.get(ev.id)?.teams?.[0]?.teamId === t.teamId && built.get(ev.id).teams[0].points > 0).length,
    // Won a round robin team relay, first in every heat it raced.
    unbeaten: events.filter((ev) => {
      const b = built.get(ev.id);
      if (ev.format !== 'round_robin' || !isRelay(ev) || ev.status !== 'finished' || !b?.complete || b.standings[0]?.pilotId !== t.teamId) return false;
      return b.heats.filter((h) => h.slots.includes(t.teamId)).every((h) => ev.results?.[h.id]?.entries?.some((e) => e.pilotId === t.teamId && e.position === 1 && !e.dnf));
    }).length,
    memberRaceWins: (members.get(t.teamId) || []).reduce((n, k) => n + raceWins(k), 0),
    // Number 1 on its own: has raced a team race and no other team has the same rating.
    soleTop: t.rank === 1 && t.teamRaces > 0 && !teamTable.some((o) => o.teamId !== t.teamId && o.rating === t.rating),
  }]));
  const teamBadgesNow = (id) => badgesFor(TEAM_BADGES, teamStats.get(id) || {});
  if (bare) return { stats, teamStats, pilotBadges: pilotBadgesNow, teamBadges: teamBadgesNow };

  // ----- when each badge was earned: the achievement log first, then a replay of the races
  const eventById = new Map(events.map((e) => [e.id, e]));
  let replay = null;
  const replayed = () => (replay ??= raceBadgeDates(events, profiles, teams));
  const log = Array.isArray(site.log) ? site.log : null;
  const openRow = new Map((log || []).filter((r) => !r.lost_at).map((r) => [`${r.subject_type}|${r.subject_id}|${r.badge_id}`, r]));
  const dated = (kind, subjectId, key, list) => list.map((b) => {
    const row = openRow.get(`${kind}|${subjectId}|${b.id}`);
    const rep = b.live ? null : replayed()[kind].get(`${key}|${b.id}`);
    const at = row?.earned_at ?? b.at ?? rep?.at ?? null;
    const eventId = row?.event_id ?? b.eventId ?? rep?.eventId ?? null;
    return { ...b, at, eventId, eventName: eventById.get(eventId)?.name ?? null };
  });
  const pilotBadges = (k) => dated('pilot', k.slice(2), k, pilotBadgesNow(k));
  const teamBadges = (id) => dated('team', id, id, teamBadgesNow(id));

  /** Every badge a pilot or team has held, newest first; lostAt is set for ones held before. */
  const badgeHistory = (kind, id) => {
    const current = kind === 'pilot' ? pilotBadges(profileKey(id)) : teamBadges(id);
    const rows = (log || []).filter((r) => r.subject_type === kind && r.subject_id === id)
      // An open row for a badge not held now is waiting for the update job to close it: leave it out.
      .filter((r) => r.lost_at || current.some((b) => b.id === r.badge_id))
      .map((r) => ({ id: r.badge_id, icon: r.icon, name: r.name, at: r.earned_at, lostAt: r.lost_at, eventId: r.event_id, eventName: eventById.get(r.event_id)?.name ?? null }));
    // Badges earned since the log was last written are shown from the live data.
    for (const b of current) if (!rows.some((r) => r.id === b.id && !r.lostAt)) rows.push({ ...b, lostAt: null });
    return rows.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
  };

  /** League news for the results feeds: race and time trial winners, and badges earned. */
  let feedCache = null;
  const feed = () => {
    if (feedCache) return feedCache;
    const out = [];
    for (const ev of events) {
      const b = built.get(ev.id);
      if (ev.status !== 'finished' || !b?.complete || b.error) continue;
      const first = b.standings[0];
      if (!first) continue;
      const at = eventEnd(ev);
      if (b.unit === 'team') {
        out.push({ id: `win:${ev.id}`, type: 'team_win', at, eventId: ev.id, eventName: ev.name, teamId: first.pilotId, name: teamById.get(first.pilotId)?.name || 'Team' });
      } else {
        const p = ev.pilots.find((x) => x.id === first.pilotId);
        if (ev.format === 'time_trial' && first.time == null) continue;
        out.push({ id: `win:${ev.id}`, type: ev.format === 'time_trial' ? 'tt_win' : 'race_win', at, eventId: ev.id, eventName: ev.name, profileId: p?.profileId ?? null, name: profileById.get(p?.profileId)?.display_name || p?.name || '?', time: first.time ?? null });
      }
    }
    const badgeItem = (kind, id, b) => ({ id: `badge:${kind}:${id}:${b.id}:${b.at}`, type: 'badge', at: b.at, badge: { icon: b.icon, name: b.name }, eventId: b.eventId ?? null, eventName: b.eventName ?? null,
      ...(kind === 'pilot' ? { profileId: id, name: profileById.get(id)?.display_name || '?' } : { teamId: id, name: teamById.get(id)?.name || 'Team' }) });
    // Everyday badges (first heat, heat winner, team player) stay on profiles, not in the news.
    const news = (b) => b.at && !FEED_SKIP.has(b.id);
    for (const p of approved) for (const b of badgeHistory('pilot', p.id)) if (news(b)) out.push(badgeItem('pilot', p.id, b));
    for (const t of teams) for (const b of badgeHistory('team', t.id)) if (news(b)) out.push(badgeItem('team', t.id, b));
    // Same moment: the race win first, then the badges it brought.
    feedCache = out.sort((a, b) => String(b.at).localeCompare(String(a.at)) || (a.type === 'badge') - (b.type === 'badge'));
    return feedCache;
  };

  return {
    teamLine: (t) => (t?.top3 != null ? `top-3 pilots ${t.top3} · all ${t.average}` : 'no pilots yet'),
    events, profiles, teams, profileById, teamById, built, ratings, ratingByKey, members, teamTable, teamStats,
    stats, pilotBadges, teamBadges, badgeHistory, feed, startRating: START_RATING, vdPilots,
    // A member's VelociDrone leaderboard entry, and the member behind a VelociDrone name.
    vdFor: (profile) => (profile?.velocidrone_name ? vdPilots.find((v) => v.name.trim().toLowerCase() === profile.velocidrone_name.trim().toLowerCase()) || null : null),
    memberForVd: (name) => profiles.find((p) => p.status === 'approved' && p.velocidrone_name && p.velocidrone_name.trim().toLowerCase() === String(name).trim().toLowerCase()) || null,
  };
}

/**
 * Replay the races in the order they were decided and note when each badge first
 * appears (and at which race). Badges marked live (leaderboard or roster based) are left out.
 */
export function raceBadgeDates(events, profiles, teams) {
  const order = events
    .filter((ev) => ev.status === 'finished' || Object.keys(ev.results || {}).length)
    .map((ev) => ({ ev, at: eventEnd(ev) }))
    .sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const pilot = new Map(), team = new Map();
  for (let i = 0; i < order.length; i++) {
    const { ev, at } = order[i];
    const L = makeLeague(order.slice(0, i + 1).map((x) => x.ev), profiles, teams, [], {}, true);
    for (const k of L.stats.keys()) for (const b of L.pilotBadges(k)) if (!b.live && !pilot.has(`${k}|${b.id}`)) pilot.set(`${k}|${b.id}`, { at, eventId: ev.id });
    for (const t of teams) for (const b of L.teamBadges(t.id)) if (!b.live && !team.has(`${t.id}|${b.id}`)) team.set(`${t.id}|${b.id}`, { at, eventId: ev.id });
  }
  return { pilot, team };
}

/**
 * What the achievement log should say now: one row per badge each member or team holds,
 * with when it was earned. The update job diffs this against the stored log.
 */
export function currentAchievements(L) {
  const rows = [];
  for (const p of L.profiles.filter((x) => x.status === 'approved')) {
    for (const b of L.pilotBadges(profileKey(p.id))) rows.push({ subject_type: 'pilot', subject_id: p.id, badge_id: b.id, name: b.name, icon: b.icon, earned_at: b.at, event_id: b.eventId });
  }
  for (const t of L.teams) for (const b of L.teamBadges(t.id)) rows.push({ subject_type: 'team', subject_id: t.id, badge_id: b.id, name: b.name, icon: b.icon, earned_at: b.at, event_id: b.eventId });
  return rows;
}
