import { useMemberNames, PilotName } from '../names.jsx';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { api } from '../api.js';
import { useAsync, useSite, dateTime } from '../lib.js';
import { Countdown, Flag, StatusBadge, Time, Rel, TeamLogo } from '../components/ui.jsx';
import { useLeague } from '../league.js';
import { Feed, mergeFeed } from '../components/Feed.jsx';
import { slugMap, newestFirst } from '../leaderboard-utils.js';
import { TrackCard } from './Tracks.jsx';
import { ClassTag } from '../components/ClassTag.jsx';
import { raceClassId } from '../classes.js';

const HOME_TRACKS = 4;

export default function Home() {
  const names = useMemberNames();
  const auth = useAuth();
  const meta = useSite('meta');
  const history = useSite('history');
  const pilots = useSite('pilots');
  const league = useLeague();
  const events = useAsync(() => api.events(), [auth.approved]);
  const tracks = meta.data?.tracks || [];
  const recordsBroken = (history.data || []).filter((e) => e.record).length;
  const upcoming = (events.data || []).filter((e) => e.status !== 'finished' && e.status !== 'draft');
  const live = upcoming.find((e) => e.status === 'live');
  const next = upcoming.filter((e) => e.status === 'open').sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];

  return (
    <>
      <section className="hero">
        <div className="hero-rings"><span /><span /><span /></div>
        <div className="kicker">● FRL · Live VelociDrone timing</div>
        <h1><span className="grad-text">Fly faster.</span><span className="line2">Climb the board.</span></h1>
        <p className="lead">Lap records, personal bests and league races. Leaderboards refresh every 10 minutes, and members race in bump-up brackets, eliminations, points series and team battles.</p>
        <div className="stats">
          <div className="stat"><div className="stat-v">{tracks.length || '—'}</div><div className="stat-l">Tracks</div></div>
          <div className="stat"><div className="stat-v">{pilots.data?.length ?? '—'}</div><div className="stat-l">Pilots</div></div>
          <div className="stat"><div className="stat-v">{(history.data || []).length}</div><div className="stat-l">New PBs logged</div></div>
          <div className="stat"><div className="stat-v">{recordsBroken}</div><div className="stat-l">Records broken</div></div>
        </div>
      </section>

      {(live || next) && (
        <section>
          <h2>Race control <Link className="more" to="/events">Full schedule →</Link></h2>
          <div className="grid wide">
            {live && (() => {
              const ends = live.format === 'time_trial' ? live.settings?.qualifying?.closesAt : null;
              return (
                <Link to={`/events/${live.id}`} className="card glow hover event-card">
                  <div className="row"><StatusBadge status="live" /><span className="spacer" /><ClassTag id={raceClassId(live, tracks)} small /></div>
                  <div className="title">{live.name}</div>
                  <div className="card-facts">
                    <span>{live.trackId ? live.trackName : 'Track TBA'}{live.format === 'time_trial' && live.settings?.track2 ? ` + ${live.settings.track2.name}` : ''}</span>
                    <span>{live.pilots.length} pilots</span>
                  </div>
                  {ends ? (
                    <div className="card-times">
                      <div><small>Started</small>{dateTime(live.startsAt)}</div>
                      <div><small>Ends</small><b>{dateTime(ends)}</b></div>
                      <div className="card-left"><small>Time left</small><Countdown to={ends} small /></div>
                    </div>
                  ) : <div className="card-times"><div><small>Started</small>{dateTime(live.startsAt)}</div></div>}
                  <div className="foot-row">{live.format === 'time_trial' ? 'See the times →' : 'Watch the bracket →'}</div>
                </Link>
              );
            })()}
            {next && (
              <Link to={`/events/${next.id}`} className="card hover event-card">
                <div className="row"><StatusBadge status="open" /><span className="spacer" /><ClassTag id={raceClassId(next, tracks)} small /></div>
                <div className="date">{dateTime(next.startsAt)}</div>
                <div className="title">{next.name}</div>
                <div className="card-facts"><span>{next.trackId ? next.trackName || 'Track' : 'Track TBA'}{next.format === 'time_trial' && next.settings?.track2 ? ` + ${next.settings.track2.name}` : ''}</span></div>
                <Countdown to={next.startsAt} />
                <div className="foot-row">{next.pilots.length} signed up · Join now →</div>
              </Link>
            )}
          </div>
        </section>
      )}
      {!auth.signedIn && (
        <section className="card glow" style={{ marginTop: 30 }}>
          <div className="row">
            <div>
              <h3>Race in the league</h3>
              <p className="muted" style={{ margin: '6px 0 0' }}>Log in with Discord to sign up for bump-up brackets, team clashes and rated races, and to join a team. An admin approves new members.</p>
            </div>
            <span className="spacer" />
            <Link to="/login" className="btn">Log in</Link>
          </div>
        </section>
      )}

      <h2>Track records <Link className="more" to="/tracks">All leaderboards →</Link></h2>
      {/* Newest tracks first; the main screen shows one row's worth, the rest are on the Leaderboards page. */}
      <div className="grid">{newestFirst(tracks).slice(0, HOME_TRACKS).map((t) => <TrackCard key={t.id} t={t} />)}</div>
      {tracks.length > HOME_TRACKS && <p className="dim small" style={{ marginTop: 10 }}>{tracks.length - HOME_TRACKS} older track{tracks.length - HOME_TRACKS === 1 ? '' : 's'} on <Link className="link" to="/tracks">All leaderboards →</Link></p>}

      <div className="cols">
        <section>
          <h2>Latest results <Link className="more" to="/history">History →</Link></h2>
          <Feed events={mergeFeed(history.data, league.data?.feed()).slice(0, 12)} pilotSlugs={slugMap(pilots.data)} />
        </section>
        <div>
        <section>
          <h2>Top pilots <Link className="more" to="/pilots">All →</Link></h2>
          <div className="table-wrap">
            <table>
              <tbody>
                {(pilots.data || []).slice(0, 10).map((p) => (
                  <tr key={p.key} className={p.overallRank === 1 ? 'podium-1' : ''}>
                    <td className={`pos pos-${p.overallRank}`}>{p.overallRank}</td>
                    <td><span className="pilot-cell"><Flag code={p.country} /><Link to={`/pilots/${p.slug}`}><PilotName vd={p.name} names={names} /></Link></span></td>
                    <td className="num mono">{p.score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">Score adds up 1000 × record ÷ your time on every track.</p>
          {meta.data && <p className="dim small">Leaderboards updated <Rel iso={meta.data.updatedAt} />.</p>}
        </section>
        <TopTeams L={league.data} />
        </div>
      </div>
    </>
  );
}

/** League teams by team rating (average of the top 3 pilot ratings), with the all-pilot average under it. */
function TopTeams({ L }) {
  const rows = (L?.teamTable || []).filter((t) => t.rating != null).slice(0, 5);
  if (!rows.length) return null;
  return (
    <section>
      <h2>Top teams <Link className="more" to="/teams">All teams →</Link></h2>
      <div className="table-wrap">
        <table>
          <tbody>
            {rows.map((t) => {
              const team = L.teamById.get(t.teamId);
              return (
                <tr key={t.teamId} className={L.teamStats.get(t.teamId)?.soleTop ? 'podium-1' : ''}>
                  <td className={`pos pos-${t.rank}`}>{t.rank}</td>
                  <td><span className="pilot-cell"><TeamLogo team={team} size={20} /><Link to={team ? `/teams/${team.id}` : '/teams'} style={{ color: team?.color }}>{team?.name || 'Team'}</Link>{team?.tag && <span className="badge">{team.tag}</span>}</span><span className="dim small">{t.members} pilots</span></td>
                  <td className="num" style={{ textAlign: 'right' }}><span className="team-rating">{t.rating}</span><span className="team-total">{L.teamLine(t)}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted small">Team rating comes from team relay races. Under it: the average of the team's 3 best pilot ratings, and of all its pilots.</p>
    </section>
  );
}
