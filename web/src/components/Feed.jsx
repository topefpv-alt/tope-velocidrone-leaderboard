import { Link } from 'react-router-dom';
import { Flag, Rel } from './ui.jsx';
import { formatDelta, formatTime, slugOf } from '../leaderboard-utils.js';

export function Feed({ events, showTrack = true, pilotSlugs }) {
  if (!events?.length) return <div className="notice">No new results yet. New personal bests show up here after the next update.</div>;
  return (
    <ul className="feed">
      {events.map((e) => {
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
