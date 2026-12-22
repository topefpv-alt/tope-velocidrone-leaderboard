import { Link, useParams } from 'react-router-dom';
import { useLeague } from '../league.js';
import { useAuth } from '../auth.jsx';
import { dateOnly } from '../lib.js';
import { Avatar, ErrorBox, Flag, Loading, TeamLogo } from '../components/ui.jsx';
import { BadgeWall, BadgeHistory } from '../components/Badges.jsx';
import { TopBadges } from '../components/TopBadges.jsx';
import { FORMATS } from '../../../engine/index.js';
import { hasRole } from '../roles.jsx';

/** A team's own page: logo, colour, rating, pilots, badges and the races it took part in. */
export default function TeamPage() {
  const { id } = useParams();
  const league = useLeague();
  const auth = useAuth();
  if (league.loading && !league.data) return <Loading what="team" />;
  if (league.error) return <ErrorBox error={league.error} />;
  const L = league.data;
  const team = L.teamById.get(id);
  if (!team) return <div className="notice">No such team. <Link className="link" to="/teams">All teams</Link></div>;
  const stat = L.teamStats.get(team.id);
  const members = L.profiles.filter((p) => p.team_id === team.id && p.status === 'approved')
    .map((p) => ({ p, r: L.ratingByKey.get(`p:${p.id}`) || null }))
    .sort((a, b) => (b.r?.rating ?? 1500) - (a.r?.rating ?? 1500));
  const managers = members.filter((m) => hasRole(m.p, 'team_manager'));
  const races = teamRaces(L, team.id);
  const canManage = auth.admin || (auth.manager && auth.profile?.team_id === team.id);
  return (
    <>
      <div className="crumbs"><Link to="/teams">Teams</Link></div>
      <div className="team-hero" style={{ '--tc': team.color || 'var(--cyan)' }}>
        <TeamLogo team={team} size={84} />
        <div style={{ minWidth: 0 }}>
          <div className="kicker" style={{ color: team.color }}>{stat?.rank ? `#${stat.rank} team` : 'Team'}{team.tag ? ` · ${team.tag}` : ''}</div>
          <h1 style={{ margin: '2px 0 4px' }}>{team.name}</h1>
          <div className="dim small">{members.length} pilot{members.length === 1 ? '' : 's'}{managers.length ? ` · managed by ${managers.map((m) => m.p.display_name).join(', ')}` : ''}{canManage ? <> · <Link className="link" to={`/teams#${team.id}`}>Manage team</Link></> : null}</div>
        </div>
      </div>
      <div className="stats">
        <div className="stat"><div className="stat-v">{stat?.rating ?? '—'}</div><div className="stat-l">Team rating{stat?.peak ? ` · peak ${stat.peak}` : ''}</div></div>
        <div className="stat"><div className="stat-v">{stat?.top3 ?? '—'}</div><div className="stat-l">Top-3 pilots average</div></div>
        <div className="stat"><div className="stat-v">{stat?.teamRaces ?? 0}</div><div className="stat-l">Team race heats</div></div>
        <div className="stat"><div className="stat-v">{stat?.teamRaceWins ?? 0}</div><div className="stat-l">Team race wins</div></div>
      </div>
      <p className="dim small">Team rating comes from team races only. The pilots' average is from their own FRL ratings ({stat ? L.teamLine(stat) : 'no pilots yet'}).</p>
      <div className="cols">
        <section>
          <h2>Pilots</h2>
          {members.length ? (
            <div className="table-wrap">
              <table className="rankings">
                <thead><tr><th>#</th><th>Pilot</th><th className="num">Rating</th><th>Top badges</th></tr></thead>
                <tbody>
                  {members.map(({ p, r }, i) => (
                    <tr key={p.id}>
                      <td className={`pos pos-${i + 1}`}>{i + 1}</td>
                      <td><span className="pilot-cell"><Avatar profile={p} size={24} /><Flag code={p.country} /><Link to={`/pilot/${p.id}`}>{p.display_name}</Link>{hasRole(p, 'team_manager') && <span className="badge admin">Manager</span>}</span></td>
                      <td className="num mono">{r?.rating ?? <span className="dim">—</span>}</td>
                      <td><TopBadges badges={L.pilotBadges(`p:${p.id}`)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div className="notice">No pilots yet.</div>}
          <h2>Races</h2>
          {races.length ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Race</th><th className="hide-sm">Format</th><th>Result</th><th className="hide-sm">Date</th></tr></thead>
                <tbody>
                  {races.map((x) => (
                    <tr key={x.ev.id}>
                      <td><Link className="link" to={`/events/${x.ev.id}`}>{x.ev.name}</Link></td>
                      <td className="hide-sm muted">{x.ev.teamEvent && x.ev.format !== 'time_trial' ? 'Team · ' : ''}{FORMATS[x.ev.format]?.label}</td>
                      <td>{x.place ? <><span className={`pos pos-${x.place}`}>{x.place}</span><span className="dim"> / {x.of}{x.who ? ` · ${x.who}` : ''}</span></> : <span className="dim">{x.ev.status === 'finished' ? '—' : x.ev.status}{x.pilots ? ` · ${x.pilots} pilot${x.pilots === 1 ? '' : 's'}` : ''}</span>}</td>
                      <td className="hide-sm dim">{dateOnly(x.ev.startsAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div className="notice">No races yet.</div>}
        </section>
        <aside>
          <h2>Achievements</h2>
          <BadgeWall earned={L.teamBadges(team.id)} kind="team" showLocked={false} />
          {L.badgeHistory('team', team.id).length > 0 && <><h2>Achievement history</h2><BadgeHistory items={L.badgeHistory('team', team.id)} /></>}
        </aside>
      </div>
    </>
  );
}

/**
 * Races the team took part in, newest first. Team races (relays, team points) give the
 * team's place; other races give the best place of one of its pilots.
 */
function teamRaces(L, teamId) {
  const out = [];
  for (const ev of L.events) {
    if (ev.status === 'draft') continue;
    const mine = ev.pilots.filter((p) => p.team === teamId);
    if (!mine.length) continue;
    const b = L.built.get(ev.id);
    let place = null, of = null, who = null;
    if (b && ev.teamEvent && ev.format !== 'time_trial' && Array.isArray(b.teams) && b.teams.length && !ev.settings?.relay) {
      const i = b.teams.findIndex((t) => t.teamId === teamId);
      if (i >= 0 && b.teams[i].points > 0) { place = i + 1; of = b.teams.length; }
    } else if (b?.standings?.length) {
      const st = b.standings.filter((r) => (ev.format === 'time_trial' ? r.time != null : true));
      const ids = ev.settings?.relay ? [teamId] : mine.map((p) => p.id);
      const i = st.findIndex((r) => ids.includes(r.pilotId));
      if (i >= 0 && (ev.status === 'finished' || ev.format === 'time_trial' || b.complete)) {
        place = i + 1; of = st.length;
        if (!ev.settings?.relay) who = mine.find((p) => p.id === st[i].pilotId)?.name;
      }
    }
    out.push({ ev, place, of, who, pilots: mine.length });
  }
  return out.sort((a, b) => String(b.ev.startsAt).localeCompare(String(a.ev.startsAt)));
}
