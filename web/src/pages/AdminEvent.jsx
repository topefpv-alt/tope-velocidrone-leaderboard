import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useAsync, formatTime, dateTime } from '../lib.js';
import { buildEvent, FORMATS, settingsFor, heatsStartAt } from '../../../engine/index.js';
import { ErrorBox, Loading, StatusBadge } from '../components/ui.jsx';
import { ResultModal } from '../components/ResultModal.jsx';
import { raceView } from '../league.js';

import { toLeagueInput as toLocal, fromLeagueInput, leagueClock } from '../lib.js';
import { TrackIdHelp } from '../components/TrackIdHelp.jsx';
import { OPEN, classTitle, raceClassId, trackClassId } from '../classes.js';
import { ClassTag } from '../components/ClassTag.jsx';
const SETTING_FIELDS = {
  bump_up: [['bracketSize', 'Pilots per bracket', 2, 8], ['bumpCount', 'Bump up from each bracket', 1, 6], ['heatsPerBracket', 'Heats per bracket', 1, 6]],
  single_elim: [['heatSize', 'Pilots per heat', 2, 8], ['advanceCount', 'Advance from each heat', 1, 6]],
  points: [['heatSize', 'Pilots per heat', 2, 8], ['rounds', 'Rounds', 1, 12]],
  round_robin: [['heatSize', 'Pilots per heat', 2, 8], ['rounds', 'Times through (everyone meets everyone each time)', 1, 6]],
  double_elim: [['heatSize', 'Pilots per heat', 2, 8], ['advanceCount', 'Advance from each heat', 1, 4]],
  time_trial: [],
};

/** The qualifying window the form describes: N minutes from the race start, or custom times. */
function qualifyingWindow(form) {
  const what = form.format === 'time_trial' ? 'the time trial' : 'qualifying';
  if (form.format !== 'time_trial' && form.q.mode === 'length') {
    const minutes = Math.round(Number(form.q.minutes));
    const opensAt = fromLeagueInput(form.startsLocal);
    if (!opensAt) return { error: 'Set when the race starts.' };
    if (!(minutes >= 5 && minutes <= 1440)) return { error: 'Qualifying length is 5 to 1440 minutes.' };
    return { opensAt, closesAt: new Date(Date.parse(opensAt) + minutes * 60e3).toISOString(), minutes };
  }
  const opensAt = fromLeagueInput(form.q.opensLocal);
  const closesAt = fromLeagueInput(form.q.closesLocal);
  if (!opensAt || !closesAt) return { error: `Set when ${what} opens and closes.` };
  if (closesAt <= opensAt) return { error: `${what[0].toUpperCase() + what.slice(1)} has to close after it opens.` };
  return { opensAt, closesAt };
}

/** The race's timeline as the form stands: qualifying, then heats. */
function RacePlan({ form }) {
  if (form.format === 'time_trial') return null;
  const w = qualifyingWindow(form);
  if (w.error) return null;
  const start = fromLeagueInput(form.startsLocal);
  const heats = heatsStartAt({ format: form.format, startsAt: start, settings: { qualifying: { sync: true, closesAt: w.closesAt } } });
  return (
    <ol className="race-plan">
      <li><b>{leagueClock(w.opensAt)}–{leagueClock(w.closesAt)}</b> Qualifying</li>
      <li><b>{leagueClock(heats)}</b> Heats start (5 minutes after qualifying)</li>
    </ol>
  );
}

export default function AdminEvent() {
  const { id } = useParams();
  const isNew = id === 'new';
  const nav = useNavigate();
  const auth = useAuth();
  const data = useAsync(async () => {
    const [event, profiles, teams, meta, listed, catalog] = await Promise.all([isNew ? null : api.event(id), api.profiles(), api.teams(), api.siteData('meta'), api.leaderboardTracks().catch(() => []), api.siteData('vd-catalog').catch(() => null)]);
    // Every active leaderboard track, also ones added since the last leaderboard update.
    const tracks = [...(meta?.tracks || [])];
    for (const t of listed || []) {
      if (t.removed_at || tracks.some((x) => String(x.id) === String(t.track_id))) continue;
      tracks.push({ id: t.track_id, name: t.name, official: t.official !== false, raceMode: t.race_mode, quadClassId: t.quad_class || null });
    }
    const classes = [...new Set((catalog?.models || []).map((m) => m.quadClass).filter((c) => c != null).map(String))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .map((c) => ({ id: c, quads: catalog.models.filter((m) => String(m.quadClass) === c).map((m) => m.name) }));
    return { event, profiles: profiles.filter((p) => p.status === 'approved'), teams, tracks, classes };
  }, [id]);
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);
  const [heat, setHeat] = useState(null);

  useEffect(() => {
    if (!data.data) return;
    const e = data.data.event;
    const q = e?.settings?.qualifying;
    // Qualifying is usually "the first N minutes from the race start"; a custom window is still possible.
    const byLength = q?.sync ? Number.isFinite(q.minutes) : e?.format !== 'time_trial';
    const qForm = { sync: !!q?.sync, autoJoin: !!q?.autoJoin, mode: byLength ? 'length' : 'custom', minutes: q?.minutes ?? 40, opensLocal: q?.opensAt ? toLocal(q.opensAt) : '', closesLocal: q?.closesAt ? toLocal(q.closesAt) : '' };
    const listed = (id) => data.data.tracks.some((t) => String(t.id) === String(id));
    setForm(e ? {
      ...e, settings: settingsFor(e), startsLocal: toLocal(e.startsAt), q: qForm,
      quadClass: raceClassId(e, data.data.tracks) || OPEN,
      t2: e.settings?.track2 ? { id: String(e.settings.track2.id), name: e.settings.track2.name || '', custom: e.settings.track2.official === false, other: !listed(e.settings.track2.id) } : { id: '', name: '', custom: false, other: false },
      trackOther: !!e.trackId && !listed(e.trackId), trackTba: !e.trackId && e.trackName === 'TBA', trackCustom: e.settings?.trackOfficial === false, relay: e.settings?.relay === true,
    } : {
      relay: false, quadClass: trackClassId(data.data.tracks[0]) || OPEN, t2: { id: '', name: '', custom: false, other: false },
      q: qForm, trackOther: false, trackCustom: true,
      name: '', description: '', format: 'bump_up', status: 'draft', teamEvent: false, trackId: data.data.tracks[0]?.id || '', trackName: data.data.tracks[0]?.name || '',
      settings: { ...FORMATS.bump_up.defaults }, startsLocal: toLocal(new Date(new Date(Date.now() + 3 * 864e5).setMinutes(0, 0, 0)).toISOString()),
    });
  }, [data.data]);

  if (data.loading && !data.data) return <Loading />;
  if (data.error) return <ErrorBox error={data.error} />;
  if (!form) return null;
  const { event, profiles, teams, tracks } = data.data;
  if (!isNew && !event) return <div className="notice">Race not found.</div>;

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setSetting = (k, v) => setForm((f) => ({ ...f, settings: { ...f.settings, [k]: v } }));
  const changeFormat = (fmt) => setForm((f) => ({ ...f, format: fmt, relay: fmt !== 'time_trial' && f.relay, settings: { ...FORMATS[fmt].defaults, ...(f.settings.teamSize ? { teamSize: f.settings.teamSize } : {}), ...(f.settings.badge ? { badge: f.settings.badge } : {}) } }));
  const relay = form.relay && form.format !== 'time_trial';
  // In a team relay the racers are teams, so "pilots per heat" means teams per heat.
  const fieldLabel = (label) => (relay ? label.replace(/^Pilots/, 'Teams').replace('everyone meets everyone', 'every team meets every team') : label);

  const save = async (e) => {
    e?.preventDefault(); setError(null);
    if (!form.name.trim()) return setError('Give the race a name.');
    const s = form.settings;
    if (form.format === 'bump_up' && Number(s.bumpCount) >= Number(s.bracketSize)) return setError('Bump-up count must be smaller than the bracket size.');
    if (form.format === 'single_elim' && Number(s.advanceCount) >= Number(s.heatSize)) return setError('Advance count must be smaller than the heat size.');
    if (form.format === 'double_elim' && Number(s.advanceCount) * 2 > Number(s.heatSize)) return setError('Double elimination: advance count can be at most half the heat size, so the grand final fits the top finishers of both brackets.');
    const track = form.trackOther ? null : tracks.find((t) => String(t.id) === String(form.trackId));
    if (form.trackOther && !/^[1-9][0-9]{0,8}$/.test(String(form.trackId || '').trim())) return setError('Enter the VelociDrone track id (a number).');
    const numeric = Object.fromEntries(Object.entries(s).filter(([k]) => !['qualifying', 'trackOfficial', 'relay', 'teamSize', 'badge', 'quadClass', 'track2'].includes(k)).map(([k, v]) => [k, Array.isArray(v) ? v : Number(v)]));
    const badgeName = String(s.badge?.name || '').trim().slice(0, 40);
    if (badgeName) numeric.badge = { name: badgeName, icon: Array.from(String(s.badge?.icon || '').trim()).slice(0, 2).join('') || '🎖️' };
    numeric.quadClass = form.quadClass && form.quadClass !== OPEN ? String(form.quadClass) : OPEN;
    // Time trial on two tracks: the second track (placing by the sum of both times).
    if (form.format === 'time_trial' && form.t2?.id) {
      const id2 = String(form.t2.id).trim();
      if (!/^[1-9][0-9]{0,8}$/.test(id2)) return setError('Second track: enter the VelociDrone track id (a number).');
      if (id2 === String(form.trackId)) return setError('The second track must be a different track.');
      if (!form.trackId) return setError('Pick the first track before adding a second one.');
      const known2 = form.t2.other ? null : tracks.find((t) => String(t.id) === id2);
      numeric.track2 = { id: Number(id2), name: (known2?.name || form.t2.name || `Track ${id2}`).trim().slice(0, 80), official: known2 ? known2.official !== false : !form.t2.custom };
    }
    if (relay) { numeric.relay = true; numeric.teamSize = Math.min(8, Math.max(1, Number(s.teamSize) || 3)); }
    // Custom tracks need VelociDrone's "user track" flag when the times are read.
    if (form.trackOther) numeric.trackOfficial = !form.trackCustom;
    else if (track?.official === false) numeric.trackOfficial = false;
    let qualifyingStatus;
    if (form.q.sync) {
      // With the track TBA the window can be set up now: times are read once the track is picked.
      if (!form.trackId && !form.trackTba) return setError('Pick the track for qualifying, or choose TBA if it is announced later.');
      const what = form.format === 'time_trial' ? 'The time trial' : 'Qualifying';
      const win = qualifyingWindow(form);
      if (win.error) return setError(win.error);
      const { opensAt, closesAt } = win;
      numeric.qualifying = { sync: true, opensAt, closesAt, ...(win.minutes ? { minutes: win.minutes } : {}), ...(form.format === 'time_trial' && form.q.autoJoin ? { autoJoin: true } : {}) };
      const old = event?.settings?.qualifying;
      // A new window (or a new track) starts the sync again.
      if (!old?.sync || old.opensAt !== opensAt || old.closesAt !== closesAt || String(event?.trackId) !== String(form.trackId) || String(event?.settings?.track2?.id ?? '') !== String(numeric.track2?.id ?? '')) qualifyingStatus = null;
    } else if (event?.settings?.qualifying) {
      qualifyingStatus = null;
    }
    const payload = { id: isNew ? undefined : event.id, name: form.name.trim(), description: form.description, format: form.format, status: form.status, startsAt: fromLeagueInput(form.startsLocal) || new Date().toISOString(), trackId: form.trackId ? Number(String(form.trackId).trim()) : null, trackName: track?.name || (form.trackOther ? (form.trackName || '').trim().slice(0, 80) || null : form.trackTba ? 'TBA' : null), teamEvent: relay, settings: numeric, ...(qualifyingStatus !== undefined ? { qualifyingStatus } : {}) };
    try {
      if (!isNew && event.format !== form.format && Object.keys(event.results || {}).length && !confirm('Changing the format makes existing heat results meaningless. Continue?')) return;
      const savedEv = await api.saveEvent(payload);
      if (isNew) return nav(`/admin/events/${savedEv.id}`, { replace: true });
      setSaved(true); setTimeout(() => setSaved(false), 1800); data.reload();
    } catch (err) { setError(err); }
  };

  const del = async () => {
    if (!confirm(`Delete "${event.name}" and all its results? This can't be undone.`)) return;
    try { await api.deleteEvent(event.id); nav('/admin'); } catch (err) { setError(err); }
  };

  let built = null, buildError = null;
  if (event) { try { built = buildEvent(event); } catch (err) { buildError = err; } }
  const view = event && built ? raceView(event, built, new Map((teams || []).map((t) => [t.id, t]))) : event;

  return (
    <>
      <div className="crumbs"><Link to="/admin">Admin</Link> / {isNew ? 'New race' : <Link to={`/events/${event.id}`}>{event.name}</Link>}</div>
      <h1>{isNew ? 'New race' : 'Manage race'}</h1>
      <form className="card" style={{ marginTop: 20 }} onSubmit={save}>
        <div className="form-grid">
          <label className="field">Name<input value={form.name} maxLength={80} onChange={(e) => set('name', e.target.value)} placeholder="Friday Bump-Up Cup" /></label>
          <label className="field">Format
            <select value={form.format} onChange={(e) => changeFormat(e.target.value)}>
              {Object.entries(FORMATS).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}
            </select>
          </label>
          <label className="field">Starts (Latvian time)<input type="datetime-local" value={form.startsLocal} onChange={(e) => set('startsLocal', e.target.value)} /></label>
          <label className="field">Status
            <select value={form.status} onChange={(e) => set('status', e.target.value)}>
              <option value="draft">Draft (admins only)</option>
              <option value="open">Open for sign-ups</option>
              <option value="live">Live</option>
              <option value="finished">Finished</option>
            </select>
          </label>
          <label className="field">Track
            <select value={form.trackOther ? 'other' : form.trackTba ? 'tba' : form.trackId || ''} onChange={(e) => (e.target.value === 'other'
              ? setForm((f) => ({ ...f, trackOther: true, trackTba: false, trackId: '', trackName: '' }))
              : e.target.value === 'tba'
                ? setForm((f) => ({ ...f, trackOther: false, trackTba: true, trackId: '', trackName: 'TBA' }))
                : setForm((f) => ({ ...f, trackOther: false, trackTba: false, trackId: e.target.value, quadClass: trackClassId(tracks.find((t) => String(t.id) === e.target.value)) || OPEN })))}>
              <option value="tba">TBA (announced later)</option>
              <option value="">No track</option>
              {tracks.map((t) => <option key={t.id} value={t.id}>{t.name}{t.official === false ? ' (custom)' : ''}</option>)}
              <option value="other">Another track (by VelociDrone id)…</option>
            </select>
          </label>
          {form.trackOther && (<>
            <label className="field">VelociDrone track id<input inputMode="numeric" value={form.trackId || ''} onChange={(e) => set('trackId', e.target.value.replace(/[^0-9]/g, ''))} placeholder="e.g. 41234" /><span className="hint">For custom tracks: the online id from the track's details in VelociDrone.</span></label>
            <label className="field">Track name<input value={form.trackName || ''} maxLength={80} onChange={(e) => set('trackName', e.target.value)} placeholder="e.g. ER LEVEL 5 LAP" /></label>
            <label className="row" style={{ cursor: 'pointer', alignSelf: 'end', paddingBottom: 10 }}><input type="checkbox" checked={!!form.trackCustom} onChange={(e) => set('trackCustom', e.target.checked)} /> Custom (user-made) track</label>
          </>)}
          <label className="field">Quad class
            <select value={form.quadClass || OPEN} onChange={(e) => set('quadClass', e.target.value)}>
              <option value={OPEN}>Open class (any quad)</option>
              {(data.data.classes || []).map((c) => <option key={c.id} value={c.id}>{classTitle(c.id)}</option>)}
              {form.quadClass && form.quadClass !== OPEN && !(data.data.classes || []).some((c) => c.id === form.quadClass) && <option value={form.quadClass}>{classTitle(form.quadClass)}</option>}
            </select>
            <span className="hint">Which quads pilots fly. Qualifying and time trials only read laps set with this class. <ClassTag id={form.quadClass === OPEN ? null : form.quadClass} small /> click to see its quads.</span>
          </label>
          {form.format === 'time_trial' && (<>
            <label className="field">Second track (optional)
              <select value={form.t2?.other ? 'other' : form.t2?.id || ''} onChange={(e) => {
                const v = e.target.value;
                setForm((f) => ({ ...f, t2: v === 'other' ? { id: '', name: '', custom: true, other: true } : { id: v, name: '', custom: false, other: false } }));
              }}>
                <option value="">None: one track</option>
                {tracks.filter((t) => String(t.id) !== String(form.trackId)).map((t) => <option key={t.id} value={t.id}>{t.name}{t.official === false ? ' (custom)' : ''}</option>)}
                <option value="other">Another track (by VelociDrone id)…</option>
              </select>
              <span className="hint">With two tracks, placing goes by the sum of a pilot's best time on each. Pilots with a time on only one track are listed below everyone with both.</span>
            </label>
            {form.t2?.other && (<>
              <label className="field">Second track id<input inputMode="numeric" value={form.t2.id} onChange={(e) => setForm((f) => ({ ...f, t2: { ...f.t2, id: e.target.value.replace(/[^0-9]/g, '') } }))} placeholder="e.g. 41914" /></label>
              <label className="field">Second track name<input value={form.t2.name} maxLength={80} onChange={(e) => setForm((f) => ({ ...f, t2: { ...f.t2, name: e.target.value } }))} /></label>
              <label className="row" style={{ cursor: 'pointer', alignSelf: 'end', paddingBottom: 10 }}><input type="checkbox" checked={!!form.t2.custom} onChange={(e) => setForm((f) => ({ ...f, t2: { ...f.t2, custom: e.target.checked } }))} /> Custom (user-made) track</label>
            </>)}
          </>)}
          <div style={{ gridColumn: '1 / -1' }}><TrackIdHelp open={!!form.trackOther} /></div>
          {form.format !== 'time_trial' && (
            <label className="field">Who races
              <select value={relay ? 'teams' : 'pilots'} onChange={(e) => set('relay', e.target.value === 'teams')}>
                <option value="pilots">Pilots (individual race)</option>
                <option value="teams">Teams (VelociDrone team relay)</option>
              </select>
            </label>
          )}
          {relay && <label className="field">Pilots per team<input type="number" min={1} max={8} value={form.settings.teamSize ?? 3} onChange={(e) => setSetting('teamSize', e.target.value)} /><span className="hint">Each pilot flies their laps in turn. A team races once this many of its pilots have signed up.</span></label>}
          {SETTING_FIELDS[form.format].map(([k, label, min, max]) => (
            <label className="field" key={k}>{fieldLabel(label)}<input type="number" min={min} max={max} value={form.settings[k]} onChange={(e) => setSetting(k, e.target.value)} /></label>
          ))}
          {form.format !== 'time_trial' && (
            <label className="field">Points per place<input value={(form.settings.pointsTable || []).join(', ')} onChange={(e) => setSetting('pointsTable', e.target.value.split(/[ ,]+/).filter(Boolean).map(Number).filter(Number.isFinite))} /><span className="hint">1st, 2nd, 3rd… e.g. 10, 7, 5, 3</span></label>
          )}
        </div>
        <div className="form-grid" style={{ marginTop: 14 }}>
          <label className="field">Finisher badge (optional)<input value={form.settings.badge?.name || ''} maxLength={40} placeholder="e.g. Christmas Flyer 2026" onChange={(e) => setSetting('badge', { ...(form.settings.badge || {}), name: e.target.value })} /><span className="hint">Everyone who finishes this race gets this badge on their profile once it's marked finished.</span></label>
          <label className="field">Badge icon<input value={form.settings.badge?.icon || ''} maxLength={4} placeholder="🎄" onChange={(e) => setSetting('badge', { ...(form.settings.badge || {}), icon: e.target.value })} /><span className="hint">One emoji</span></label>
        </div>
        <label className="field" style={{ marginTop: 14 }}>Description<textarea rows={2} value={form.description} onChange={(e) => set('description', e.target.value)} placeholder={FORMATS[form.format].blurb} /></label>
        {relay && <p className="dim small" style={{ marginTop: 14 }}>Team relay: pilots sign up (or their team manager signs them up) and race for the team on their profile. In VelociDrone one pilot per team flies at a time, then the next, until all have flown; the team time is the total. Teams are seeded by adding up their pilots' qualifying times. Each heat, enter the order the teams finished in and the team time. It changes the team rating, and each team pilot's own rating a little.</p>}
        <div className="qual-box">
          <label className="row" style={{ cursor: 'pointer' }}><input type="checkbox" checked={form.q.sync} onChange={(e) => set('q', { ...form.q, sync: e.target.checked })} /> {form.format === 'time_trial'
            ? <><b>Time trial window:</b> open and close at set times (hours, days or weeks); times come from the VelociDrone leaderboard of the race track</>
            : <><b>Automatic qualifying</b> from the VelociDrone leaderboard of the race track</>}</label>
          {form.q.sync && (
            <>
              {form.format !== 'time_trial' && (
                <div className="row" style={{ marginTop: 12, gap: 16 }}>
                  <label className="row" style={{ cursor: 'pointer' }}><input type="radio" checked={form.q.mode === 'length'} onChange={() => set('q', { ...form.q, mode: 'length' })} /> Starts with the race</label>
                  <label className="row" style={{ cursor: 'pointer' }}><input type="radio" checked={form.q.mode === 'custom'} onChange={() => set('q', { ...form.q, mode: 'custom' })} /> Custom times</label>
                </div>
              )}
              {form.format !== 'time_trial' && form.q.mode === 'length' ? (
                <div className="form-grid" style={{ marginTop: 12 }}>
                  <label className="field">Qualifying length (minutes)<input type="number" min={5} max={1440} value={form.q.minutes} onChange={(e) => set('q', { ...form.q, minutes: e.target.value })} /><span className="hint">Qualifying opens at the race start; heats start 5 minutes after it closes.</span></label>
                </div>
              ) : (
                <div className="form-grid" style={{ marginTop: 12 }}>
                  <label className="field">{form.format === 'time_trial' ? 'Opens' : 'Qualifying opens'} (Latvian time)<input type="datetime-local" value={form.q.opensLocal} onChange={(e) => set('q', { ...form.q, opensLocal: e.target.value })} /></label>
                  <label className="field">{form.format === 'time_trial' ? 'Closes' : 'Qualifying closes'} (Latvian time)<input type="datetime-local" value={form.q.closesLocal} onChange={(e) => set('q', { ...form.q, closesLocal: e.target.value })} /></label>
                </div>
              )}
              <RacePlan form={form} />
              {form.format === 'time_trial' && (
                <label className="row" style={{ cursor: 'pointer', marginTop: 10 }}><input type="checkbox" checked={form.q.autoJoin} onChange={(e) => set('q', { ...form.q, autoJoin: e.target.checked })} /> Every registered FRL pilot takes part automatically: anyone who sets a lap in the window is added, no sign-up needed</label>
              )}
              <p className="dim small" style={{ marginTop: 10 }}>
                {form.format === 'time_trial' && 'Fastest lap set inside the window wins. When it closes, the site reads the leaderboard one last time and the results are final: laps after the close never count. '}
                While {form.format === 'time_trial' ? 'the window' : 'qualifying'} is open the site reads the track's leaderboard about every minute and uses each signed-up pilot's lap as their {form.format === 'time_trial' ? 'time' : 'seed time'}, matched by VelociDrone name. Only laps set inside the window count. After it closes the site reads once more, then stops.
                VelociDrone keeps one best lap per pilot, so a lap only shows up if it beats that pilot's earlier best on this track. A pilot whose older best is faster gets "No lap in window", never the old time. A fresh track is fairest.
                While the sync runs it owns this race's times: times typed by hand are replaced. After it finishes you can edit them freely.
              </p>
              {!isNew && <QualifyingStatus event={event} />}
            </>
          )}
        </div>
        <p className="dim small" style={{ marginTop: 10 }}>{FORMATS[form.format].blurb}</p>
        <ErrorBox error={error} />
        <div className="row" style={{ marginTop: 16 }}>
          <button className="btn">{isNew ? 'Create race' : 'Save changes'}</button>
          {saved && <span className="muted">Saved</span>}
          <span className="spacer" />
          {!isNew && <button type="button" className="btn danger small" onClick={del}>Delete race</button>}
        </div>
      </form>

      {!isNew && (
        <>
          <Entries event={event} profiles={profiles} teams={teams} tracks={tracks} reload={data.reload} />
          {built && built.heats.length > 0 && (
            <>
              <h2>Heat results</h2>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Heat</th><th>Pilots</th><th>Status</th><th /></tr></thead>
                  <tbody>
                    {built.heats.map((h) => (
                      <tr key={h.id} style={h.id === built.nextHeat?.id ? { background: 'rgba(255,46,136,.08)' } : undefined}>
                        <td><b>{h.name}</b></td>
                        <td className="muted small" style={{ whiteSpace: 'normal' }}>{h.slots.map((s) => view.pilots.find((p) => p.id === s)?.name ?? 'TBD').join(' · ')}</td>
                        <td>{h.status === 'done' ? <span className="badge finished">Done</span> : h.status === 'ready' ? <span className="badge live">Ready</span> : <span className="badge">Waiting</span>}</td>
                        <td className="num">{h.status !== 'waiting' && <button className="btn small ghost" onClick={() => setHeat(h)}>{h.status === 'done' ? 'Edit' : 'Enter result'}</button>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {built.complete && event.status !== 'finished' && <div className="card glow" style={{ marginTop: 14 }}><div className="row">Every heat has a result.<span className="spacer" /><button className="btn small" onClick={() => api.saveEvent({ ...event, status: 'finished' }).then(data.reload)}>Mark race finished</button></div></div>}
            </>
          )}
          {buildError && <ErrorBox error={buildError} />}
        </>
      )}
      {heat && <ResultModal event={view} relay={built?.unit === 'team'} heat={heat} onClose={() => setHeat(null)} onSaved={() => { setHeat(null); data.reload(); }} />}
    </>
  );
}

function Entries({ event, profiles, teams, tracks, reload }) {
  const [pick, setPick] = useState('');
  const [guest, setGuest] = useState('');
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const entered = new Set(event.pilots.map((p) => p.profileId).filter(Boolean));
  const available = profiles.filter((p) => !entered.has(p.id));
  const locked = Object.keys(event.results || {}).length > 0;
  const run = (p) => p.then(reload, setError);

  const add = () => {
    if (pick === '__all') return run(Promise.all(available.map((p) => api.addEntry(event.id, { profileId: p.id, name: p.display_name, teamId: p.team_id, team: p.team_id }))));
    const p = profiles.find((x) => x.id === pick);
    if (p) run(api.addEntry(event.id, { profileId: p.id, name: p.display_name, teamId: p.team_id, team: p.team_id })).then(() => setPick(''));
  };
  const addGuest = () => guest.trim() && run(api.addEntry(event.id, { name: guest.trim() })).then(() => setGuest(''));

  // Seed times from the race's VelociDrone track: match by VelociDrone name, then display name.
  const importSeeds = async () => {
    setError(null); setInfo(null);
    if (!event.trackId) return setError('Pick a track for this race first.');
    const board = await api.siteData(`track:${event.trackId}`);
    if (!board) return setError('No leaderboard data for that track yet.');
    const byName = new Map(board.rows.map((r) => [r.pilot.toLowerCase(), r.time]));
    let matched = 0;
    for (const e of event.pilots) {
      const prof = profiles.find((p) => p.id === e.profileId);
      const t = byName.get((prof?.velocidrone_name || '').toLowerCase()) ?? byName.get(e.name.toLowerCase());
      if (t != null) { matched++; await api.updateEntry(e.id, { seedTime: t }); }
    }
    setInfo(`Matched ${matched} of ${event.pilots.length} pilots to ${board.summary.name} lap times.`);
    reload();
  };

  return (
    <>
      <h2>Pilots ({event.pilots.length})</h2>
      {locked && <p className="dim small">Heats already have results. Changing pilots or seed times now can reshuffle the brackets.</p>}
      <div className="card" style={{ marginBottom: 12 }}>
        <div className="row">
          <select style={{ maxWidth: 260 }} value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Add a member…</option>
            {available.length > 1 && <option value="__all">All {available.length} members</option>}
            {available.map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}
          </select>
          <button className="btn small" disabled={!pick} onClick={add}>Add</button>
          <span className="spacer" />
          <input style={{ maxWidth: 200 }} placeholder="Guest name" value={guest} maxLength={40} onChange={(e) => setGuest(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addGuest()} />
          <button className="btn small ghost" disabled={!guest.trim()} onClick={addGuest}>Add guest</button>
          <button className="btn small ghost" onClick={importSeeds} title="Use each pilot's lap time on the race track as their seed">Seed from leaderboard</button>
        </div>
        {info && <p className="muted small" style={{ marginBottom: 0 }}>{info}</p>}
        <ErrorBox error={error} />
      </div>
      {event.pilots.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Pilot</th><th>Team</th><th>Seed time (s)</th><th /></tr></thead>
            <tbody>
              {[...event.pilots].sort((a, b) => (a.seedTime ?? 1e9) - (b.seedTime ?? 1e9)).map((p) => (
                <tr key={p.id}>
                  <td><b>{p.name}</b>{!p.profileId && <span className="dim small"> guest</span>}</td>
                  <td style={{ width: 190 }}>
                    <select value={p.team || ''} onChange={(e) => run(api.updateEntry(p.id, { teamId: e.target.value || null, team: e.target.value || null }))}>
                      <option value="">—</option>
                      {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </td>
                  <td style={{ width: 150 }}><input type="number" step="0.001" min="0" defaultValue={p.seedTime ?? ''} placeholder={formatTime(null)} onBlur={(e) => { const v = e.target.value === '' ? null : Number(e.target.value); if (v !== (p.seedTime ?? null)) run(api.updateEntry(p.id, { seedTime: v })); }} /></td>
                  <td className="num"><button className="icon-btn" title="Remove from race" onClick={() => run(api.removeEntry(p.id))}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="dim small">Fastest seed time = top seed. Pilots without a time are seeded last, in sign-up order.</p>
    </>
  );
}

function QualifyingStatus({ event }) {
  const st = event.qualifyingStatus;
  if (!event.settings?.qualifying?.sync) return null;
  if (st?.done) return <p className="small" style={{ color: 'var(--cyan)' }}>Qualifying finished. Final read {dateTime(st.doneAt)}, {st.matched ?? 0} pilots had a lap in the window. Change the window to run it again.</p>;
  if (st?.lastSyncAt) return <p className="small" style={{ color: 'var(--cyan)' }}>Last read {dateTime(st.lastSyncAt)}: {st.matched ?? 0} of {event.pilots.length} pilots have a lap in the window.</p>;
  return <p className="small muted">Not read yet. The first read happens within about 10 minutes after qualifying opens.</p>;
}
