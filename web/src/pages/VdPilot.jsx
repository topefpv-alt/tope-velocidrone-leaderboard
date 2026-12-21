import { Link, useParams } from 'react-router-dom';
import { useSite } from '../lib.js';
import { Flag, Loading } from '../components/ui.jsx';
import { Feed } from '../components/Feed.jsx';
import { pilotKey, slugMap } from '../leaderboard-utils.js';
import { useLeague } from '../league.js';
import { PilotCard, PilotHero, TrackRanks } from './Pilot.jsx';

export default function VdPilot() {
  const { slug } = useParams();
  const pilots = useSite('pilots');
  const history = useSite('history');
  const league = useLeague();
  if (pilots.loading || (league.loading && !league.data)) return <Loading what="pilot" />;
  const p = (pilots.data || []).find((x) => x.slug === slug);
  if (!p) return <div className="notice">No pilot by that name.</div>;
  // A registered FRL pilot gets their full profile: rating, team, achievements, races.
  const member = league.data?.memberForVd(p.name);
  if (member) {
    return (
      <>
        <div className="crumbs"><Link to="/pilots">Pilots</Link></div>
        <PilotHero L={league.data} profile={member} />
        <PilotCard L={league.data} profile={member} />
      </>
    );
  }
  const events = (history.data || []).filter((e) => pilotKey(e) === p.key);
  return (
    <>
      <div className="crumbs"><Link to="/pilots">Pilots</Link></div>
      <h1><Flag code={p.country} /> {member?.display_name || p.name}</h1>
      {member && member.display_name !== p.name && <div className="dim small" style={{ marginTop: -6 }}>VelociDrone name: {p.name}</div>}
      <div className="stats">
        <div className="stat"><div className="stat-v">#{p.overallRank}</div><div className="stat-l">Overall</div></div>
        <div className="stat"><div className="stat-v">{p.score}</div><div className="stat-l">Score</div></div>
        <div className="stat"><div className="stat-v">{p.tracks.length}</div><div className="stat-l">Tracks</div></div>
        <div className="stat"><div className="stat-v">{p.wins}</div><div className="stat-l">Records held</div></div>
      </div>
      <div className="cols">
        <section>
          <h2>Tracks</h2>
          <TrackRanks tracks={p.tracks} />
        </section>
        <aside>
          <h2>History</h2>
          <Feed events={events.slice(0, 30)} pilotSlugs={slugMap(pilots.data)} />
        </aside>
      </div>
    </>
  );
}
