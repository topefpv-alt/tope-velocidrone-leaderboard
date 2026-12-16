import { PILOT_BADGES, TEAM_BADGES } from '../../../engine/index.js';

/** Full badge wall: earned badges lit, the rest greyed out so pilots see what to chase. */
export function BadgeWall({ earned, kind = 'pilot', showLocked = true }) {
  const all = kind === 'team' ? TEAM_BADGES : PILOT_BADGES;
  const have = new Set(earned.map((b) => b.id));
  // Event badges (set on a race) only exist once earned; they lead the wall.
  const special = earned.filter((b) => b.id.startsWith('event:'));
  const list = [...special, ...(showLocked ? all : all.filter((b) => have.has(b.id)))];
  if (!list.length) return <span className="dim">No badges yet.</span>;
  return (
    <div className="badges">
      {list.map((b) => (
        <span key={b.id} className={`ach ${have.has(b.id) ? '' : 'locked'}`} title={b.desc}>
          <span className="i">{b.icon}</span>
          <span>{b.name}<small>{b.desc}</small></span>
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
