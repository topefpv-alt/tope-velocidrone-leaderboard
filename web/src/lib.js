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
export const dateTime = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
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
