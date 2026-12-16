import { useSite } from '../lib.js';

const norm = (s) => String(s || '').trim().toLowerCase();
const squash = (s) => norm(s).replace(/[^a-z0-9]/g, '');

function distance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/** Names on the league's leaderboards that look like `name` (spelling, case, symbols, a letter or two off). */
export function closeNames(name, list, max = 5) {
  const n = norm(name), q = squash(name);
  if (!q) return [];
  return list
    .map(([v]) => {
      const sv = squash(v);
      const score = sv === q ? 0 : sv.includes(q) || q.includes(sv) ? 1 : distance(sv, q) <= Math.min(2, Math.floor(q.length / 3)) ? 2 : 9;
      return [v, score];
    })
    .filter(([v, score]) => score < 9 && norm(v) !== n)
    .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([v]) => v);
}

/**
 * Shows whether a VelociDrone name has a time on the league's leaderboard tracks,
 * and close matches to pick from when it doesn't.
 */
export function VdNameCheck({ name, onPick }) {
  const names = useSite('vd-names');
  const meta = useSite('meta');
  const list = names.data?.names;
  if (!list || !norm(name)) return null;
  const trackName = (id) => meta.data?.tracks?.find((t) => Number(t.id) === Number(id))?.name || `track ${id}`;
  const hit = list.find(([v]) => norm(v) === norm(name));
  if (hit) return <span className="hint ok-text">✓ Has a time on {hit[1].map(trackName).join(', ')}</span>;
  const close = closeNames(name, list);
  return (
    <span className="hint warn-text">
      ⚠ No time under this name on the league's tracks. It must match VelociDrone exactly.
      {close.length > 0 && <> Close names: {close.map((c, i) => (
        <span key={c}>{i > 0 && ', '}{onPick ? <button type="button" className="linkish" onClick={() => onPick(c)}>{c}</button> : <b>{c}</b>}</span>
      ))}</>}
    </span>
  );
}
