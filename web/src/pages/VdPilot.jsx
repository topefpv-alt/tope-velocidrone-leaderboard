import { Link, useParams } from 'react-router-dom';
import { useSite } from '../lib.js';
import { Flag, Loading, Rel, Time } from '../components/ui.jsx';
import { Feed } from '../components/Feed.jsx';
import { formatDelta, pilotKey, slugMap } from '../leaderboard-utils.js';

export default function VdPilot() {
  const { slug } = useParams();
  const pilots = useSite('pilots');
  const history = useSite('history');
  if (pilots.loading) return <Loading what="pilot" />;
  const p = (pilots.data || []).find((x) => x.slug === slug);
  if (!p) return <div className="notice">No pilot by that name.</div>;
  const events = (history.data || []).filter((e) => pilotKey(e) === p.key);
  return (
    <>
      <div className="crumbs"><Link to="/pilots">Pilots</Link></div>
      <h1><Flag code={p.country} /> {p.name}</h1>
      <div className="stats">
        <div className="stat"><div className="stat-v">#{p.overallRank}</div><div className="stat-l">Overall</div></div>
        <div className="stat"><div className="stat-v">{p.score}</div><div className="stat-l">Score</div></div>
        <div className="stat"><div className="stat-v">{p.tracks.length}</div><div className="stat-l">Tracks</div></div>
        <div className="stat"><div className="stat-v">{p.wins}</div><div className="stat-l">Records held</div></div>
      </div>
      <div className="cols">
        <section>
          <h2>Tracks</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Track</th><th>Rank</th><th className="num">Time</th><th className="num">Gap</th><th className="hide-sm">Set</th></tr></thead>
              <tbody>
                {[...p.tracks].sort((a, b) => a.rank - b.rank).map((t) => (
                  <tr key={t.trackId}>
                    <td><Link to={`/tracks/${t.trackId}`} className="link">{t.trackName}</Link></td>
                    <td><span className={`pos pos-${t.rank}`}>{t.rank}</span><span className="dim"> / {t.entries}</span></td>
                    <td className="num"><Time s={t.time} /></td>
                    <td className="num mono muted">{t.rank === 1 ? '' : formatDelta(t.gap)}</td>
                    <td className="hide-sm dim"><Rel iso={t.setAt} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <aside>
          <h2>History</h2>
          <Feed events={events.slice(0, 30)} pilotSlugs={slugMap(pilots.data)} />
        </aside>
      </div>
    </>
  );
}
