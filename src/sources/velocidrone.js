// VelociDrone token API. Undocumented: shapes inferred from the FPVBattle project.
// POST https://velocidrone.co.uk/api/leaderboard, Bearer token, form field post_data.

const DEFAULT_BASE = 'https://velocidrone.co.uk';

export function createVelocidroneSource({ token, baseUrl = DEFAULT_BASE, fetchImpl = fetch, retries = 3 }) {
  baseUrl = (baseUrl || DEFAULT_BASE).replace(/\/+$/, '');

  async function call(endpoint, form) {
    const body = new URLSearchParams(form || {});
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 2000 * 3 ** (attempt - 1)));
      try {
        const res = await fetchImpl(`${baseUrl}/api/${endpoint}`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
          body,
        });
        const type = res.headers.get('content-type') || '';
        // A bad token can come back as HTTP 200 with the HTML login page.
        if (!type.includes('json')) throw new Error(`${endpoint}: expected JSON, got ${type || 'no content type'} (HTTP ${res.status}). Check the token.`);
        const json = await res.json();
        if (!res.ok || json.success === false) throw new Error(`${endpoint}: ${json.message || 'HTTP ' + res.status}`);
        return json;
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr;
  }

  return {
    name: 'velocidrone',
    async getLeaderboard(track, config) {
      const postData = new URLSearchParams({
        track_id: String(track.id),
        sim_version: String(config.simVersion ?? '1.16'),
        offset: '0',
        count: String(config.maxRows ?? 2000),
        race_mode: String(config.raceMode ?? 6),
      }).toString();
      const json = await call('leaderboard', { post_data: postData });
      return (json.tracktimes || []).map(normalizeRow).filter((r) => r.pilot && Number.isFinite(r.time));
    },
    async getTrackInfo() {
      const [tracks, sceneries] = await Promise.all([call('get-official-tracks'), call('get-sceneries')]);
      const sceneName = new Map((sceneries.sceneries || []).map((s) => [Number(s.scenery_id), s.scenery_name]));
      return new Map((tracks.tracks || []).map((t) => [Number(t.track_id), { name: t.track_name, scenery: sceneName.get(Number(t.scenery_id)) }]));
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

export function parseLapTime(v) {
  if (typeof v === 'number') return v;
  const s = String(v ?? '').trim();
  const m = s.match(/^(\d+):(\d+(?:\.\d+)?)$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  return s === '' ? NaN : Number(s);
}

function toIso(v) {
  if (!v) return null;
  const d = new Date(String(v).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? '' : 'Z'));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
