import { Link } from 'react-router-dom';
import { useLeague } from '../league.js';
import { dateTime, leagueClock, useSite } from '../lib.js';
import { ClassTag } from '../components/ClassTag.jsx';
import { raceClassId } from '../classes.js';
import { ErrorBox, Loading, StatusBadge, Ticker } from '../components/ui.jsx';
import { FORMATS, heatsStartAt } from '../../../engine/index.js';
import { useAuth } from '../auth.jsx';

export function EventCard({ e, league, metaTracks = [] }) {
  const b = league.built.get(e.id);
  const winnerId = e.status === 'finished' ? b?.standings?.[0]?.pilotId : null;
  const winner = winnerId && (b.unit === 'team' ? league.teamById.get(winnerId)?.name : e.pilots.find((p) => p.id === winnerId)?.name);
  const q = e.format !== 'time_trial' && e.settings?.qualifying?.sync ? e.settings.qualifying : null;
  return (
    <Link to={`/events/${e.id}`} className={`card hover event-card ${e.status === 'live' ? 'glow' : ''}`}>
      <div className="row"><StatusBadge status={e.status} />{e.teamEvent && <span className="badge">Teams</span>}<span className="spacer" /><span className="date">{dateTime(e.startsAt)}</span></div>
      <div className="title">{e.name}</div>
      <div className="muted small">{FORMATS[e.format]?.label}{e.trackName ? ` · ${e.trackId ? e.trackName : 'Track TBA'}` : ''}{e.format === 'time_trial' && e.settings?.track2 ? ` + ${e.settings.track2.name}` : ''} <ClassTag id={raceClassId(e, metaTracks)} small /></div>
      {e.description && <div className="muted">{e.description}</div>}
      {e.format === 'time_trial' && e.settings?.qualifying?.closesAt && e.status !== 'finished' && Date.parse(e.settings.qualifying.closesAt) > Date.now() && (
        <div className="small tt-ends">Ends <b>{dateTime(e.settings.qualifying.closesAt)}</b> · <Ticker to={e.settings.qualifying.closesAt} done="ended" /> left</div>
      )}
      {q && e.status !== 'finished' && <div className="small">Qualifying {leagueClock(Date.parse(q.opensAt))}–{leagueClock(Date.parse(q.closesAt))} · heats from {leagueClock(heatsStartAt(e))}</div>}
      <div className="foot-row">
        <span>{e.pilots.length} pilots</span>
        {winner && <span>🏆 {winner}</span>}
        {e.status === 'live' && b?.nextHeat && <span>Next: {b.nextHeat.name}</span>}
      </div>
    </Link>
  );
}

export default function Events() {
  const league = useLeague();
  const auth = useAuth();
  const meta = useSite('meta');
  if (league.loading) return <Loading what="races" />;
  if (league.error) return <ErrorBox error={league.error} />;
  const evs = league.data.events;
  const live = evs.filter((e) => e.status === 'live');
  const upcoming = evs.filter((e) => e.status === 'open' || e.status === 'draft').sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const past = evs.filter((e) => e.status === 'finished').sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  return (
    <>
      <div className="row">
        <div>
          <div className="kicker">Schedule</div>
          <h1>Races</h1>
        </div>
        <span className="spacer" />
        {auth.raceManager && <Link to="/admin/events/new" className="btn">+ New race</Link>}
      </div>
      {live.length > 0 && <><h2>Live now</h2><div className="grid wide">{live.map((e) => <EventCard key={e.id} e={e} league={league.data} metaTracks={meta.data?.tracks || []} />)}</div></>}
      <h2>Coming up</h2>
      {upcoming.length ? <div className="grid wide">{upcoming.map((e) => <EventCard key={e.id} e={e} league={league.data} metaTracks={meta.data?.tracks || []} />)}</div> : <div className="notice">Nothing scheduled yet.</div>}
      <h2>Results</h2>
      {past.length ? <div className="grid wide">{past.map((e) => <EventCard key={e.id} e={e} league={league.data} metaTracks={meta.data?.tracks || []} />)}</div> : <div className="notice">No finished races yet.</div>}
    </>
  );
}
