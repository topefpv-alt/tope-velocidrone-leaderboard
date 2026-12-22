import { useMemberNames, PilotName } from '../names.jsx';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useSite } from '../lib.js';
import { Flag, Loading, Search, TeamChip } from '../components/ui.jsx';
import { useLeague, profileKey } from '../league.js';
import { TopBadges } from '../components/TopBadges.jsx';

export default function VdPilots() {
  const names = useMemberNames();
  const pilots = useSite('pilots');
  const league = useLeague();
  const L = league.data;
  const teamFor = (name) => { const m = L?.memberForVd(name); return m?.team_id ? L.teamById.get(m.team_id) : null; };
  // Registered FRL pilots: their race rating and badges.
  const frl = (name) => {
    const m = L?.memberForVd(name);
    if (!m) return null;
    const key = profileKey(m.id);
    return { rating: L.ratingByKey.get(key)?.rating ?? null, badges: L.pilotBadges(key) };
  };
  const [q, setQ] = useState('');
  if (pilots.loading) return <Loading what="pilots" />;
  const list = (pilots.data || []).filter((p) => !q || `${p.name} ${names.name(p.name)}`.toLowerCase().includes(q.toLowerCase()));
  const top = pilots.data?.[0]?.score || 1;
  return (
    <>
      <div className="kicker">All tracked tracks</div>
      <h1>Pilot rankings</h1>
      <p className="lead">Score adds up 1000 × record ÷ your time on every track, so flying more tracks and flying them faster both count. Rating comes from FRL races; hover the badges to see all of a pilot's achievements.</p>
      <div className="row" style={{ margin: '22px 0 12px' }}><Search value={q} onChange={setQ} /></div>
      <div className="table-wrap">
        <table className="rankings">
          <thead><tr><th>#</th><th>Pilot</th><th>Score</th><th className="num" title="FRL pilot rating from league races">Rating</th><th>Top badges</th><th className="num">Tracks</th><th className="num">Records</th></tr></thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.key} className={p.overallRank === 1 ? 'podium-1' : ''}>
                <td className={`pos pos-${p.overallRank}`}>{p.overallRank}</td>
                <td><span className="pilot-cell"><Flag code={p.country} /><span className="pilot-stack"><Link to={`/pilots/${p.slug}`}><PilotName vd={p.name} names={names} /></Link><TeamChip team={teamFor(p.name)} /></span></span></td>
                <td style={{ width: '30%' }}><span className="score-bar"><b className="mono">{p.score}</b><span className="bar hide-sm"><i style={{ width: `${(p.score / top) * 100}%` }} /></span></span></td>
                {(() => { const f = frl(p.name); return (<>
                  <td className="num mono">{f?.rating ?? <span className="dim">—</span>}</td>
                  <td>{f ? <TopBadges badges={f.badges} /> : <span className="dim">—</span>}</td>
                </>); })()}
                <td className="num">{p.tracks.length}</td>
                <td className="num">{p.wins || ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
