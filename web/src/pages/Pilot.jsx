import { Link, useParams } from 'react-router-dom';
import { useLeague } from '../league.js';
import { Avatar, ErrorBox, Flag, Loading, Sparkline } from '../components/ui.jsx';
import { BadgeWall } from '../components/Badges.jsx';

/** Pilot card: rating, team, record and badges. Also used on your own profile. */
export function PilotCard({ L, profile }) {
  const key = `p:${profile.id}`;
  const r = L.ratingByKey.get(key);
  const s = L.stats.get(key) || {};
  const team = L.teamById.get(profile.team_id);
  return (
    <>
      <div className="stats">
        <div className="stat"><div className="stat-v">{r?.rating ?? '—'}</div><div className="stat-l">Rating{r ? ` · #${r.rank}` : ''}</div></div>
        <div className="stat"><div className="stat-v">{s.raceWins || 0}</div><div className="stat-l">Race wins</div></div>
        <div className="stat"><div className="stat-v">{s.podiums || 0}</div><div className="stat-l">Podiums</div></div>
        <div className="stat"><div className="stat-v">{s.heatWins || 0}<span className="dim" style={{ fontSize: 16 }}> / {s.heats || 0}</span></div><div className="stat-l">Heat wins / heats</div></div>
      </div>
      <div className="cols" style={{ marginTop: 6 }}>
        <section>
          <h2>Achievements</h2>
          <BadgeWall earned={L.pilotBadges(key)} />
        </section>
        <aside>
          <h2>Team</h2>
          {team ? <Link to={`/teams#${team.id}`} className="card hover" style={{ display: 'block', borderTop: `3px solid ${team.color}` }}><h3>{team.name}</h3><span className="dim small">#{L.teamStats.get(team.id)?.rank ?? '—'} team · rating {L.teamStats.get(team.id)?.rating ?? '—'}</span></Link> : <div className="notice">Not in a team.</div>}
          {r && <><h2>Rating trend</h2><div className="card"><Sparkline values={[1500, ...r.history.map((h) => h.rating)]} width={320} height={70} /><div className="dim small">Peak {r.peak}</div></div></>}
        </aside>
      </div>
    </>
  );
}

export default function Pilot() {
  const { id } = useParams();
  const league = useLeague();
  if (league.loading && !league.data) return <Loading what="pilot" />;
  if (league.error) return <ErrorBox error={league.error} />;
  const L = league.data;
  const p = L.profileById.get(id);
  if (!p || p.status !== 'approved') return <div className="notice">No member by that link.</div>;
  return (
    <>
      <div className="crumbs"><Link to="/leaders">Ratings</Link></div>
      <div className="pilot-hero">
        <Avatar profile={p} size={72} />
        <div>
          <h1 style={{ fontSize: 40 }}><Flag code={p.country} /> {p.display_name}</h1>
          <div className="row" style={{ marginTop: 6 }}>
            {p.role === 'admin' && <span className="badge admin">Admin</span>}
            {p.role === 'manager' && <span className="badge admin">Team manager</span>}
            {p.velocidrone_name && <span className="muted small">VelociDrone: {p.velocidrone_name}</span>}
          </div>
        </div>
      </div>
      <PilotCard L={L} profile={p} />
    </>
  );
}
