import { fromRow } from '../../engine/index.js';
// Data layer. Two backends with the same interface:
//  - Supabase (production): Discord login, approval gate and rules enforced by the database.
//  - Demo (no Supabase configured): everything in localStorage with fake logins, so the
//    whole site can be tried before any setup.
import { createClient } from '@supabase/supabase-js';
import { createDemoBackend } from './demo.js';
import { LOGO_TYPES, checkLogo } from './logo.js';

// The project URL may be pasted with "/rest/v1/" on the end: supabase-js needs the bare project URL.
const url = (import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '').replace(/\/(rest|auth|storage)\/v1$/, '').replace(/\/+$/, '');
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
export const DEMO = !(url && anonKey);

// A failed Discord login comes back as ?error_description=… (or in the #hash): keep it to show.
function readAuthError() {
  if (typeof window === 'undefined') return null;
  const q = new URLSearchParams(window.location.search);
  const h = new URLSearchParams(window.location.hash.replace(/^#\/?/, ''));
  const msg = q.get('error_description') || h.get('error_description') || q.get('error') || null;
  if (msg) {
    const clean = new URL(window.location.href);
    ['error', 'error_code', 'error_description'].forEach((k) => clean.searchParams.delete(k));
    window.history.replaceState(null, '', clean.pathname + clean.search + (h.get('error') ? '#/' : clean.hash));
  }
  return msg ? msg.replace(/\+/g, ' ') : null;
}
let authError = readAuthError();
export const takeAuthError = () => { const e = authError; authError = null; return e; };

export const api = DEMO ? createDemoBackend() : createSupabaseBackend(createClient(url, anonKey, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true } }));

// Team logos: small PNG/JPEG/WebP files in the public "team-logos" bucket (demo: data URLs).
export { LOGO_TYPES, checkLogo };
export function logoSrc(obj) {
  const p = obj?.logo_path;
  if (!p) return null;
  if (p.startsWith('data:image/')) return p;
  if (!/^(teams|requests)\/[0-9a-f-]{36}\/[A-Za-z0-9_-]{1,40}\.(png|jpg|jpeg|webp)$/.test(p) || DEMO) return null;
  return `${url.replace(/\/+$/, '')}/storage/v1/object/public/team-logos/${p}`;
}

function createSupabaseBackend(sb) {
  const must = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const listeners = new Set();
  let recovery = false; // arrived from a "reset password" email
  const siteUrl = () => window.location.origin + window.location.pathname;
  const OAUTH_FLAG = 'frl-discord-login-started';
  // Never call Supabase inside this callback (it can deadlock the auth lock): run listeners afterwards.
  sb.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') recovery = true;
    setTimeout(() => listeners.forEach((fn) => fn()), 0);
  });

  return {
    demo: false,
    async session() {
      // The ?code= from Discord is exchanged while the client starts; keep its error if it fails.
      const init = await sb.auth.initialize();
      if (init?.error && !authError) authError = init.error.message;
      const { data } = await sb.auth.getSession();
      const here = new URL(window.location.href);
      // Login started here but came back without a code: Supabase sent the browser somewhere else
      // (usually a Site URL / Redirect URL mismatch, e.g. a missing slash at the end).
      const startedDiscord = localStorage.getItem(OAUTH_FLAG);
      localStorage.removeItem(OAUTH_FLAG);
      if (!data.session && !here.searchParams.has('code') && startedDiscord && Date.now() - Number(startedDiscord) < 15 * 60e3) {
        if (!authError) authError = `Discord login didn't come back with a login code. In Supabase → Authentication → URL Configuration, set Site URL to exactly ${window.location.origin + window.location.pathname} and add the same address under Redirect URLs.`;
      }
      if (here.searchParams.has('code')) {
        // A code that was never exchanged: the login started in another browser or an old copy of the page.
        if (!data.session && !authError) authError = 'The login could not be finished in this browser. If you just confirmed your email address, it is confirmed: log in with your email and password. Otherwise press Log in again on this page.';
        here.searchParams.delete('code');
        window.history.replaceState(window.history.state, '', here.toString());
      }
      const user = data.session?.user;
      if (!user) return null;
      const res = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
      if (res.error) throw new Error(`You're signed in, but your league profile couldn't be loaded: ${res.error.message}`);
      const profile = res.data;
      // No profile row (should not happen): treat as a pending account with no access.
      return { user, profile: profile || { id: user.id, display_name: 'Pilot', status: 'pending', roles: ['pilot'] } };
    },
    onAuthChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    async signIn() {
      localStorage.setItem(OAUTH_FLAG, String(Date.now()));
      must(await sb.auth.signInWithOAuth({ provider: 'discord', options: { redirectTo: siteUrl() } }));
    },
    // Email accounts: the address must be confirmed, then an admin approves (the database enforces both).
    async signUpEmail({ email, password, displayName, captchaToken }) {
      const data = must(await sb.auth.signUp({ email, password, options: { emailRedirectTo: siteUrl(), captchaToken, data: { display_name: displayName } } }));
      return { needsConfirm: !data.session };
    },
    async signInEmail({ email, password, captchaToken }) {
      must(await sb.auth.signInWithPassword({ email, password, options: { captchaToken } }));
    },
    async resetPassword({ email, captchaToken }) {
      must(await sb.auth.resetPasswordForEmail(email, { redirectTo: siteUrl(), captchaToken }));
    },
    async setNewPassword(password) { must(await sb.auth.updateUser({ password })); recovery = false; listeners.forEach((fn) => fn()); },
    recovery: () => recovery,
    async signOut() { await sb.auth.signOut(); },

    async siteData(key) {
      const rows = must(await sb.from('site_data').select('value').eq('key', key));
      return rows[0]?.value ?? null;
    },

    async profiles() { return must(await sb.from('profiles').select('*').order('created_at')); },
    async privateInfo() { return must(await sb.from('member_private').select('*')); },
    async updateProfile(id, patch) { return must(await sb.from('profiles').update(patch).eq('id', id).select().single()); },

    async teams() { return must(await sb.from('teams').select('*').order('name')); },
    async invites() { return must(await sb.from('team_invites').select('*').eq('status', 'pending').order('created_at')); },
    async invite(teamId, profileId, me) { return must(await sb.from('team_invites').insert({ team_id: teamId, profile_id: profileId, invited_by: me }).select().single()); },
    async respondInvite(id, accept) { must(await sb.rpc('respond_team_invite', { invite: id, accept })); },
    async cancelInvite(id) { must(await sb.rpc('cancel_team_invite', { invite: id })); },
    async removeFromTeam(profileId) { must(await sb.rpc('remove_from_team', { pilot: profileId })); },
    async saveTeam(team) {
      const { id, ...fields } = team;
      return id ? must(await sb.from('teams').update(fields).eq('id', id).select().single()) : must(await sb.from('teams').insert(fields).select().single());
    },
    async deleteTeam(id) { must(await sb.from('teams').delete().eq('id', id)); },
    async uploadLogo(kind, id, file) {
      const bad = checkLogo(file); if (bad) throw new Error(bad);
      const path = `${kind}/${id}/logo-${Date.now()}.${LOGO_TYPES[file.type]}`;
      must(await sb.storage.from('team-logos').upload(path, file, { contentType: file.type, upsert: false }));
      return path;
    },
    async setTeamLogo(teamId, path) { must(await sb.rpc('set_team_logo', { team: teamId, path })); },
    async handOverManager(profileId) { must(await sb.rpc('hand_over_team_manager', { target: profileId })); },
    async addTeamManager(profileId) { must(await sb.rpc('add_team_manager', { target: profileId })); },
    async teamRequests() { return must(await sb.from('team_requests').select('*').order('created_at', { ascending: false })); },
    async requestTeam(req) { return must(await sb.from('team_requests').insert(req).select().single()); },
    async reviewTeamRequest(id, approve) { return must(await sb.rpc('review_team_request', { request: id, approve })); },
    async cancelTeamRequest(id) { must(await sb.rpc('cancel_team_request', { request: id })); },

    // Leaderboard tracks: race managers add and edit; only admins remove (kept, restorable).
    async achievementLog() {
      const { data, error } = await sb.from('achievement_log').select('*').order('earned_at', { ascending: false }).limit(5000);
      if (error) return null; // table not created yet: badges still show, without history
      return data;
    },
    // Chat: members only (the database refuses anyone else).
    async chat(room, limit = 100) { return must(await sb.from('chat_messages').select('*').eq('room', room).order('created_at', { ascending: false }).limit(limit)).reverse(); },
    async sendChat(room, body) { return must(await sb.from('chat_messages').insert({ room, body }).select().single()); },
    async deleteChat(id) { must(await sb.from('chat_messages').delete().eq('id', id)); },
    async leaderboardTracks() { return must(await sb.from('leaderboard_tracks').select('*').order('sort').order('created_at')); },
    async addLeaderboardTrack(t) {
      const { error } = await sb.from('leaderboard_tracks').insert(t);
      if (error) throw new Error(/duplicate key/i.test(error.message) ? 'That track is already on the list. If it was removed, an admin can restore it.' : error.message);
    },
    async updateLeaderboardTrack(trackId, patch) {
      const rows = must(await sb.from('leaderboard_tracks').update(patch).eq('track_id', trackId).select('track_id'));
      if (!rows.length) throw new Error("That track couldn't be changed. Removed tracks can only be restored by an admin.");
    },
    async setLeaderboardTrackRemoved(trackId, removed) {
      const rows = must(await sb.from('leaderboard_tracks').update({ removed_at: removed ? new Date().toISOString() : null }).eq('track_id', trackId).select('track_id'));
      if (!rows.length) throw new Error('Only an admin can remove or restore a leaderboard track.');
    },

    async events() { return must(await sb.from('events').select('*, event_pilots(*)').order('starts_at')).map(fromRow); },
    async event(id) { const r = must(await sb.from('events').select('*, event_pilots(*)').eq('id', id).maybeSingle()); return r && fromRow(r); },
    async saveEvent(ev) {
      const row = toRow(ev);
      return ev.id ? must(await sb.from('events').update(row).eq('id', ev.id).select().single()) : must(await sb.from('events').insert(row).select().single());
    },
    async deleteEvent(id) { must(await sb.from('events').delete().eq('id', id)); },
    async setHeatResult(eventId, heatId, result) {
      const ev = must(await sb.from('events').select('results').eq('id', eventId).single());
      const results = { ...(ev.results || {}) };
      if (result) results[heatId] = result; else delete results[heatId];
      must(await sb.from('events').update({ results }).eq('id', eventId));
    },
    async addEntry(eventId, entry) { return must(await sb.from('event_pilots').insert({ event_id: eventId, ...entryRow(entry) }).select().single()); },
    async updateEntry(id, patch) { return must(await sb.from('event_pilots').update(entryRow(patch)).eq('id', id).select().single()); },
    async removeEntry(id) { must(await sb.from('event_pilots').delete().eq('id', id)); },
    async join(eventId, profile) { return must(await sb.from('event_pilots').insert({ event_id: eventId, profile_id: profile.id, name: profile.display_name, team_id: profile.team_id }).select().single()); },
    async leave(eventId, profileId) { must(await sb.from('event_pilots').delete().eq('event_id', eventId).eq('profile_id', profileId)); },
  };
}

function entryRow(e) {
  const out = {};
  if ('name' in e) out.name = e.name;
  if ('profileId' in e) out.profile_id = e.profileId || null;
  if ('teamId' in e) out.team_id = e.teamId || null;
  if ('seedTime' in e) out.seed_time = e.seedTime ?? null;
  return out;
}

export { fromRow };
function toRow(ev) {
  return { name: ev.name, description: ev.description || '', format: ev.format, status: ev.status, starts_at: ev.startsAt, track_id: ev.trackId || null, track_name: ev.trackName || null, team_event: !!ev.teamEvent, settings: ev.settings || {}, ...('qualifyingStatus' in ev ? { qualifying_status: ev.qualifyingStatus } : {}) };
}
