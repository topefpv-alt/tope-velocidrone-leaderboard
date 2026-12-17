import { PILOT_BADGES, TEAM_BADGES } from '../../../engine/index.js';
import { dateOnly } from '../lib.js';

/** Full badge wall: earned badges lit, the rest greyed out so pilots see what to chase. */
export function BadgeWall({ earned, kind = 'pilot', showLocked = true }) {
  const all = kind === 'team' ? TEAM_BADGES : PILOT_BADGES;
  const have = new Set(earned.map((b) => b.id));
  const got = new Map(earned.map((b) => [b.id, b]));
  // Event badges (set on a race) only exist once earned; they lead the wall.
  const special = earned.filter((b) => b.id.startsWith('event:'));
  const list = [...special, ...(showLocked ? all : all.filter((b) => have.has(b.id)))];
  if (!list.length) return <span className="dim">No badges yet.</span>;
  return (
    <div className="badges">
      {list.map((b) => (
        <span key={b.id} className={`ach ${have.has(b.id) ? '' : 'locked'}`} title={b.desc}>
          <span className="i">{b.icon}</span>
          <span>{b.name}<small>{b.desc}</small>{got.get(b.id)?.at && <small className="ach-date">Earned {dateOnly(got.get(b.id).at)}{got.get(b.id).eventName ? ` · ${got.get(b.id).eventName}` : ''}</small>}</span>
        </span>
      ))}
    </div>
  );
}

/** Compact icons for tables. */
export function MiniBadges({ earned, max = 5 }) {
  if (!earned?.length) return null;
  return <span className="mini-badges" title={earned.map((b) => b.name).join(', ')}>{earned.slice(-max).map((b) => <span key={b.id}>{b.icon}</span>)}</span>;
}

/** Every badge held, newest first, including ones held before (with from–to dates). */
export function BadgeHistory({ items }) {
  if (!items?.length) return <div className="dim small">No badges yet.</div>;
  return (
    <ul className="feed badge-history">
      {items.map((b, i) => (
        <li key={`${b.id}-${b.at}-${i}`} className={b.lostAt ? 'lost' : ''}>
          <span className="ach-icon">{b.icon}</span>
          <span><b>{b.name}</b>{b.eventName && <span className="dim small"> · {b.eventName}</span>}
            {b.lostAt && <div className="detail">Held until {dateOnly(b.lostAt)}</div>}</span>
          <span className="when">{b.at ? dateOnly(b.at) : '—'}</span>
        </li>
      ))}
    </ul>
  );
}
