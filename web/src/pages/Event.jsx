import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { RaceClass } from '../components/ClassTag.jsx';
import { raceClassId, classTitle } from '../classes.js';
import { useAuth } from '../auth.jsx';
import { useAsync, useSite, dateTime, formatTime, leagueTime, leagueClock } from '../lib.js';
import { buildEvent, estimateSchedule, FORMATS, nextHeatFor, settingsFor, seedOrder as seedOrderOf, heatsStartAt } from '../../../engine/index.js';
import { Countdown, ErrorBox, Flag, Loading, StatusBadge, TeamChip, TeamLogo, TeamTag, Ticker, TimeGap } from '../components/ui.jsx';
import { BracketView } from '../components/Bracket.jsx';
import { ResultModal } from '../components/ResultModal.jsx';
import { hasRole } from '../roles.jsx';
import { withProfileTeams, raceView } from '../league.js';
import { CustomTrackHowTo, ModeTip } from '../components/CustomTrackHowTo.jsx';

export default function EventPage() {
  const { id } = useParams();
  const auth = useAuth();
  const meta = useSite('meta');
  const data = useAsync(async () => {
    const [event, profiles, teams] = await Promise.all([api.event(id), api.profiles(), api.teams()]);
    const profileById = new Map(profiles.map((p) => [p.id, p]));
    return { event: event && withProfileTeams(event, profileById), profileById, teamById: new Map(teams.map((t) => [t.id, t])) };
  }, [id]);
  const [tab, setTab] = useState(null);
  const [heat, setHeat] = useState(null);
  const [error, setError] = useState(null);
  const [now, setNow] = useState(Date.now());
  const ev0 = data.data?.event;
  const q0 = ev0?.settings?.qualifying;
  // While racing or qualifying, keep the page fresh: new results move every estimate.
  const busy = ev0?.status === 'live' || (q0?.sync && !ev0?.qualifyingStatus?.done && Date.now() < Date.parse(q0.closesAt) + 36e5);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (!busy) return undefined;
    const t = setInterval(() => data.reload(), 30000);
    return () => clearInterval(t);
  }, [busy, data.reload]);
  if (data.loading && !data.data) return <Loading what="race" />;
  if (data.error) return <ErrorBox error={data.error} />;
  const { event, profileById, teamById } = data.data;
  if (!event) return <div className="notice">Race not found.</div>;
  let built;
  try { built = buildEvent(event); } catch (err) { return <ErrorBox error={err} />; }
  // Team relay: heats and standings hold teams, which stand in for pilots ("view").
  const relay = built.unit === 'team';
  // Custom (user-made) track: set on the race, or a league leaderboard track marked custom.
  const customTrack = !!event.trackId && (event.settings?.trackOfficial === false || (meta.data?.tracks || []).some((t) => String(t.id) === String(event.trackId) && t.official === false));
  const view = raceView(event, built, teamById);
  const fmt = FORMATS[event.format];
  const s = settingsFor(event);
  const schedule = event.format !== 'time_trial' && ['open', 'live', 'finished'].includes(event.status) ? estimateSchedule(view, built.heats, now) : [];
  const hasQualifying = event.format !== 'time_trial' && event.settings?.qualifying?.sync;
  const etaOf = (heatId) => { const x = schedule.find((y) => y.heat.id === heatId); return x && !x.done ? leagueClock(x.start) : null; };
  const tabs = [
    event.format !== 'time_trial' && ['bracket', event.format === 'bump_up' ? 'Brackets' : 'Heats'],
    (schedule.length > 0 || hasQualifying) && ['schedule', 'Schedule'],
    ['standings', 'Standings'],
    (relay || (event.teamEvent && event.format !== 'time_trial')) && ['teams', relay ? `Teams (${built.racers.length + built.waitingTeams.length})` : 'Teams'],
    ['pilots', `Pilots (${event.pilots.length})`],
  ].filter(Boolean);
  const active = tab || tabs[0][0];
  const mine = auth.profile && event.pilots.find((p) => p.profileId === auth.profile.id);
  const meId = relay ? mine?.team : mine?.id;
  const country = (pid) => profileById.get(view.pilots.find((p) => p.id === pid)?.profileId)?.country;
  const plainName = (pid) => view.pilots.find((p) => p.id === pid)?.name ?? '?';
  // Your own name (or your team, in a relay) stands out everywhere on the race page.
  const name = (pid) => (meId && pid === meId ? <b className="me">{plainName(pid)}</b> : plainName(pid));
  const myNext = meId ? nextHeatFor(schedule, meId) : null;
  const upNext = built.nextHeat && schedule.find((x) => x.heat.id === built.nextHeat.id);
  const late = schedule.some((x) => x.overdue);

  const join = async () => { setError(null); try { await api.join(event.id, auth.profile); data.reload(); } catch (e) { setError(e); } };
  const leave = async () => { setError(null); try { await api.leave(event.id, auth.profile.id); data.reload(); } catch (e) { setError(e); } };

  return (
    <>
      <div className="crumbs"><Link to="/events">Races</Link> / {fmt?.label}</div>
      <div className="event-hero">
        <div>
          <div className="row" style={{ marginBottom: 12 }}><StatusBadge status={event.status} />{event.teamEvent && event.format !== 'time_trial' && <span className="badge">Team race</span>}<span className="date muted">{dateTime(event.startsAt)}</span></div>
          <h1>{event.name}</h1>
          <p className="lead">{event.description || fmt?.blurb}</p>
          <RaceClass id={raceClassId(event, meta.data?.tracks || [])} />
          <p className="dim small" style={{ marginTop: 8 }}>
            {fmt?.label}{event.trackName ? ` · ${event.trackId ? event.trackName : 'Track TBA'}` : ''}{event.format === 'time_trial' && event.settings?.track2 ? ` + ${event.settings.track2.name || 'Track ' + event.settings.track2.id} (placing by the sum of both times)` : ''}
            {event.format === 'bump_up' && ` · brackets of ${s.bracketSize}, top ${s.bumpCount} bump up, ${s.heatsPerBracket} heats each`}
            {event.format === 'single_elim' && ` · heats of ${s.heatSize}, top ${s.advanceCount} advance`}
            {event.format === 'points' && ` · ${s.rounds} rounds, heats of ${s.heatSize}`}
            {event.format === 'round_robin' && ` · heats of ${s.heatSize}, everyone meets everyone${s.rounds > 1 ? ` ${s.rounds} times` : ''}`}
            {event.format === 'double_elim' && ` · heats of ${s.heatSize}, top ${s.advanceCount} advance, losers bracket`}
            {relay && ` · team relay, ${built.settings.teamSize ?? 3} pilots per team (heats and brackets count teams)`}
          </p>
          {hasQualifying && (
            <ol className="race-plan">
              <li><b>{leagueClock(Date.parse(event.settings.qualifying.opensAt))}–{leagueClock(Date.parse(event.settings.qualifying.closesAt))}</b>Qualifying</li>
              <li><b>{schedule.length ? `${leagueClock(schedule[0].start)}–${schedule.some((x) => !x.done) ? '~' : ''}${leagueClock(schedule[schedule.length - 1].end)}` : leagueClock(heatsStartAt(event))}</b>Heats{event.status === 'finished' ? ' (finished)' : ''}</li>
            </ol>
          )}
          {event.settings?.qualifying?.sync && !event.trackId && event.status !== 'finished' && (
            <div className="error small" style={{ marginTop: 10 }}>
              <b>Track TBA.</b> {event.format === 'time_trial' ? 'Time trial' : 'Qualifying'} times can't be read until a race manager picks the track.
              {Date.now() >= Date.parse(event.settings.qualifying.opensAt) ? ' The window is already open: laps flown in it still count once the track is set.' : ` Pick it before ${dateTime(event.settings.qualifying.opensAt)} (Latvian time).`}
              {auth.raceManager && <> <Link className="link" to={`/admin/events/${event.id}`}>Pick the track →</Link></>}
            </div>
          )}
          <QualifyingBanner event={event} />
          {event.settings?.qualifying?.sync && event.status !== 'finished' && (() => {
            const cls = raceClassId(event, meta.data?.tracks || []);
            const lt = (meta.data?.tracks || []).find((t) => String(t.id) === String(event.trackId));
            return <ModeTip raceMode={lt?.raceMode ?? 6} classId={cls} classTitle={cls ? classTitle(cls) : null} what={event.format === 'time_trial' ? 'the time trial' : 'qualifying'} />;
          })()}
          {event.format === 'time_trial' && event.settings?.track2
            ? <CustomTrackHowTo tracks={[
              { id: event.trackId, name: event.trackName, custom: customTrack },
              { id: event.settings.track2.id, name: event.settings.track2.name, custom: event.settings.track2.official === false || (meta.data?.tracks || []).some((t) => String(t.id) === String(event.settings.track2.id) && t.official === false) },
            ]} />
            : customTrack && <CustomTrackHowTo name={event.trackName} id={event.trackId} />}
        </div>
        <div style={{ display: 'grid', gap: 12, justifyItems: 'end' }}>
          {event.status === 'open' && <Countdown to={event.startsAt} />}
          <div className="row">
            {event.status === 'open' && auth.pilot && (mine ? <button className="btn ghost" onClick={leave}>Leave race</button> : <button className="btn" onClick={join}>Sign up</button>)}
            {event.status === 'open' && !auth.signedIn && <Link to="/login" className="btn">Log in to sign up</Link>}
            {event.status === 'open' && auth.signedIn && !auth.approved && <span className="muted small">Sign-up opens once an admin approves you</span>}
            {auth.raceManager && <Link to={`/admin/events/${event.id}`} className="btn ghost">Manage</Link>}
          </div>
        </div>
      </div>
      <ErrorBox error={error} />
      {event.status === 'open' && auth.manager && <TeamSignup event={event} auth={auth} profileById={profileById} teamById={teamById} reload={data.reload} setError={setError} />}
      {myNext && (
        <div className="card glow my-heat" style={{ marginTop: 18 }}>
          <div className="row">
            <span className="badge live">{relay ? "Your team's next heat" : 'Your next heat'}</span><b>{myNext.heat.name}</b>
            <span className="muted">{myNext.heat.slots.map((id, i) => <span key={id || i}>{i > 0 && ' · '}{id ? name(id) : 'TBD'}</span>)}</span>
            <span className="spacer" />
            <span className="big-ticker">{myNext.heat.id === built.nextHeat?.id && event.status === 'live' && myNext.start <= now ? <span className="ticker">You're up!</span> : <>in <Ticker to={myNext.start} done="any moment" /></>}</span>
          </div>
          <p className="dim small" style={{ margin: '8px 0 0' }}>{myNext.start > now ? `About ${leagueClock(myNext.start)} Latvian time. ` : 'Get ready: your heat is next. '}An estimate from everyone's qualifying times: it moves as heats finish{late ? ', and the race is running a little late right now' : ''}. Be ready early.</p>
        </div>
      )}
      {built.nextHeat && event.status === 'live' && (
        <div className="card glow" style={{ marginTop: 18 }}>
          <div className="row">
            <span className="badge live">Up next</span><b>{built.nextHeat.name}</b>
            <span className="muted">{built.nextHeat.slots.map((id, i) => <span key={id || i}>{i > 0 && ' · '}{id ? name(id) : 'TBD'}</span>)}</span>
            {upNext && <span className="dim small">{upNext.start > now ? <>starts in <Ticker to={upNext.start} /> (~{leagueClock(upNext.start)})</> : upNext.overdue ? 'running late' : 'racing now'}</span>}
            <span className="spacer" />
            {auth.raceManager && <button className="btn small" onClick={() => setHeat(built.nextHeat)}>Enter result</button>}
          </div>
        </div>
      )}

      <div className="tabs" role="tablist">
        {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={active === k} onClick={() => setTab(k)}>{l}</button>)}
      </div>

      {active === 'bracket' && (
        <>
          {auth.raceManager && <p className="dim small">Race manager: click a heat (or a bracket's H1/H2/H3) to enter its result.</p>}
          <BracketView event={view} built={built} profileById={profileById} onHeatClick={auth.raceManager ? setHeat : undefined} meId={meId} etaOf={etaOf} />
        </>
      )}
      {active === 'schedule' && <Schedule event={event} built={built} schedule={schedule} name={name} meId={meId} nextId={built.nextHeat?.id} live={event.status === 'live'} now={now} />}
      {active === 'standings' && <Standings event={view} built={built} name={name} country={country} teamById={teamById} meId={meId} relay={relay} />}
      {active === 'teams' && (relay ? <RelayTeams event={event} built={built} view={view} teamById={teamById} myTeam={mine?.team} /> : <TeamTable event={event} built={built} teamById={teamById} />)}
      {active === 'pilots' && (() => { const two2 = event.format === 'time_trial' && event.settings?.track2; const per2 = event.qualifyingStatus?.trackTimes || {}; return (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Seed</th><th>Pilot</th><th className="hide-sm">Team</th>{two2 && <><th className="num"><span className="hide-sm">{event.trackName || 'Track 1'}</span><span className="show-sm">Track 1</span></th><th className="num"><span className="hide-sm">{two2.name || 'Track 2'}</span><span className="show-sm">Track 2</span></th></>}<th className="num">{two2 ? 'Total' : 'Seed time'}</th></tr></thead>
            <tbody>
              {[...event.pilots].sort((a, b) => (a.seedTime ?? 1e9) - (b.seedTime ?? 1e9)).map((p, i, all) => (
                <tr key={p.id} className={mine && p.id === mine.id ? 'me-row' : ''}><td className="pos">{i + 1}</td><td><span className="pilot-cell"><Flag code={profileById.get(p.profileId)?.country} />{mine && p.id === mine.id ? <b className="me">{p.name}</b> : p.name}{!p.profileId && <span className="dim small">guest</span>}</span></td><td className="hide-sm"><TeamTag team={teamById.get(p.team)} /></td>{two2 && [0, 1].map((k) => <td key={k} className="num mono">{per2[p.id]?.[k] != null ? formatTime(per2[p.id][k]) : <span className="dim">—</span>}</td>)}<td className="num mono">{p.seedTime != null ? <TimeGap plain s={p.seedTime} gap={p.seedTime - all[0].seedTime} /> : <NoTime event={event} />}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ); })()}
      {relay && event.pilots.some((p) => !p.team) && <p className="dim small">Pilots without a team don't race in a team relay: {event.pilots.filter((p) => !p.team).map((p) => p.name).join(', ')}.</p>}
      {heat && <ResultModal event={view} relay={relay} heat={heat} onClose={() => setHeat(null)} onSaved={() => { setHeat(null); data.reload(); }} />}
    </>
  );
}

function Standings({ event, built, name, country, teamById, meId, relay }) {
  // Two-track time trial: each track's time, total = sum. Pilots with one track come next.
  const two = event.format === 'time_trial' && event.settings?.track2;
  const per = event.qualifyingStatus?.trackTimes || {};
  const partial = (id) => (per[id] || []).filter((t) => t != null);
  const rows = two
    ? [...built.standings.filter((r) => r.time != null), ...built.standings.filter((r) => r.time == null)
      .sort((a, b) => partial(b.pilotId).length - partial(a.pilotId).length || partial(a.pilotId).reduce((x, y) => x + y, 0) - partial(b.pilotId).reduce((x, y) => x + y, 0))]
    : built.standings;
  if (!rows.length) return <div className="notice">No standings yet.</div>;
  const podium = built.complete ? rows.slice(0, 3) : [];
  const teamOf = (pid) => teamById.get(event.pilots.find((p) => p.id === pid)?.team);
  return (
    <>
      {event.format !== 'time_trial' && <p className="dim small">Equal points: the better finish in the last heat wins (motocross rule).</p>}
      {podium.length === 3 && (
        <div className="podium" style={{ margin: '10px auto 30px' }}>
          {[1, 0, 2].map((i) => (
            <div key={i} className={`step p${i + 1}`}>
              <div className="medal">{i + 1}</div>
              <div className="who"><Flag code={country(podium[i].pilotId)} /> {name(podium[i].pilotId)}</div>
              <div className="dim small">{podium[i].points != null ? `${podium[i].points} pts` : podium[i].time ? formatTime(podium[i].time) : ''}</div>
            </div>
          ))}
        </div>
      )}
      {!built.complete && <p className="dim small">Provisional: the race isn't finished yet.</p>}
      <div className="table-wrap">
        <table className={two ? 'tt2' : undefined}>
          <thead><tr><th>#</th><th>{relay ? 'Team' : 'Pilot'}</th>{!relay && <th className="hide-sm">Team</th>}{event.format === 'bump_up' && <th>Bracket</th>}{['single_elim', 'double_elim'].includes(event.format) && <th>Out in</th>}{two && <><th className="num" title={event.trackName || 'Track 1'}><span className="hide-sm">{event.trackName || 'Track 1'}</span><span className="show-sm">Track 1</span></th><th className="num" title={two.name || 'Track 2'}><span className="hide-sm">{two.name || 'Track 2'}</span><span className="show-sm">Track 2</span></th></>}<th className="num">{event.format === 'time_trial' ? (two ? 'Total' : 'Time') : 'Points'}</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.pilotId} className={`${i === 0 && built.complete ? 'podium-1' : ''} ${meId && r.pilotId === meId ? 'me-row' : ''}`}>
                <td className={`pos pos-${i + 1}`}>{i + 1}</td>
                <td><span className="pilot-cell">{relay ? <TeamLogo team={teamById.get(r.pilotId)} size={18} /> : <Flag code={country(r.pilotId)} />}<span className="pilot-stack">{name(r.pilotId)}{!relay && <TeamChip team={teamOf(r.pilotId)} className="show-sm" />}</span></span></td>
                {!relay && <td className="hide-sm"><TeamTag team={teamOf(r.pilotId)} /></td>}
                {event.format === 'bump_up' && <td className="mono">{r.bracket || '—'}</td>}
                {['single_elim', 'double_elim'].includes(event.format) && <td className="muted">{r.round === 'Final' ? 'Final' : r.round}</td>}
                {two && [0, 1].map((k) => <td key={k} className="num mono">{per[r.pilotId]?.[k] != null ? formatTime(per[r.pilotId][k]) : <span className="dim">—</span>}</td>)}
                <td className="num mono">{event.format === 'time_trial' ? (r.time != null ? <TimeGap plain s={r.time} gap={r.time - rows[0].time} /> : <NoTime event={event} pilotId={r.pilotId} />) : r.points ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function TeamTable({ event, built, teamById }) {
  if (!built.teams.length) return <div className="notice">No team points yet. Only pilots who are in a team score for it.</div>;
  const max = Math.max(1, ...built.teams.map((t) => t.points));
  return (
    <>
    <p className="muted small">Every finish scores heat points for the pilot's team, using the race's points table. A team's points are its pilots' points added up.</p>
    <div className="grid wide">
      {built.teams.map((t, i) => {
        const team = teamById.get(t.teamId);
        return (
          <div key={t.teamId} className={`card ${i === 0 ? 'glow' : ''}`} style={{ borderColor: team?.color }}>
            <div className="row"><span className={`pos pos-${i + 1}`} style={{ fontSize: 28 }}>{i + 1}</span><h3 style={{ color: team?.color }}>{team?.name || 'Team'}</h3><span className="spacer" /><b className="mono" style={{ fontSize: 22 }}>{t.points}</b></div>
            <div className="bar" style={{ marginTop: 12 }}><i style={{ width: `${(t.points / max) * 100}%`, background: team?.color }} /></div>
            <div className="dim small" style={{ marginTop: 8 }}>{t.pilots} pilots · {event.pilots.filter((p) => p.team === t.teamId).map((p) => p.name).join(', ')}</div>
          </div>
        );
      })}
    </div>
    </>
  );
}

/** Team relay: every team's sign-ups, whether it has enough pilots to race, and its seed. */
function RelayTeams({ event, built, view, teamById, myTeam }) {
  const size = built.settings.teamSize ?? 3;
  const ranked = new Map(seedOrderOf(view.pilots).map((id, i) => [id, i + 1]));
  const cards = [
    ...view.pilots.map((r) => ({ id: r.id, ready: true, seed: ranked.get(r.id), time: r.seedTime })),
    ...built.waitingTeams.map((w) => ({ id: w.teamId, ready: false, need: w.need - w.have })),
  ];
  if (!cards.length) return <div className="notice">No teams yet. Pilots sign up and race for the team on their profile; team managers can sign their pilots up.</div>;
  return (
    <>
      <p className="muted small">A team races once {size} of its pilots have signed up. Seeding adds up each team's best {size} qualifying times.</p>
      <div className="grid wide">
        {cards.map((c) => {
          const team = teamById.get(c.id);
          const crew = event.pilots.filter((p) => p.team === c.id);
          return (
            <div key={c.id} className={`card team-roster ${c.id === myTeam ? 'mine' : ''}`} style={{ borderColor: team?.color, '--team': team?.color }}>
              <div className="row"><TeamLogo team={team} size={28} /><h3 style={{ color: team?.color }}>{team?.name || 'Team'}</h3><span className="spacer" />
                {c.ready ? <span className="badge open">Seed {c.seed}</span> : <span className="badge pending">Needs {c.need} more</span>}</div>
              <div className="dim small" style={{ margin: '6px 0 10px' }}>{crew.length} signed up{c.ready && crew.length > size ? `, ${size} fly each heat` : !c.ready ? ` of ${size}` : ""}{c.ready && c.time != null ? ` · seed time ${formatTime(c.time)}` : c.ready ? ' · no seed time yet' : ''}</div>
              {crew.map((p) => <div key={p.id} className="row small" style={{ gap: 8 }}><span className="team-dot" style={{ background: team?.color }} />{p.name}<span className="spacer" /><span className="mono dim">{p.seedTime != null ? formatTime(p.seedTime) : '—'}</span></div>)}
            </div>
          );
        })}
      </div>
    </>
  );
}

/** Team managers sign their own pilots up (the database only allows their team, and only while sign-ups are open). */
function TeamSignup({ event, auth, profileById, teamById, reload, setError }) {
  const team = teamById.get(auth.profile.team_id);
  const mine = [...profileById.values()].filter((p) => p.team_id === auth.profile.team_id && p.status === 'approved' && hasRole(p, 'pilot')).sort((a, b) => a.display_name.localeCompare(b.display_name));
  const entered = new Set(event.pilots.map((p) => p.profileId));
  const run = (p) => p.then(reload, setError);
  return (
    <div className="card" style={{ marginTop: 18, borderColor: team?.color }}>
      <div className="row" style={{ marginBottom: 10 }}><TeamLogo team={team} size={18} /><b>Sign up {team?.name} pilots</b><span className="spacer" />
        {mine.some((p) => !entered.has(p.id)) && <button className="btn small" onClick={() => run(Promise.all(mine.filter((p) => !entered.has(p.id)).map((p) => api.join(event.id, p))))}>Sign up everyone</button>}
      </div>
      <div className="badges">
        {mine.map((p) => entered.has(p.id)
          ? <button key={p.id} className="btn small ghost" title="Withdraw" onClick={() => run(api.leave(event.id, p.id))}>✓ {p.display_name} ✕</button>
          : <button key={p.id} className="btn small ghost" onClick={() => run(api.join(event.id, p))}>+ {p.display_name}</button>)}
      </div>
    </div>
  );
}

/** Every heat with its estimated start, in Latvian time. */
/** Qualifying, then every heat: finished ones with when they ended and who won, the rest with estimates. */
function Schedule({ event, built, schedule, name, meId, nextId, live, now }) {
  const q = event.format !== 'time_trial' && event.settings?.qualifying?.sync ? event.settings.qualifying : null;
  const qOpen = q && now >= Date.parse(q.opensAt) && now <= Date.parse(q.closesAt) && !event.qualifyingStatus?.done;
  const qDone = q && (event.qualifyingStatus?.done || now > Date.parse(q.closesAt));
  const winner = (heatId) => { const e = event.results?.[heatId]?.entries?.find((x) => x.position === 1 && !x.dnf); return e ? name(e.pilotId) : null; };
  const left = schedule.filter((x) => !x.done);
  return (
    <>
      <p className="dim small">Times are Latvian time. Heats still to race are estimated from qualifying times, with about 1 minute between heats of the same {built.unit === 'team' ? 'teams' : 'pilots'} and 3 minutes when new ones line up; they move as results come in.{left.length > 0 && ` About ${leagueClock(left[left.length - 1].end)} for the last heat.`}</p>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Time</th><th>What</th><th>{built.unit === 'team' ? 'Teams' : 'Pilots'}</th><th className="num">Status</th></tr></thead>
          <tbody>
            {q && (
              <tr className={qDone ? 'dim' : qOpen ? 'me-row' : ''}>
                <td className="mono">{leagueClock(Date.parse(q.opensAt))}–{leagueClock(Date.parse(q.closesAt))}</td>
                <td><b>Qualifying</b>{qOpen && <span className="badge live" style={{ marginLeft: 8 }}>Open</span>}</td>
                <td className="muted">Fly {event.trackId ? event.trackName || 'the race track' : 'the race track (TBA)'}: your best lap in the window is your seed</td>
                <td className="num">{qDone ? 'finished' : qOpen ? <>closes in <Ticker to={q.closesAt} /></> : <>in <Ticker to={q.opensAt} /></>}</td>
              </tr>
            )}
            {schedule.map((x) => {
              const mineHere = meId && x.heat.slots.includes(meId);
              const w = x.done && winner(x.heat.id);
              return (
                <tr key={x.heat.id} className={`${x.done ? 'dim' : ''} ${mineHere ? 'me-row' : ''}`}>
                  <td className="mono">{x.done ? leagueClock(x.end) : x.start <= now ? 'now' : `~${leagueClock(x.start)}`}</td>
                  <td><b>{x.heat.name}</b>{live && x.heat.id === nextId && <span className="badge live" style={{ marginLeft: 8 }}>Next</span>}</td>
                  <td className="muted">{x.heat.slots.map((id, i) => <span key={id || i}>{i > 0 && ' · '}{id ? name(id) : 'TBD'}</span>)}</td>
                  <td className="num">{x.done ? <span>finished{w && <> · 🏆 {w}</>}</span> : x.start > now ? <Ticker to={x.start} /> : x.overdue ? 'late' : 'now'}</td>
                </tr>
              );
            })}
            {!schedule.length && <tr><td colSpan={4} className="dim">Heats appear once {built.unit === 'team' ? 'teams' : 'pilots'} are signed up.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

function QualifyingBanner({ event }) {
  const q = event.settings?.qualifying;
  if (!q?.sync || !q.opensAt || !q.closesAt) return null;
  const now = Date.now();
  const st = event.qualifyingStatus;
  const track = event.trackId ? event.trackName || 'the race track' : 'the race track (TBA)';
  const trackText = event.format === 'time_trial' && event.settings?.track2 ? `${track} and ${event.settings.track2.name || 'the second track'}` : track;
  const tt = event.format === 'time_trial';
  const name = tt ? 'Time trial' : 'Qualifying';
  const lastRead = st?.lastSyncAt ? ` (last read ${leagueTime(st.lastSyncAt).replace(/^\w+ \d+ \w+, /, '')})` : '';
  const join = tt && q.autoJoin ? ' Every registered FRL pilot who flies it is in automatically.' : '';
  let label, text, live = false;
  if (st?.done || now > Date.parse(q.closesAt)) {
    label = st?.done ? `${name} closed: results final` : `${name} closed`;
    text = `Laps set on ${trackText} from ${leagueTime(q.opensAt)} to ${leagueTime(q.closesAt)} counted.${st?.done ? '' : ' The last read of the leaderboard is still to come.'}`;
  } else if (now < Date.parse(q.opensAt)) {
    label = `${name} opens soon`;
    text = `Fly ${trackText} between ${leagueTime(q.opensAt)} and ${leagueTime(q.closesAt)}. ${trackText !== track ? 'Your best lap on each track in that window counts; the lowest total wins' : `Your best lap in that window is your ${tt ? 'time; the fastest wins' : 'seed'}`}.${join}`;
  } else {
    live = true;
    label = `${name} open`;
    text = `Fly ${trackText} until ${leagueTime(q.closesAt)}. Times come from the VelociDrone leaderboard about every minute${lastRead}. Set your VelociDrone name on your profile so your laps are matched.${join}`;
  }
  const waiting = now < Date.parse(q.opensAt);
  const ticking = !st?.done && now <= Date.parse(q.closesAt);
  return (
    <div className={`qual-banner ${live ? 'live' : ''}`}>
      <span className={`badge ${live ? 'live' : ''}`}>{label}</span>
      {ticking && <span className="qual-ticker">{waiting ? 'opens in' : 'closes in'} <Ticker to={waiting ? q.opensAt : q.closesAt} /></span>}
      <span className="small">{text}</span>
    </div>
  );
}

/** Why a pilot has no time: with automatic qualifying, only laps set inside the window count. */
function NoTime({ event, pilotId }) {
  const q = event.settings?.qualifying;
  if (!q?.sync) return '—';
  const per = pilotId && event.settings?.track2 ? event.qualifyingStatus?.trackTimes?.[pilotId] : null;
  if (per?.some((t) => t != null)) return <span className="dim small" title="A total needs a lap on both tracks">One track only</span>;
  const started = Date.now() >= Date.parse(q.opensAt);
  return <span className="dim small" title="VelociDrone keeps one best lap per pilot. A lap only counts here if it was set inside the qualifying window, so a pilot whose older best is faster gets no time.">{started ? 'No lap in window' : 'Not open yet'}</span>;
}
