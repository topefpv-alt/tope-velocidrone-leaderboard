// A pilot's three most valuable badges; hover (or tap) shows every badge they hold.

// Most valuable first. Ids ending in ':' match per-track badges (track:<id>, world:<id>).
const WORTH = ['r2000', 'vdrecord', 'world:', 'r1900', 'dynasty', 'r1800', 'record', 'track:', 'flawless', 'comeback', 'streak', 'r1700',
  'vdtop10', 'champion', 'ttwinner', 'relaywinner', 'event:', 'hattrick', 'cleansweep', 'r1600', 'giantkiller', 'top3', 'centurion', 'pole',
  'podium', 'ttpodium', 'rising', 'climber', 'explorer', 'veteran', 'grinder', 'winner', 'teamplayer', 'rookie'];

export function badgeWorth(b) {
  const id = String(b.id);
  const i = WORTH.findIndex((w) => (w.endsWith(':') ? id.startsWith(w) : id === w));
  return i < 0 ? WORTH.indexOf('event:') : i; // race badges (made by a race organiser) rank with race wins
}

export const byWorth = (badges) => [...badges].sort((a, b) => badgeWorth(a) - badgeWorth(b));

export function TopBadges({ badges }) {
  if (!badges?.length) return <span className="dim">—</span>;
  const sorted = byWorth(badges);
  // Three different icons (FRL Record Holder and its per-track badge share 🏁).
  const top = sorted.filter((b, i) => sorted.findIndex((x) => x.icon === b.icon) === i).slice(0, 3);
  return (
    <span className="top-badges" tabIndex={0} aria-label={`${badges.length} achievements: ${sorted.map((b) => b.name).join(', ')}`}>
      {top.map((b) => <span key={b.id} className="tb-icon" title={b.name}>{b.icon}</span>)}
      {badges.length > 3 && <span className="tb-more">+{badges.length - 3}</span>}
      <span className="tb-pop" role="tooltip">
        <b>{badges.length} achievement{badges.length === 1 ? '' : 's'}</b>
        {sorted.map((b) => <span key={b.id} className="tb-row"><span>{b.icon}</span>{b.name}</span>)}
      </span>
    </span>
  );
}
