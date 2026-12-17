import { Link } from 'react-router-dom';
import { Flag, Rel } from './ui.jsx';
import { formatDelta, formatTime, slugOf } from '../leaderboard-utils.js';

const LEAGUE = { badge: ['New badge', 'ach'], race_win: ['Race win', 'record'], tt_win: ['Time trial win', 'record'], team_win: ['Team win', 'record'] };

/** League news (race and time trial wins, badges) and leaderboard news (PBs, records) together, newest first. */
export function mergeFeed(history, leagueFeed) {
  const when = (e) => String(e.seenAt || e.at || '');
  return [...(history || []), ...(leagueFeed || [])].sort((a, b) => when(b).localeCompare(when(a)));
}

function LeagueItem({ e }) {
  const [label, cls] = LEAGUE[e.type];
  const who = e.teamId ? <Link to={`/teams#${e.teamId}`} className="link">{e.name}</Link>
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
  if (!events?.length) return <div className="notice">{empty || 'Nothing yet. New personal bests, records, race wins and badges show up here as they happen.'}</div>;
  return (
    <ul className="feed">
      {events.map((e) => {
        if (LEAGUE[e.type]) return <LeagueItem key={e.id} e={e} />;
        const kind = e.record ? 'record' : e.type;
        const label = { record: 'Record', pb: 'PB', new: 'First run' }[kind];
        let detail;
        if (e.record && e.prevRecord) detail = `${formatDelta(e.time - e.prevRecord.time)} on ${e.prevRecord.pilot}`;
        else if (e.type === 'pb') detail = `${formatDelta(e.time - e.prevTime)} · ${e.prevRank === e.rank ? `held P${e.rank}` : `P${e.prevRank} → P${e.rank}`}`;
        else detail = `P${e.rank}`;
        const slug = slugOf(e, pilotSlugs);
        return (
          <li key={e.id + e.seenAt}>
            <span><span className={`badge ${kind}`}>{label}</span></span>
            <span>
              <Flag code={e.country} /> {slug ? <Link to={`/pilots/${slug}`} className="link">{e.pilot}</Link> : e.pilot}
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
