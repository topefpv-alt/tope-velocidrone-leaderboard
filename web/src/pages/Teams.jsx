import { useLeague } from '../league.js';
import { Avatar, ErrorBox, Flag, Loading } from '../components/ui.jsx';

export default function Teams() {
  const league = useLeague();
  if (league.loading) return <Loading what="teams" />;
  if (league.error) return <ErrorBox error={league.error} />;
  const { teams, profiles, ratings } = league.data;
  const ratingOf = new Map(ratings.filter((r) => r.profileId).map((r) => [r.profileId, r.rating]));
  return (
    <>
      <div className="kicker">Squads</div>
      <h1>Teams</h1>
      <p className="lead">Pick your team on your profile. Team races add up every member's heat points.</p>
      <h2>All teams</h2>
      {teams.length ? (
        <div className="grid wide">
          {teams.map((t) => {
            const members = profiles.filter((p) => p.team_id === t.id && p.status === 'approved').sort((a, b) => (ratingOf.get(b.id) || 0) - (ratingOf.get(a.id) || 0));
            const avg = members.length ? Math.round(members.reduce((n, m) => n + (ratingOf.get(m.id) || 1500), 0) / members.length) : null;
            return (
              <div key={t.id} className="card" style={{ borderTop: `3px solid ${t.color}` }}>
                <div className="row"><span className="team-dot" style={{ background: t.color, width: 16, height: 16 }} /><h3>{t.name}</h3>{t.tag && <span className="badge">{t.tag}</span>}<span className="spacer" />{avg && <span className="mono muted" title="Average rating">⌀ {avg}</span>}</div>
                <div style={{ display: 'grid', gap: 8, marginTop: 14 }}>
                  {members.length ? members.map((m) => (
                    <div key={m.id} className="pilot-cell"><Avatar profile={m} size={24} /><Flag code={m.country} />{m.display_name}<span className="spacer" /><span className="mono dim">{ratingOf.get(m.id) || '—'}</span></div>
                  )) : <span className="dim">No members yet.</span>}
                </div>
              </div>
            );
          })}
        </div>
      ) : <div className="notice">No teams yet. An admin can create them.</div>}
    </>
  );
}
