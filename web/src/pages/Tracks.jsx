import { newestFirst } from '../leaderboard-utils.js';
import { useMemberNames, PilotName } from '../names.jsx';
import { ClassTag } from '../components/ClassTag.jsx';
import { trackClassId } from '../classes.js';
import { Link } from 'react-router-dom';
import { useSite } from '../lib.js';
import { Flag, Loading, Rel, Time } from '../components/ui.jsx';
import { useAuth } from '../auth.jsx';

export function TrackCard({ t }) {
  const names = useMemberNames();
  const auth = useAuth();
  const me = auth.profile?.velocidrone_name?.trim().toLowerCase();
  const isMe = (pilot) => !!me && String(pilot).trim().toLowerCase() === me;
  const top = t.top3?.length ? t.top3 : t.record ? [t.record] : [];
  return (
    <Link to={`/tracks/${t.id}`} className="card hover track-card">
      <span className="lap-line" />
      <div className="scenery-row"><span className="scenery">{t.scenery || (t.official === false ? 'Custom track' : 'VelociDrone')}</span><ClassTag id={trackClassId(t)} small /></div>
      <div className="name">{t.name}</div>
      {t.record ? (
        <>
          <div className="top3">
            {top.map((r, i) => (
              <div key={i} className={`top3-row p${i + 1} ${isMe(r.pilot) ? 'me-row' : ''}`}>
                <span className="medal">{i + 1}</span>
                <span className="who"><Flag code={r.country} /> {isMe(r.pilot) ? <b className="me"><PilotName vd={r.pilot} names={names} /></b> : <PilotName vd={r.pilot} names={names} />}</span>
                <span className="mono small">{i === 0 ? <Time s={r.time} /> : `+${(r.time - top[0].time).toFixed(3)}`}</span>
              </div>
            ))}
          </div>
        </>
      ) : <div className="muted">No times yet</div>}
      <div className="meta"><span>{t.entries} pilots</span><span>{t.raceModeLabel || '3 laps'}</span>{t.lastChange && <span>Active <Rel iso={t.lastChange} /></span>}</div>
    </Link>
  );
}

export default function Tracks() {
  const meta = useSite('meta');
  if (meta.loading) return <Loading what="leaderboards" />;
  const m = meta.data;
  if (!m) return <div className="notice">No leaderboard data yet. It appears after the first scheduled update.</div>;
  return (
    <>
      <div className="kicker">VelociDrone · sim {m.simVersion}</div>
      <h1>Leaderboards</h1>
      <p className="lead">Every tracked VelociDrone track{m.registeredOnly ? ', with registered FRL pilots only' : ''}. Updated <Rel iso={m.updatedAt} />. Each board says which quads count: <Link className="link" to="/classes">see the quad classes</Link>.</p>
      {!m.registeredOnly && <p className="dim small">Showing every VelociDrone pilot for now. Once member logins are live, only registered FRL pilots are listed (matched by the VelociDrone name on their profile).</p>}
      <h2>Tracks</h2>
      <div className="grid">{newestFirst(m.tracks).map((t) => <TrackCard key={t.id} t={t} />)}</div>
    </>
  );
}
