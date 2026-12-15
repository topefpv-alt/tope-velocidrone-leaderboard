import { useCallback, useEffect, useState } from 'react';

export function formatTime(s) {
  if (s == null || !Number.isFinite(Number(s))) return '—';
  s = Number(s);
  if (s < 60) return s.toFixed(3);
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(3).padStart(6, '0')}`;
}
export const formatDelta = (s) => (s == null || !Number.isFinite(s) ? '' : (s >= 0 ? '+' : '−') + Math.abs(s).toFixed(3));
export function flag(code) {
  if (!code || !/^[A-Za-z]{2}$/.test(code)) return '';
  return String.fromCodePoint(...code.toUpperCase().split('').map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}
const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
const UNITS = [['year', 31536e6], ['month', 2592e6], ['week', 6048e5], ['day', 864e5], ['hour', 36e5], ['minute', 6e4]];
export function relTime(iso) {
  if (!iso) return '';
  const diff = new Date(iso).getTime() - Date.now();
  for (const [u, ms] of UNITS) if (Math.abs(diff) >= ms) return rtf.format(Math.round(diff / ms), u);
  return 'just now';
}
// Shown in Latvian time (the league's time zone), whoever is looking.
export const dateTime = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { timeZone: 'Europe/Riga', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

// The league runs on Latvian time: race times are entered and shown in it, wherever the viewer is.
export const LEAGUE_TZ = 'Europe/Riga';
const tzFmt = new Intl.DateTimeFormat('en-GB', { timeZone: LEAGUE_TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
const tzParts = (ms) => Object.fromEntries(tzFmt.formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
/** ISO -> "YYYY-MM-DDTHH:mm" in Latvian time, for <input type="datetime-local">. */
export function toLeagueInput(iso) {
  if (!iso) return '';
  const p = tzParts(Date.parse(iso));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
/** "YYYY-MM-DDTHH:mm" typed as Latvian time -> ISO (handles summer time). */
export function fromLeagueInput(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s || '');
  if (!m) return null;
  const wanted = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]);
  let ms = wanted;
  for (let i = 0; i < 3; i++) {
    const p = tzParts(ms);
    ms += wanted - Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute);
  }
  return new Date(ms).toISOString();
}
/** A moment in Latvian time, labelled, e.g. "Sat 20 Dec, 10:00 Latvian time". */
export const leagueTime = (iso) => (iso ? `${new Date(iso).toLocaleString('en-GB', { timeZone: LEAGUE_TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} Latvian time` : '');
/** "HH:MM" in Latvian time. */
export const leagueClock = (ms) => new Date(ms).toLocaleTimeString('en-GB', { timeZone: LEAGUE_TZ, hour: '2-digit', minute: '2-digit' });
export const dateOnly = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/** Load async data; returns { data, error, loading, reload }. */
export function useAsync(fn, deps = []) {
  const [state, setState] = useState({ data: undefined, error: null, loading: true });
  const run = useCallback(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    Promise.resolve().then(fn).then(
      (data) => live && setState({ data, error: null, loading: false }),
      (error) => live && setState({ data: undefined, error, loading: false }),
    );
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(run, [run]);
  return { ...state, reload: run };
}

export const STATUS_LABEL = { draft: 'Draft', open: 'Sign-ups open', live: 'Live', finished: 'Finished' };

import { api } from './api.js';
/** Public VelociDrone leaderboard data (meta, history, pilots, track:<id>). */
export const useSite = (key) => useAsync(() => api.siteData(key), [key]);
