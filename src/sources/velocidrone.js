// VelociDrone leaderboard API (official docs from VelociDrone support).
//  - POST https://velocidrone.co.uk/api/leaderboard, Bearer token, one form field post_data
//    holding a query string: track_id, sim_version, offset, count, race_mode,
//    protected_track_value (1 official / 0 user track), created_after (optional,
//    'YYYY-MM-DD HH:MM:SS': only rows updated after that moment).
//  - POST https://www.velocidrone.com/api/get-official-tracks | get-sceneries | get-models
//  - Rate limits: leaderboard 6 per minute; 12 per minute shared by all endpoints.
//  - lap_time comes as "00:01:23.456".

const LEADERBOARD_BASE = 'https://velocidrone.co.uk';
const CATALOG_BASE = 'https://www.velocidrone.com';
const LEADERBOARD_GAP_MS = 10_500; // stay under 6 leaderboard calls a minute

export function createVelocidroneSource({ token, baseUrl = LEADERBOARD_BASE, catalogUrl = CATALOG_BASE, fetchImpl = fetch, retries = 3, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), pace = true }) {
  baseUrl = (baseUrl || LEADERBOARD_BASE).replace(/\/+$/, '');
  catalogUrl = (catalogUrl || CATALOG_BASE).replace(/\/+$/, '');
  let lastLeaderboardCall = 0;

  async function call(base, endpoint, form) {
    const body = new URLSearchParams(form || {});
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
      if (attempt) await sleep(lastErr?.rateLimited ? 30_000 : 2000 * 3 ** (attempt - 1));
      try {
        const res = await fetchImpl(`${base}/api/${endpoint}`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
          body,
        });
        if (res.status === 429) { const e = new Error(`${endpoint}: rate limited by VelociDrone (HTTP 429)`); e.rateLimited = true; throw e; }
        if (res.status === 401 || res.status === 403) { const e = new Error(`${endpoint}: the VelociDrone token was refused (HTTP ${res.status}). Check the VELOCIDRONE_TOKEN secret.`); e.fatal = true; throw e; }
        const type = res.headers.get('content-type') || '';
        // A bad token can come back as HTTP 200 with the HTML login page.
        if (!type.includes('json')) throw new Error(`${endpoint}: expected JSON, got ${type || 'no content type'} (HTTP ${res.status}). Check the token.`);
        const json = await res.json();
        if (!res.ok || json.success === false) throw new Error(`${endpoint}: ${json.message || 'HTTP ' + res.status}`);
        return json;
      } catch (err) {
        lastErr = err;
        if (err.fatal) break;
      }
    }
    throw lastErr;
  }

  return {
    name: 'velocidrone',
    async getLeaderboard(track, config, { createdAfter } = {}) {
      // Popular tracks have more pilots than one page: read page after page until a short one.
      const pageSize = Number(config.maxRows ?? 2000);
      const maxPages = Number(config.maxPages ?? 15);
      const out = [];
      for (let page = 0; page < maxPages; page++) {
        if (pace) {
          const wait = lastLeaderboardCall + LEADERBOARD_GAP_MS - Date.now();
          if (lastLeaderboardCall && wait > 0) await sleep(wait);
          lastLeaderboardCall = Date.now();
        }
        const q = {
          track_id: String(track.id),
          sim_version: String(config.simVersion ?? '1.16'),
          offset: String(page * pageSize),
          count: String(pageSize),
          race_mode: String(track.raceMode ?? config.raceMode ?? 6),
          protected_track_value: (track.official ?? config.officialTracks ?? true) ? '1' : '0',
        };
        // One quad class only: VelociDrone looks up the class of the given model.
        if (track.classModelId) { q.quad_class = '1'; q.model_id = String(track.classModelId); }
        if (createdAfter) q.created_after = toMysql(createdAfter);
        const json = await call(baseUrl, 'leaderboard', { post_data: new URLSearchParams(q).toString() });
        const rows = json.tracktimes || [];
        out.push(...rows);
        if (rows.length < pageSize) break;
      }
      return out.map(normalizeRow).filter((r) => r.pilot && Number.isFinite(r.time));
    },
    /** Quads and their class, for "quadClass" in config/tracks.json. */
    async getModels() {
      const json = await call(catalogUrl, 'get-models');
      return (json.models || []).map((m) => ({ id: Number(m.model_id), name: m.model_name, quadClass: m.quad_class == null ? null : String(m.quad_class) }));
    },
    async getTrackInfo() {
      const tracks = await call(catalogUrl, 'get-official-tracks');
      let sceneName = new Map();
      try {
        const sceneries = await call(catalogUrl, 'get-sceneries');
        sceneName = new Map((sceneries.sceneries || []).map((s) => [Number(s.scenery_id), s.scenery_name]));
      } catch { /* names are optional */ }
      return new Map((tracks.tracks || []).map((t) => [Number(t.track_id), { name: t.track_name, scenery: sceneName.get(Number(t.scenery_id)) || null, type: t.type ?? null }]));
    },
  };
}

export function normalizeRow(r) {
  return {
    pilot: String(r.playername ?? '').trim(),
    userId: r.user_id != null ? Number(r.user_id) : null,
    time: parseLapTime(r.lap_time),
    model: r.model_name ?? null,
    country: r.country ?? null,
    simVersion: r.sim_version ?? null,
    device: r.device_type ?? null,
    setAt: toIso(r.updated_at || r.created_at),
  };
}

/** "00:01:23.456", "1:23.456" or "83.456" -> seconds. */
export function parseLapTime(v) {
  if (typeof v === 'number') return v;
  const s = String(v ?? '').trim();
  const parts = s.split(':');
  if (parts.length > 1 && parts.length <= 3 && parts.every((p) => /^\d+(\.\d+)?$/.test(p))) {
    return parts.reduce((total, p) => total * 60 + Number(p), 0);
  }
  return s === '' ? NaN : Number(s);
}

/** VelociDrone dates have no time zone; treat them as UTC. */
function toIso(v) {
  if (!v) return null;
  const d = new Date(String(v).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? '' : 'Z'));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** ISO time -> MySQL 'YYYY-MM-DD HH:MM:SS' (UTC) for created_after. */
export function toMysql(iso) {
  return new Date(iso).toISOString().slice(0, 19).replace('T', ' ');
}

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');

/** Find a track in the official list by name: exact (ignoring case, spaces and dashes) first, then partial. */
export function findTrack(catalog, name) {
  const want = norm(name);
  const all = [...catalog].map(([id, info]) => ({ id, ...info }));
  const exact = all.filter((t) => norm(t.name) === want);
  const partial = exact.length ? exact : all.filter((t) => norm(t.name).includes(want));
  return { match: partial[0] || null, candidates: partial };
}
