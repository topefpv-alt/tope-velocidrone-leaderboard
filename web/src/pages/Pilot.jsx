import { Link, useParams } from 'react-router-dom';
import { useLeague } from '../league.js';
import { useSite, dateOnly } from '../lib.js';
import { Avatar, ErrorBox, Flag, Loading, Rel, Sparkline, TeamLogo, TimeGap } from '../components/ui.jsx';
import { BadgeWall, BadgeHistory } from '../components/Badges.jsx';
import { Feed } from '../components/Feed.jsx';
import { FORMATS } from '../../../engine/index.js';
import { RoleBadges } from '../roles.jsx';
import { pilotKey, slugMap } from '../leaderboard-utils.js';

/** Name, flag, avatar, roles and team: the top of a member's page. */
export function PilotHero({ L, profile }) {
  const team = L.teamById.get(profile.team_id);
  return (
    <div className="pilot-hero">
      <Avatar profile={profile} size={72} />
      <div>
        <h1 style={{ fontSize: 40 }}><Flag code={profile.country} /> {profile.display_name}</h1>
        <div className="row" style={{ marginTop: 6 }}>
          <RoleBadges profile={profile} />
          {team && <Link to={`/teams#${team.id}`} className="badge" style={{ borderColor: team.color }}><TeamLogo team={team} size={14} /> {team.name}</Link>}
          {profile.velocidrone_name && <span className="muted small">VelociDrone: {profile.velocidrone_name}</span>}
        </div>
      </div>
    </div>
  );
}

/**
 * Everything about a pilot, for anyone to read: rating, score, achievements, team,
 * races and VelociDrone leaderboards. Also the body of your own profile.
 */
export function PilotCard({ L, profile }) {
  const key = `p:${profile.id}`;
  const r = L.ratingByKey.get(key);
  const s = L.stats.get(key) || {};
  const team = L.teamById.get(profile.team_id);
  const vd = L.vdFor(profile);
  const history = useSite('history');
  const vdEvents = vd ? (history.data || []).filter((e) => pilotKey(e) === vd.key) : [];
  const races = raceResults(L, profile.id);
  const tstats = team && L.teamStats.get(team.id);
  return (
    <>
      <div className="stats">
        <div className="stat"><div className="stat-v">{r?.rating ?? '—'}</div><div className="stat-l">Pilot rating{r ? ` · #${r.rank}` : ''}</div></div>
        <div className="stat"><div className="stat-v">{vd?.score ?? '—'}</div><div className="stat-l">Pilot score{vd ? ` · #${vd.overallRank}` : ''}</div></div>
        <div className="stat"><div className="stat-v">{s.raceWins || 0}</div><div className="stat-l">Race wins</div></div>
        <div className="stat"><div className="stat-v">{s.podiums || 0}</div><div className="stat-l">Podiums</div></div>
        <div className="stat"><div className="stat-v">{s.heatWins || 0}<span className="dim" style={{ fontSize: 16 }}> / {s.heats || 0}</span></div><div className="stat-l">Heat wins / heats</div></div>
        <div className="stat"><div className="stat-v">{vd?.wins ?? 0}</div><div className="stat-l">Track records</div></div>
      </div>
      <p className="dim small" style={{ marginTop: -4 }}>
        Pilot rating comes from FRL races (everyone starts at {L.startRating}). Pilot score comes from the VelociDrone leaderboards of the league's tracks.
        {!profile.velocidrone_name && ' No VelociDrone name on this profile yet, so no leaderboard score.'}
        {profile.velocidrone_name && !vd && ` No time on the league's leaderboard tracks under the VelociDrone name "${profile.velocidrone_name}" yet.`}
      </p>
      <div className="cols" style={{ marginTop: 6 }}>
        <section>
          <h2>Achievements</h2>
          <BadgeWall earned={L.pilotBadges(key)} />
          <h2>Achievement history</h2>
          <p className="dim small" style={{ marginTop: -6 }}>Every badge with the date it was earned. Badges that can be lost (records, top spots) stay here with the date they were held until.</p>
          <BadgeHistory items={L.badgeHistory('pilot', profile.id)} />
          <h2>Races</h2>
          {races.length ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Race</th><th className="hide-sm">Format</th><th>Place</th><th className="hide-sm">Date</th></tr></thead>
                <tbody>
                  {races.map((x) => (
                    <tr key={x.ev.id}>
                      <td><Link className="link" to={`/events/${x.ev.id}`}>{x.ev.name}</Link></td>
                      <td className="hide-sm muted">{FORMATS[x.ev.format]?.label}</td>
                      <td>{x.place ? <><span className={`pos pos-${x.place}`}>{x.place}</span><span className="dim"> / {x.of}</span></> : <span className="dim">{x.ev.status === 'finished' ? '—' : x.ev.status}</span>}</td>
                      <td className="hide-sm dim">{dateOnly(x.ev.startsAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div className="notice">No FRL races yet.</div>}
          {vd && (
            <>
              <h2>VelociDrone leaderboards</h2>
              <TrackRanks tracks={vd.tracks} />
            </>
          )}
        </section>
        <aside>
          <h2>Team</h2>
          {team ? (
            <Link to={`/teams#${team.id}`} className="card hover" style={{ display: 'block', borderTop: `3px solid ${team.color}` }}>
              <div className="row"><TeamLogo team={team} size={28} /><h3 style={{ margin: 0 }}>{team.name}</h3></div>
              <span className="dim small">#{tstats?.rank ?? '—'} team · rating {tstats?.rating ?? '—'}</span>
            </Link>
          ) : <div className="notice">Not in a team.</div>}
          {r && <><h2>Rating trend</h2><div className="card"><Sparkline values={[L.startRating, ...r.history.map((h) => h.rating)]} width={320} height={70} /><div className="dim small">Peak {r.peak}</div></div></>}
          {vd && <><h2>Latest times</h2><Feed events={vdEvents.slice(0, 12)} pilotSlugs={slugMap(L.vdPilots)} /></>}
        </aside>
      </div>
    </>
  );
}

/** A pilot's FRL races, newest first, with their place where the race has standings. */
function raceResults(L, profileId) {
  const out = [];
  for (const ev of L.events) {
    const entry = ev.pilots.find((p) => p.profileId === profileId);
    if (!entry || ev.status === 'draft') continue;
    const st = L.built.get(ev.id)?.standings || [];
    const i = st.findIndex((x) => x.pilotId === entry.id);
    const placed = ev.status === 'finished' || ev.status === 'live';
    out.push({ ev, place: placed && i >= 0 && (ev.format !== 'time_trial' || st[i].time != null) ? i + 1 : null, of: st.length });
  }
  return out.sort((a, b) => String(b.ev.startsAt).localeCompare(String(a.ev.startsAt)));
}

export function TrackRanks({ tracks }) {
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Track</th><th>Rank</th><th className="num">Time</th><th className="hide-sm">Set</th></tr></thead>
        <tbody>
          {[...tracks].sort((a, b) => a.rank - b.rank).map((t) => (
            <tr key={t.trackId}>
              <td><Link to={`/tracks/${t.trackId}`} className="link">{t.trackName}</Link></td>
              <td><span className={`pos pos-${t.rank}`}>{t.rank}</span><span className="dim"> / {t.entries}</span></td>
              <td className="num"><TimeGap s={t.time} gap={t.rank === 1 ? 0 : t.gap} /></td>
              <td className="hide-sm dim"><Rel iso={t.setAt} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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
      <PilotHero L={L} profile={p} />
      <PilotCard L={L} profile={p} />
    </>
  );
}
