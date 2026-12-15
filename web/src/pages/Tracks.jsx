import { Link } from 'react-router-dom';
import { useSite } from '../lib.js';
import { Flag, Loading, Rel, Time } from '../components/ui.jsx';

export function TrackCard({ t }) {
  return (
    <Link to={`/tracks/${t.id}`} className="card hover track-card">
      <span className="lap-line" />
      <div className="scenery">{t.scenery || (t.official === false ? 'Custom track' : 'VelociDrone')}</div>
      <div className="name">{t.name}</div>
      {t.record ? (
        <>
          <div className="record grad-text">{<Time s={t.record.time} />}</div>
          <div className="holder"><Flag code={t.record.country} /> {t.record.pilot}</div>
        </>
      ) : <div className="muted">No times yet</div>}
      <div className="meta"><span>{t.entries} pilots</span><span>{t.raceModeLabel || '3 laps'}{t.quadClass ? ` · ${t.quadClass}` : ''}</span>{t.lastChange && <span>Active <Rel iso={t.lastChange} /></span>}</div>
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
      <p className="lead">Every tracked VelociDrone track{m.registeredOnly ? ', with registered FRL pilots only' : ''}. Updated <Rel iso={m.updatedAt} />.</p>
      {!m.registeredOnly && <p className="dim small">Showing every VelociDrone pilot for now. Once member logins are live, only registered FRL pilots are listed (matched by the VelociDrone name on their profile).</p>}
      <h2>Tracks</h2>
      <div className="grid">{m.tracks.map((t) => <TrackCard key={t.id} t={t} />)}</div>
    </>
  );
}
