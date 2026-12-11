import { useLeague } from '../league.js';
import { Avatar, ErrorBox, Flag, Loading, Sparkline, TeamTag } from '../components/ui.jsx';
import { identity } from '../league.js';

export default function Leaders() {
  const league = useLeague();
  if (league.loading) return <Loading what="ratings" />;
  if (league.error) return <ErrorBox error={league.error} />;
  const { ratings, trophies, teamById, events, built } = league.data;
  const winners = [...trophies.entries()].map(([k, t]) => ({ k, ...t, r: ratings.find((x) => x.pilotId === k) })).filter((x) => x.r).sort((a, b) => b.wins - a.wins || b.podiums - a.podiums).slice(0, 8);

  // Team totals across every team race.
  const teamTotals = new Map();
  for (const ev of events) for (const t of built.get(ev.id)?.teams || []) teamTotals.set(t.teamId, (teamTotals.get(t.teamId) || 0) + t.points);
  const teamList = [...teamTotals.entries()].sort((a, b) => b[1] - a[1]);

  return (
    <>
      <div className="kicker">League table</div>
      <h1>Ratings & leaders</h1>
      <p className="lead">Every finished heat counts. Beating a higher-rated pilot earns more than beating a lower-rated one. New pilots start at 1500 and are marked provisional for their first five heats.</p>
      <div className="cols">
        <section>
          <h2>Pilot rating</h2>
          {ratings.length ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>#</th><th>Pilot</th><th className="num">Rating</th><th className="hide-sm">Trend</th><th className="num">Heats</th><th className="num">Wins</th></tr></thead>
                <tbody>
                  {ratings.map((r, i) => (
                    <tr key={r.pilotId} className={i === 0 ? 'podium-1' : ''}>
                      <td className={`pos pos-${i + 1}`}>{i + 1}</td>
                      <td><span className="pilot-cell"><Avatar profile={r.profile || { display_name: r.name }} size={24} /><Flag code={r.profile?.country} />{r.name}{r.provisional && <span className="dim small">prov.</span>}</span></td>
                      <td className="num rating">{r.rating}</td>
                      <td className="hide-sm"><Sparkline values={[1500, ...r.history.map((h) => h.rating)].slice(-20)} /></td>
                      <td className="num">{r.heats}</td>
                      <td className="num">{r.wins}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div className="notice">Ratings appear once heats have results.</div>}
        </section>
        <aside>
          <h2>Race winners</h2>
          {winners.length ? (
            <div className="table-wrap"><table><tbody>
              {winners.map((w) => <tr key={w.k}><td>{w.r.name}</td><td className="num">🏆 {w.wins}</td><td className="num dim">{w.podiums} podiums</td></tr>)}
            </tbody></table></div>
          ) : <div className="notice">No finished races yet.</div>}
          <h2>Team standings</h2>
          {teamList.length ? (
            <div className="table-wrap"><table><tbody>
              {teamList.map(([id, pts], i) => <tr key={id}><td className={`pos pos-${i + 1}`}>{i + 1}</td><td><TeamTag team={teamById.get(id)} /></td><td className="num mono">{pts}</td></tr>)}
            </tbody></table></div>
          ) : <div className="notice">No team races scored yet.</div>}
        </aside>
      </div>
    </>
  );
}
export { identity };
