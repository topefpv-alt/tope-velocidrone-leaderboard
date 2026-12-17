// Demo backend: a fake database in localStorage, seeded with pilots, teams and
// events at different stages, so every page can be tried before Supabase is set up.
import { buildEvent } from '../../engine/index.js';
import { checkLogo } from './logo.js';

const KEY = 'vd-demo-db-v8';
const SESSION = 'vd-demo-session';
const uid = () => crypto.randomUUID();
const clone = (x) => JSON.parse(JSON.stringify(x));

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const NAMES = ['Tomass', 'VoltViper', 'NeonDrift', 'Kestrel', 'GhostLine', 'RipCord', 'Apex_FPV', 'Lumen', 'SkyForge', 'TurboTuna', 'Mirage', 'Halcyon', 'Pyro', 'Zenith', 'Quantum', 'Nightjar', 'Static', 'Brisk', 'Cinder', 'Flicker', 'Gale', 'Jolt', 'Kinetic', 'Orbit'];
const COUNTRIES = ['LV', 'GB', 'DE', 'UA', 'PL', 'US', 'SE', 'NL', 'FR', 'LT', 'EE', 'FI'];
const TEAMS = [
  { name: 'Neon Wasps', tag: 'NW', color: '#ff3d81' },
  { name: 'Volt Owls', tag: 'VO', color: '#20e3b2' },
  { name: 'Night Shift', tag: 'NS', color: '#8b5cff' },
  { name: 'Blue Thunder', tag: 'BT', color: '#3aa0ff' },
];

function seed() {
  const r = rng(42);
  const now = Date.now();
  const day = 864e5;
  const teams = TEAMS.map((t) => ({ id: uid(), ...t, created_at: new Date(now - 60 * day).toISOString() }));
  const profiles = NAMES.map((name, i) => ({
    id: uid(), display_name: name, avatar_url: null, discord_name: name.toLowerCase(),
    velocidrone_name: name, country: COUNTRIES[i % COUNTRIES.length], team_id: teams[i % 4].id,
    roles: i === 0 ? ['pilot', 'admin'] : i === 5 ? ['pilot', 'race_manager'] : ['pilot'], status: 'approved', created_at: new Date(now - (60 - i) * day).toISOString(),
    skill: i === 0 ? 0.8 : r(),
  }));
  profiles.push(
    { id: uid(), display_name: 'SkyRipper', discord_name: 'skyripper', status: 'pending', roles: ['pilot'], country: 'LV', created_at: new Date(now - 3600e3).toISOString() },
    { id: uid(), display_name: 'FreshProp', discord_name: 'freshprop', status: 'pending', roles: ['pilot'], country: 'GB', created_at: new Date(now - 7200e3).toISOString() },
  );
  // One manager per team; one open invite for the demo admin.
  teams.forEach((t, i) => { profiles[i + 1].roles = ['pilot', 'team_manager']; profiles[i + 1].team_id = t.id; });
  const approved = profiles.filter((p) => p.status === 'approved');
  const invites = [{ id: uid(), team_id: teams[1].id, profile_id: profiles[0].id, invited_by: profiles[2].id, status: 'pending', created_at: new Date(now - 5 * 3600e3).toISOString() }];

  const mkEvent = (fields, count, opts = {}) => {
    const pool = [...approved].sort(() => r() - 0.5).slice(0, count);
    const ev = {
      id: uid(), description: '', settings: {}, results: {}, trackId: 2207, trackName: 'Track 2207', teamEvent: false, ...fields,
      pilots: pool.map((p) => ({ id: uid(), profileId: p.id, name: p.display_name, team: p.team_id, seedTime: opts.seeded === false ? undefined : +(58 + (1 - p.skill) * 9 + r() * 1.5).toFixed(3), skill: p.skill })),
    };
    if (opts.play) play(ev, opts.play, r);
    ev.pilots.forEach((p) => delete p.skill);
    return ev;
  };

  const events = [
    mkEvent({ name: 'Spring Points Series · Round 1', format: 'points', status: 'finished', startsAt: new Date(now - 21 * day).toISOString(), settings: { heatSize: 4, rounds: 4, badge: { name: 'Spring Series 2026', icon: '🌱' } }, description: 'Four rounds, mixed line-ups, points for every finish.' }, 12, { play: Infinity }),
    mkEvent({ name: 'Winter Bump-Up Cup', format: 'bump_up', status: 'finished', startsAt: new Date(now - 7 * day).toISOString(), settings: { bracketSize: 4, bumpCount: 2, heatsPerBracket: 3 }, description: 'Qualify, then fight your way up from the bottom bracket. Top 2 of every bracket bump up.' }, 16, { play: Infinity }),
    mkEvent({ name: 'Friday Night Elimination', format: 'single_elim', status: 'live', startsAt: new Date(now - 2 * 3600e3).toISOString(), settings: { heatSize: 4, advanceCount: 2 }, description: 'Heats of four, top two go through. Live now.' }, 16, { play: 5 }),
    mkEvent({ name: 'Team Clash #3', format: 'points', status: 'open', teamEvent: true, startsAt: new Date(now + 3 * day).toISOString(), settings: { heatSize: 4, rounds: 3 }, description: 'Four teams, three rounds. Every finish scores for your team.', trackId: 1387, trackName: 'Track 1387' }, 12, { seeded: false }),
    mkEvent({ name: 'Team Relay Night #1', format: 'round_robin', status: 'finished', teamEvent: true, startsAt: new Date(now - 4 * day).toISOString(), settings: { relay: true, teamSize: 3, heatSize: 2, rounds: 1 }, description: 'VelociDrone team relays, three pilots a team: every team meets every team.' }, 20, { play: Infinity }),
    mkEvent({ name: 'Team Relay Night #2', format: 'single_elim', status: 'live', teamEvent: true, startsAt: new Date(now - 20 * 60e3).toISOString(), settings: { relay: true, teamSize: 3, heatSize: 2, advanceCount: 1 }, description: 'Team relay knockout: two teams per heat, the winner goes through.' }, 20, { play: 1 }),
    mkEvent({ name: 'Double Trouble Cup', format: 'double_elim', status: 'live', startsAt: new Date(now - 90 * 60e3).toISOString(), settings: { heatSize: 4, advanceCount: 2 }, description: 'Lose once and you drop to the losers bracket. Lose twice and you are out.' }, 16, { play: 8 }),
    mkEvent({ name: 'Bump-Up Open #2', format: 'bump_up', status: 'open', startsAt: new Date(now + 9 * day).toISOString(), settings: { bracketSize: 4, bumpCount: 2, heatsPerBracket: 3 }, description: 'Sign up now. Seeding from Track 2207 lap times.' }, 9, { seeded: false }),
    mkEvent({ name: 'Time Trial: Mock Track A', format: 'time_trial', status: 'live', startsAt: new Date(now - 1 * day).toISOString(), trackId: 1001, trackName: 'Mock Track A', description: 'Best lap by Sunday night wins.',
      settings: { qualifying: { sync: true, opensAt: new Date(now - 1 * day).toISOString(), closesAt: new Date(now + 2 * day).toISOString() } },
      qualifyingStatus: { lastSyncAt: new Date(now - 4 * 60e3).toISOString(), matched: 14 } }, 14),
  ];
  const requests = [{ id: uid(), requested_by: profiles[14].id, name: 'Prop Wash', tag: 'PW', color: '#ffb020', logo_path: null, note: 'Three of us from the Tuesday lobby want our own squad.', status: 'pending', created_at: new Date(now - 2 * 3600e3).toISOString() }];
  return { teams, invites, requests, profiles: profiles.map(({ skill, ...p }) => p), events };
}

/** Fill in heat results: better skill tends to win, with some luck. */
function play(ev, maxHeats, r) {
  const skill = new Map(ev.pilots.map((p) => [p.id, p.skill]));
  // Team relays race teams: a team is as good as its pilots on average.
  for (const p of ev.pilots) if (p.team && !skill.has(p.team)) { const crew = ev.pilots.filter((x) => x.team === p.team); skill.set(p.team, crew.reduce((n, x) => n + x.skill, 0) / crew.length); }
  const relayLegs = (id) => (ev.settings?.relay ? ev.pilots.filter((x) => x.team === id).length : 1);
  for (let n = 0; n < maxHeats; n++) {
    const built = buildEvent(ev);
    if (!built.nextHeat) break;
    const order = [...built.nextHeat.slots].sort((a, b) => (skill.get(b) + r() * 0.6) - (skill.get(a) + r() * 0.6));
    ev.results[built.nextHeat.id] = {
      completedAt: new Date(Date.parse(ev.startsAt) + n * 6 * 60e3).toISOString(),
      entries: (() => {
        // Faster finishers have faster times.
        const times = order.map((pilotId, i) => +(relayLegs(pilotId) * (57 + i * 0.6 + (1 - skill.get(pilotId)) * 6 + r() * 2)).toFixed(3)).sort((a, b) => a - b);
        return order.map((pilotId, i) => ({ pilotId, position: i + 1, time: times[i] }));
      })(),
    };
  }
}

export function createDemoBackend() {
  let db = null;
  const load = () => {
    if (db) return db;
    try { db = JSON.parse(localStorage.getItem(KEY)); } catch { db = null; }
    if (!db) { db = seed(); save(); }
    return db;
  };
  const save = () => localStorage.setItem(KEY, JSON.stringify(db));
  const listeners = new Set();
  const notify = () => listeners.forEach((fn) => fn());
  const wait = (v) => new Promise((res) => setTimeout(() => res(clone(v)), 60));
  const find = (list, id) => { const x = list.find((i) => i.id === id); if (!x) throw new Error('Not found'); return x; };
  const cache = new Map();
  const demoSiteData = async (key) => {
    if (!cache.has(key)) {
      const file = key.replace(/[^a-z0-9-]+/gi, '_');
      cache.set(key, fetch(`demo/${file}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
    }
    return clone(await cache.get(key));
  };

  return {
    demo: true,
    async session() {
      const id = localStorage.getItem(SESSION);
      if (!id) return null;
      const profile = load().profiles.find((p) => p.id === id);
      return profile ? wait({ user: { id }, profile }) : null;
    },
    onAuthChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    async signIn(as = 'admin') {
      const d = load();
      let p;
      if (as === 'pending') {
        p = { id: uid(), display_name: 'You (new pilot)', discord_name: 'you', status: 'pending', roles: ['pilot'], created_at: new Date().toISOString() };
        d.profiles.push(p); save();
      } else if (as === 'manager') p = d.profiles.find((x) => x.roles?.includes('team_manager'));
      else if (as === 'race') p = d.profiles.find((x) => x.roles?.includes('race_manager'));
      else p = d.profiles.find((x) => x.roles?.includes('admin'));
      localStorage.setItem(SESSION, p.id);
      notify();
    },
    async signOut() { localStorage.removeItem(SESSION); notify(); },
    async resetDemo() { localStorage.removeItem(KEY); localStorage.removeItem(SESSION); db = null; notify(); },

    siteData: demoSiteData,

    async profiles() { return wait(load().profiles); },
    async privateInfo() { return wait(load().profiles.map((p) => ({ id: p.id, discord_name: p.discord_name }))); },
    async updateProfile(id, patch) {
      const d = load();
      const vd = patch.velocidrone_name?.toLowerCase();
      if (vd && d.profiles.some((o) => o.id !== id && o.velocidrone_name?.toLowerCase() === vd)) throw new Error('duplicate key value violates unique constraint "profiles_velocidrone_name_unique"');
      const p = find(d.profiles, id); Object.assign(p, patch); save(); notify(); return wait(p);
    },

    async teams() { return wait([...load().teams].sort((a, b) => a.name.localeCompare(b.name))); },
    async saveTeam(team) {
      const d = load();
      if (team.id) Object.assign(find(d.teams, team.id), team); else d.teams.push({ ...team, id: uid(), created_at: new Date().toISOString() });
      save(); return wait(team);
    },
    async invites() { return wait((load().invites || []).filter((i) => i.status === 'pending')); },
    async invite(teamId, profileId, me) {
      const d = load(); d.invites = d.invites || [];
      if (d.invites.some((i) => i.team_id === teamId && i.profile_id === profileId && i.status === 'pending')) throw new Error('That pilot already has an invite from this team.');
      const inv = { id: uid(), team_id: teamId, profile_id: profileId, invited_by: me, status: 'pending', created_at: new Date().toISOString() };
      d.invites.push(inv); save(); return wait(inv);
    },
    async respondInvite(id, accept) {
      const d = load(); const inv = find(d.invites || [], id);
      const p = find(d.profiles, inv.profile_id);
      if (accept && p.roles?.includes('team_manager')) throw new Error('Team managers change teams through an admin');
      inv.status = accept ? 'accepted' : 'declined';
      if (accept) { p.team_id = inv.team_id; d.invites.forEach((i) => { if (i.profile_id === p.id && i.status === 'pending') i.status = 'cancelled'; }); }
      save(); notify();
    },
    async cancelInvite(id) { const inv = find(load().invites || [], id); inv.status = 'cancelled'; save(); },
    async removeFromTeam(profileId) { const p = find(load().profiles, profileId); p.team_id = null; save(); notify(); },
    async uploadLogo(_kind, _id, file) {
      const bad = checkLogo(file); if (bad) throw new Error(bad);
      return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(new Error('Could not read the image')); r.readAsDataURL(file); });
    },
    async setTeamLogo(teamId, path) { find(load().teams, teamId).logo_path = path; save(); notify(); },
    async handOverManager(profileId) {
      const d = load(); const me = find(d.profiles, localStorage.getItem(SESSION)); const t = find(d.profiles, profileId);
      if (!me.roles.includes('team_manager') || !me.team_id) throw new Error('Only a team manager can hand over the team');
      if (t.team_id !== me.team_id || t.id === me.id) throw new Error('The new manager has to be an approved pilot in your team');
      t.roles = [...new Set([...t.roles, 'team_manager'])]; me.roles = me.roles.filter((r) => r !== 'team_manager'); save(); notify();
    },
    async addTeamManager(profileId) {
      const d = load(); const me = find(d.profiles, localStorage.getItem(SESSION)); const t = find(d.profiles, profileId);
      const admin = me.roles.includes('admin');
      if (!t.team_id || !(admin || (me.roles.includes('team_manager') && me.team_id === t.team_id))) throw new Error('Only a manager of this team can add managers');
      t.roles = [...new Set([...t.roles, 'team_manager'])]; save(); notify();
    },
    async teamRequests() {
      const d = load(); const me = localStorage.getItem(SESSION); const admin = d.profiles.find((p) => p.id === me)?.roles?.includes('admin');
      return wait((d.requests || []).filter((r) => admin || r.requested_by === me).sort((a, b) => b.created_at.localeCompare(a.created_at)));
    },
    async requestTeam(req) {
      const d = load(); d.requests = d.requests || []; const me = localStorage.getItem(SESSION);
      if (d.requests.some((r) => r.requested_by === me && r.status === 'pending')) throw new Error('You already have a team request waiting.');
      const r = { id: uid(), requested_by: me, status: 'pending', created_at: new Date().toISOString(), note: '', ...req };
      d.requests.push(r); save(); return wait(r);
    },
    async reviewTeamRequest(id, approve) {
      const d = load(); const r = find(d.requests || [], id);
      if (r.status !== 'pending') throw new Error('Request not found');
      if (d.teams.some((t) => t.name.toLowerCase() === r.name.toLowerCase())) throw new Error('A team with that name already exists');
      r.status = approve ? 'approved' : 'rejected'; r.reviewed_at = new Date().toISOString();
      if (!approve) { save(); return null; }
      const team = { id: uid(), name: r.name, tag: r.tag || null, color: r.color, logo_path: r.logo_path || null, created_at: r.reviewed_at };
      d.teams.push(team); r.team_id = team.id;
      const p = find(d.profiles, r.requested_by); p.team_id = team.id; p.roles = [...new Set([...p.roles, 'team_manager'])];
      save(); notify(); return team.id;
    },
    async cancelTeamRequest(id) { const r = find(load().requests || [], id); r.status = 'cancelled'; save(); },
    async achievementLog() { return null; },
    async chat(room, limit = 100) {
      const d = load();
      return wait((d.chat || []).filter((m) => m.room === room).slice(-limit));
    },
    async sendChat(room, body) {
      const d = load();
      const me = d.profiles.find((p) => p.id === localStorage.getItem(SESSION));
      if (!me || me.status !== 'approved') throw new Error('Only approved members can chat.');
      const text = String(body || '').trim();
      if (!text || text.length > 500) throw new Error('A message is 1 to 500 characters.');
      d.chat = d.chat || [];
      if (d.chat.some((m) => m.profile_id === me.id && Date.now() - Date.parse(m.created_at) < 5000)) throw new Error('Slow down: one message every 5 seconds.');
      const m = { id: Date.now(), room, profile_id: me.id, body: text, created_at: new Date().toISOString() };
      d.chat.push(m); save();
      return wait(m);
    },
    async deleteChat(id) {
      const d = load();
      const me = d.profiles.find((p) => p.id === localStorage.getItem(SESSION));
      const m = (d.chat || []).find((x) => x.id === id);
      if (!m) return;
      if (m.profile_id !== me?.id && !me?.roles?.includes('admin')) throw new Error('You can delete only your own messages.');
      d.chat = d.chat.filter((x) => x.id !== id); save();
    },
    async leaderboardTracks() {
      const d = load();
      if (!d.lbTracks) {
        const meta = await demoSiteData('meta');
        d.lbTracks = (meta?.tracks || []).map((t, i) => ({ track_id: Number(t.id), name: t.name, official: t.official ?? true, race_mode: t.raceMode ?? 6, quad_class: t.quadClass || null, sort: i, removed_at: null, created_at: new Date().toISOString() }));
        save();
      }
      return wait(d.lbTracks);
    },
    async addLeaderboardTrack(t) {
      const d = load(); d.lbTracks ||= [];
      if (d.lbTracks.some((x) => x.track_id === Number(t.track_id))) throw new Error('That track is already on the list. If it was removed, an admin can restore it.');
      if (d.lbTracks.filter((x) => !x.removed_at).length >= 12) throw new Error('At most 12 leaderboard tracks at a time. Ask an admin to remove one first.');
      d.lbTracks.push({ sort: 0, ...t, track_id: Number(t.track_id), removed_at: null, created_at: new Date().toISOString() }); save(); return wait(null);
    },
    async updateLeaderboardTrack(trackId, patch) { const x = (load().lbTracks || []).find((t) => t.track_id === trackId); if (!x || x.removed_at) throw new Error("That track couldn't be changed."); Object.assign(x, patch); save(); return wait(null); },
    async setLeaderboardTrackRemoved(trackId, removed) {
      const me = load().profiles.find((p) => p.id === localStorage.getItem(SESSION));
      if (!me?.roles?.includes('admin')) throw new Error('Only an admin can remove or restore a leaderboard track.');
      const x = (load().lbTracks || []).find((t) => t.track_id === trackId); x.removed_at = removed ? new Date().toISOString() : null; save(); return wait(null);
    },
    async deleteTeam(id) { const d = load(); d.teams = d.teams.filter((t) => t.id !== id); d.profiles.forEach((p) => { if (p.team_id === id) p.team_id = null; }); save(); },

    async events() { return wait([...load().events].sort((a, b) => a.startsAt.localeCompare(b.startsAt))); },
    async event(id) { return wait(load().events.find((e) => e.id === id) || null); },
    async saveEvent(ev) {
      const d = load();
      const { pilots, results, ...fields } = ev;
      if (ev.id) { Object.assign(find(d.events, ev.id), fields); save(); return wait(find(d.events, ev.id)); }
      const created = { ...fields, id: uid(), pilots: [], results: {} };
      d.events.push(created); save(); return wait(created);
    },
    async deleteEvent(id) { const d = load(); d.events = d.events.filter((e) => e.id !== id); save(); },
    async setHeatResult(eventId, heatId, result) {
      const ev = find(load().events, eventId);
      if (result) ev.results[heatId] = result; else delete ev.results[heatId];
      save();
    },
    async addEntry(eventId, entry) { const ev = find(load().events, eventId); const e = { id: uid(), ...entry }; ev.pilots.push(e); save(); return wait(e); },
    async updateEntry(id, patch) {
      for (const ev of load().events) { const e = ev.pilots.find((p) => p.id === id); if (e) { Object.assign(e, patch); save(); return wait(e); } }
      throw new Error('Not found');
    },
    async removeEntry(id) { for (const ev of load().events) ev.pilots = ev.pilots.filter((p) => p.id !== id); save(); },
    async join(eventId, profile) { return this.addEntry(eventId, { profileId: profile.id, name: profile.display_name, team: profile.team_id }); },
    async leave(eventId, profileId) { const ev = find(load().events, eventId); ev.pilots = ev.pilots.filter((p) => p.profileId !== profileId); save(); },
  };
}
