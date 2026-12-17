import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useAsync, dateTime } from '../lib.js';
import { ErrorBox, Loading } from '../components/ui.jsx';
import { TrackIdHelp } from '../components/TrackIdHelp.jsx';

// VelociDrone race modes: the leaderboard keeps one best time per pilot for each.
const MODES = [[6, '3 laps'], [3, '1 lap'], [10, 'Weekly time trial (3 laps)']];
const modeLabel = (m) => (MODES.find(([v]) => v === Number(m)) || [0, `mode ${m}`])[1];
const EMPTY = { track_id: '', name: '', official: true, race_mode: 6, quad_class: '', min_pilots: 0 };

/** Admin → Leaderboard tracks. Race managers add and edit; only admins remove (and restore). */
export default function AdminTracks() {
  const auth = useAuth();
  const list = useAsync(() => api.leaderboardTracks(), []);
  const catalog = useAsync(() => api.siteData('vd-catalog').catch(() => null), []);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const [editing, setEditing] = useState(null);
  if (list.loading && !list.data) return <Loading />;
  if (list.error) return <ErrorBox error={list.error} />;

  const officialList = (catalog.data?.tracks || []).map(([id, t]) => ({ id: Number(id), name: t.name, scenery: t.scenery }));
  const models = catalog.data?.models || [];
  const classes = [...new Set(models.map((m) => m.quadClass).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
  // VelociDrone numbers its classes, so name each by a few of its quads.
  const classLabel = (c) => {
    const names = models.filter((m) => m.quadClass === c).map((m) => m.name);
    const base = /^\d+$/.test(String(c)) ? `Class ${c}` : String(c);
    return names.length ? `${base}: ${names.slice(0, 4).join(', ')}${names.length > 4 ? ` +${names.length - 4} more` : ''}` : base;
  };
  const run = (p, msg) => { setError(null); setInfo(null); return p.then(() => { setInfo(msg); setEditing(null); list.reload(); }, (e) => { setError(e); throw e; }); };
  const tracks = list.data || [];
  const onBoard = tracks.filter((t) => !t.removed_at);
  const removed = tracks.filter((t) => t.removed_at);

  return (
    <>
      <p className="muted">
        The tracks that get a leaderboard. Race managers and admins can add tracks and change their options; only admins can remove one.
        Removing keeps the saved times, so an admin can restore the track later. Changes show up at the next leaderboard update.
      </p>
      <ErrorBox error={error} />
      {info && <div className="notice">{info}</div>}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Track</th><th>Type</th><th>Laps</th><th>Class</th><th /></tr></thead>
          <tbody>
            {onBoard.map((t) => (editing === t.track_id ? (
              <tr key={t.track_id}><td colSpan={5}>
                <TrackForm initial={{ ...t, quad_class: t.quad_class || '' }} classes={classes} classLabel={classLabel} officialList={officialList} editing
                  onCancel={() => setEditing(null)}
                  onSave={(v) => run(api.updateLeaderboardTrack(t.track_id, { name: v.name, official: v.official, race_mode: v.race_mode, quad_class: v.quad_class, ...(t.min_pilots !== undefined || v.min_pilots ? { min_pilots: v.min_pilots ?? 0 } : {}) }), `${v.name} saved.`)} />
              </td></tr>
            ) : (
              <tr key={t.track_id}>
                <td><Link className="link" to={`/tracks/${t.track_id}`}><b>{t.name}</b></Link> <span className="dim small">#{t.track_id}</span>{t.min_pilots > 0 && <div className="dim small">Badges once {t.min_pilots} FRL pilots have a time</div>}</td>
                <td>{t.official ? 'Official' : 'Custom'}</td>
                <td>{modeLabel(t.race_mode)}</td>
                <td>{t.quad_class ? classLabel(t.quad_class) : 'Open (all quads)'}</td>
                <td className="row" style={{ justifyContent: 'flex-end', gap: 6 }}>
                  <button className="btn ghost small" onClick={() => setEditing(t.track_id)}>Edit</button>
                  {auth.admin && (
                    <button className="btn ghost small danger" onClick={() => confirm(`Remove ${t.name} from the leaderboards? Its saved times are kept and you can restore it.`)
                      && run(api.setLeaderboardTrackRemoved(t.track_id, true), `${t.name} removed. Restore it below if that was a mistake.`).catch(() => {})}>Remove</button>
                  )}
                </td>
              </tr>
            )))}
            {!onBoard.length && <tr><td colSpan={5} className="muted">No tracks yet: the list from config/tracks.json is used until you add one.</td></tr>}
          </tbody>
        </table>
      </div>

      <h3 style={{ marginTop: 24 }}>Add a track</h3>
      <TrackForm initial={EMPTY} classes={classes} classLabel={classLabel} officialList={officialList}
        onSave={(v) => run(api.addLeaderboardTrack(v), `${v.name} added. Its leaderboard appears after the next update.`)} />

      {removed.length > 0 && (
        <>
          <h3 style={{ marginTop: 24 }}>Removed tracks</h3>
          <p className="dim small">Kept with their saved times. {auth.admin ? 'Restore puts a track back on the leaderboards.' : 'An admin can restore them.'}</p>
          <div className="table-wrap">
            <table>
              <tbody>
                {removed.map((t) => (
                  <tr key={t.track_id}>
                    <td><b>{t.name}</b> <span className="dim small">#{t.track_id}</span></td>
                    <td className="muted">{t.official ? 'Official' : 'Custom'} · {modeLabel(t.race_mode)} · {t.quad_class ? classLabel(t.quad_class) : 'Open'}</td>
                    <td className="muted small">removed {dateTime(t.removed_at)}</td>
                    <td>{auth.admin && <button className="btn ghost small" onClick={() => run(api.setLeaderboardTrackRemoved(t.track_id, false), `${t.name} restored.`).catch(() => {})}>Restore</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

function TrackForm({ initial, classes, classLabel = String, officialList, editing = false, onSave, onCancel }) {
  const [v, setV] = useState(initial);
  const [find, setFind] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k, val) => setV((x) => ({ ...x, [k]: val }));
  const pick = (text) => {
    setFind(text);
    const m = /\((\d+)\)\s*$/.exec(text);
    const t = m && officialList.find((o) => o.id === Number(m[1]));
    if (t) setV((x) => ({ ...x, track_id: String(t.id), name: t.name, official: true }));
  };
  const save = async (e) => {
    e.preventDefault(); setError(null);
    const id = Number(String(v.track_id).trim());
    if (!Number.isInteger(id) || id <= 0) return setError('Enter the VelociDrone track id (a number).');
    if (!String(v.name).trim()) return setError('Give the track a name.');
    setBusy(true);
    try {
      await onSave({ track_id: id, name: String(v.name).trim().slice(0, 80), official: !!v.official, race_mode: Number(v.race_mode), quad_class: v.quad_class || null, ...(Number(v.min_pilots) > 0 ? { min_pilots: Math.min(1000, Number(v.min_pilots)) } : {}) });
      if (!editing) { setV(EMPTY); setFind(''); }
    } catch (err) { setError(err); } finally { setBusy(false); }
  };
  const classOptions = v.quad_class && !classes.includes(v.quad_class) ? [...classes, v.quad_class] : classes;
  return (
    <form onSubmit={save} className="card" style={{ padding: 16 }}>
      <div className="form-grid">
        <label className="field">Type
          <select value={v.official ? 'official' : 'custom'} onChange={(e) => set('official', e.target.value === 'official')}>
            <option value="official">Official VelociDrone track</option>
            <option value="custom">Custom (user-made) track</option>
          </select>
        </label>
        {v.official && !editing && officialList.length > 0 && (
          <label className="field">Find an official track
            <input list="vd-official-tracks" value={find} onChange={(e) => pick(e.target.value)} placeholder="Start typing a name…" />
            <datalist id="vd-official-tracks">{officialList.map((t) => <option key={t.id} value={`${t.name}${t.scenery ? ' · ' + t.scenery : ''} (${t.id})`} />)}</datalist>
          </label>
        )}
        <label className="field">VelociDrone track id
          <input inputMode="numeric" value={v.track_id} disabled={editing} onChange={(e) => set('track_id', e.target.value.replace(/[^0-9]/g, ''))} placeholder="e.g. 41234" />
          {!v.official && <span className="hint">For a custom track: its online id from the track details in VelociDrone.</span>}
        </label>
        <label className="field">Name<input value={v.name} maxLength={80} onChange={(e) => set('name', e.target.value)} placeholder="e.g. ER LEVEL 5 LAP" /></label>
        <label className="field">Laps
          <select value={v.race_mode} onChange={(e) => set('race_mode', Number(e.target.value))}>
            {MODES.map(([m, label]) => <option key={m} value={m}>{label}</option>)}
          </select>
        </label>
        <label className="field">Quad class
          <select value={v.quad_class} onChange={(e) => set('quad_class', e.target.value)}>
            <option value="">Open class (all quads)</option>
            {classOptions.map((c) => <option key={c} value={c}>{classLabel(c)} only</option>)}
          </select>
          {!classes.length && <span className="hint">VelociDrone's class list appears here after the next leaderboard update.</span>}
        </label>
        <label className="field">Badges need at least
          <input type="number" min={0} max={1000} value={v.min_pilots ?? 0} onChange={(e) => set('min_pilots', e.target.value.replace(/[^0-9]/g, ''))} />
          <span className="hint">FRL pilots with a time before FRL Record Holder / FRL Top 3 count on this track. 0 = right away. Tracks with a time trial wait for it to end anyway.</span>
        </label>
      </div>
      <TrackIdHelp />
      {editing && <p className="dim small">Changing the laps, class or type starts this leaderboard fresh (the old one stays saved).</p>}
      <ErrorBox error={error} />
      <div className="row" style={{ gap: 8, marginTop: 10 }}>
        <button className="btn" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save' : 'Add track'}</button>
        {onCancel && <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
