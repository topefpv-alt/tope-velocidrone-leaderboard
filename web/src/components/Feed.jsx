import { useMemberNames, PilotName } from '../names.jsx';
import { Link } from 'react-router-dom';
import { Flag, Rel } from './ui.jsx';
import { formatDelta, formatTime, slugOf } from '../leaderboard-utils.js';

const LEAGUE = { badge: ['Badge', 'newbadge'], race_win: ['Win', 'record'], tt_win: ['TT win', 'record'], team_win: ['Team win', 'record'] };

/** League news (race and time trial wins, badges) and leaderboard news (PBs, records) together, newest first. */
export function mergeFeed(history, leagueFeed) {
  const when = (e) => String(e.seenAt || e.at || '');
  return [...(history || []), ...(leagueFeed || [])].sort((a, b) => when(b).localeCompare(when(a)));
}

function LeagueItem({ e }) {
  const [label, cls] = LEAGUE[e.type];
  const who = e.teamId ? <Link to={`/teams/${e.teamId}`} className="link">{e.name}</Link>
    : e.profileId ? <Link to={`/pilot/${e.profileId}`} className="link">{e.name}</Link> : e.name;
  const race = e.eventId ? <Link to={`/events/${e.eventId}`}>{e.eventName}</Link> : null;
  let text;
  if (e.type === 'badge') text = <>{who} earned <b>{e.badge.icon} {e.badge.name}</b>{race && <div className="detail">at {race}</div>}</>;
  else if (e.type === 'tt_win') text = <>{who} won the time trial {race}{e.time != null && <> <b className="mono">{formatTime(e.time)}</b></>}</>;
  else text = <>{who} won {race}</>;
  return (
    <li>
      <span><span className={`badge ${cls}`}>{label}</span></span>
      <span>{text}</span>
      <span className="when"><Rel iso={e.at} /></span>
    </li>
  );
}

export function Feed({ events, showTrack = true, pilotSlugs, empty }) {
  const names = useMemberNames();
  if (!events?.length) return <div className="notice">{empty || 'Nothing yet. New personal bests, records, race wins and badges show up here as they happen.'}</div>;
  return (
    <ul className="feed">
      {events.map((e) => {
        if (LEAGUE[e.type]) return <LeagueItem key={e.id} e={e} />;
        const kind = e.record ? 'record' : e.type;
        const label = { record: 'Record', pb: 'PB', new: 'First run' }[kind];
        let detail;
        if (e.record && e.prevRecord) detail = `${formatDelta(e.time - e.prevRecord.time)} on ${names.name(e.prevRecord.pilot)}`;
        else if (e.type === 'pb') detail = `${formatDelta(e.time - e.prevTime)} · ${e.prevRank === e.rank ? `held P${e.rank}` : `P${e.prevRank} → P${e.rank}`}`;
        else detail = `P${e.rank}`;
        const slug = slugOf(e, pilotSlugs);
        return (
          <li key={e.id + e.seenAt}>
            <span><span className={`badge ${kind}`}>{label}</span></span>
            <span>
              <Flag code={e.country} /> {slug ? <Link to={`/pilots/${slug}`} className="link"><PilotName vd={e.pilot} names={names} /></Link> : <PilotName vd={e.pilot} names={names} />}
              {showTrack && <> on <Link to={`/tracks/${e.trackId}`}>{e.trackName}</Link></>}
              {' '}<b className="mono">{formatTime(e.time)}</b>
              <div className="detail">{detail}</div>
            </span>
            <span className="when"><Rel iso={e.seenAt || e.at} /></span>
          </li>
        );
      })}
    </ul>
  );
}
