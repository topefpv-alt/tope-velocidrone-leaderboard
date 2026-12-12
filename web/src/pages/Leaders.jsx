import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLeague } from '../league.js';
import { Avatar, ErrorBox, Flag, Loading, Sparkline } from '../components/ui.jsx';
import { MiniBadges } from '../components/Badges.jsx';

const topClass = (i) => (i < 3 ? `top-${i + 1}` : '');

export default function Leaders() {
  const league = useLeague();
  const [tab, setTab] = useState('pilots');
  if (league.loading) return <Loading what="ratings" />;
  if (league.error) return <ErrorBox error={league.error} />;
  const L = league.data;
  return (
    <>
      <div className="kicker">League table</div>
      <h1>Ratings</h1>
      <p className="lead">Pilot rating moves with every heat: beating a higher-rated pilot earns more. A team's rating is the average of its three best pilots; the total of every member is shown underneath.</p>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'pilots'} onClick={() => setTab('pilots')}>Pilots</button>
        <button role="tab" aria-selected={tab === 'teams'} onClick={() => setTab('teams')}>Teams</button>
      </div>
      {tab === 'pilots' ? <PilotTable L={L} /> : <TeamTable L={L} />}
    </>
  );
}

function PilotTable({ L }) {
  if (!L.ratings.length) return <div className="notice">Ratings appear once heats have results.</div>;
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>#</th><th>Pilot</th><th className="hide-sm">Team</th><th className="num">Rating</th><th className="hide-sm">Trend</th><th className="num">Heats</th><th className="num hide-sm">Heat wins</th></tr></thead>
        <tbody>
          {L.ratings.map((r, i) => {
            const team = L.teamById.get(r.profile?.team_id);
            return (
              <tr key={r.pilotId} className={topClass(i)}>
                <td className={`pos pos-${i + 1}`}>{i + 1}</td>
                <td>
                  <span className="pilot-cell">
                    <Avatar profile={r.profile || { display_name: r.name }} size={26} /><Flag code={r.profile?.country} />
                    {r.profileId ? <Link to={`/pilot/${r.profileId}`}>{r.name}</Link> : r.name}
                    {r.provisional && <span className="dim small">prov.</span>}
                    <MiniBadges earned={L.pilotBadges(r.pilotId)} />
                  </span>
                </td>
                <td className="hide-sm">{team ? <span className="row" style={{ gap: 6 }}><span className="team-dot" style={{ background: team.color }} />{team.name}</span> : <span className="dim">—</span>}</td>
                <td className="num rating">{r.rating}</td>
                <td className="hide-sm"><Sparkline values={[1500, ...r.history.map((h) => h.rating)].slice(-20)} /></td>
                <td className="num">{r.heats}</td>
                <td className="num hide-sm">{r.wins}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function TeamTable({ L }) {
  const rated = L.teamTable.filter((t) => t.rating != null);
  if (!rated.length) return <div className="notice">No teams with pilots yet.</div>;
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>#</th><th>Team</th><th className="num">Rating</th><th className="num">Pilots</th><th className="hide-sm">Top 3</th></tr></thead>
        <tbody>
          {rated.map((t, i) => {
            const team = L.teamById.get(t.teamId);
            const top = (L.members.get(t.teamId) || []).map((k) => ({ k, r: L.ratingByKey.get(k)?.rating ?? 1500, p: L.profileById.get(k.slice(2)) })).sort((a, b) => b.r - a.r).slice(0, 3);
            return (
              <tr key={t.teamId} className={topClass(i)}>
                <td className={`pos pos-${i + 1}`}>{i + 1}</td>
                <td><span className="pilot-cell"><span className="team-dot" style={{ background: team?.color, width: 14, height: 14 }} /><Link to={`/teams#${t.teamId}`}><b>{team?.name}</b></Link>{team?.tag && <span className="badge">{team.tag}</span>}<MiniBadges earned={L.teamBadges(t.teamId)} /></span></td>
                <td className="num"><span className="team-rating rating">{t.rating}</span><span className="team-total">total {t.total.toLocaleString()}</span></td>
                <td className="num">{t.members}</td>
                <td className="hide-sm muted small">{top.map((x) => `${x.p?.display_name ?? '?'} ${x.r}`).join(' · ')}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
