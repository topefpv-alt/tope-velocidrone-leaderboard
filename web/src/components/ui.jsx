import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { flag, formatDelta, formatTime, relTime, STATUS_LABEL } from '../lib.js';
import { logoSrc } from '../api.js';

export function Avatar({ profile, size = 28 }) {
  const name = profile?.display_name || profile?.name || '?';
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.42 }}>
      {profile?.avatar_url ? <img src={profile.avatar_url} alt="" referrerPolicy="no-referrer" /> : name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export const Flag = ({ code }) => (flag(code) ? <span title={code}>{flag(code)}</span> : null);
export const Pos = ({ n }) => <span className={`pos pos-${n}`}>{n}</span>;
export const Time = ({ s }) => <span className="time">{formatTime(s)}</span>;
/** A time with the gap to the leader in small text under it (no gap for the leader). */
export const TimeGap = ({ s, gap, plain = false }) => (
  <span className="time-cell">
    {plain ? formatTime(s) : <Time s={s} />}
    {gap > 0 && <span className="gap">{formatDelta(gap)}</span>}
  </span>
);
export const StatusBadge = ({ status }) => <span className={`badge ${status}`}>{STATUS_LABEL[status] || status}</span>;
export const Rel = ({ iso }) => <time dateTime={iso} title={iso ? new Date(iso).toLocaleString() : ''}>{relTime(iso)}</time>;

/** A team's logo, or its colour dot when it has none. */
export function TeamLogo({ team, size = 12 }) {
  if (!team) return null;
  const src = logoSrc(team);
  if (src) return <img className="team-logo" src={src} alt="" width={size} height={size} style={{ width: size, height: size, borderColor: team.color }} loading="lazy" />;
  if (size >= 28) return <span className="team-logo-fallback" style={{ width: size, height: size, borderColor: team.color, color: team.color, background: `${team.color}1f`, fontSize: Math.round(size * 0.3) }}>{(team.tag || team.name || '?').slice(0, 3)}</span>;
  return <span className="team-dot" style={{ background: team.color, width: Math.round(size * 0.7), height: Math.round(size * 0.7) }} />;
}

export function TeamTag({ team }) {
  if (!team) return null;
  return <span className="row" style={{ gap: 6, display: 'inline-flex' }}><TeamLogo team={team} size={16} />{team.name}</span>;
}

export function Loading({ what = '' }) {
  return <div className="notice">Loading{what ? ` ${what}` : ''}…</div>;
}
export function ErrorBox({ error }) {
  return error ? <div className="error">{String(error.message || error)}</div> : null;
}

export function Search({ value, onChange, placeholder = 'Find a pilot' }) {
  return <input className="search" type="search" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} aria-label={placeholder} />;
}

export function Countdown({ to, small = false }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  let ms = Math.max(0, Date.parse(to) - now);
  const parts = [['Days', 864e5], ['Hrs', 36e5], ['Min', 6e4], ['Sec', 1e3]].map(([l, u]) => { const v = Math.floor(ms / u); ms -= v * u; return [l, v]; });
  return <div className={`countdown ${small ? 'small' : ''}`}>{parts.map(([l, v]) => <div key={l}><b>{String(v).padStart(2, '0')}</b><span>{l}</span></div>)}</div>;
}

/** Small live countdown text: "4d 03:12:09", "12:09", or "now". */
export function Ticker({ to, done = 'now' }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const ms = (typeof to === 'number' ? to : Date.parse(to)) - now;
  if (!Number.isFinite(ms)) return null;
  if (ms <= 0) return <span className="ticker">{done}</span>;
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const two = (n) => String(n).padStart(2, '0');
  return <span className="ticker mono">{d ? `${d}d ` : ''}{d || h ? `${two(h)}:` : ''}{two(m)}:{two(sec)}</span>;
}

export function EventBadge({ e }) {
  return <Link to={`/events/${e.id}`} className="link">{e.name}</Link>;
}

/** Tiny inline line chart. */
export function Sparkline({ values, width = 110, height = 28 }) {
  if (!values || values.length < 2) return <svg className="spark" />;
  const min = Math.min(...values), max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * (width - 4) + 2},${height - 3 - ((v - min) / span) * (height - 6)}`).join(' ');
  const up = values.at(-1) >= values[0];
  return (
    <svg className="spark" viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-hidden="true">
      <polyline points={pts} fill="none" stroke={up ? 'var(--lime)' : 'var(--pink)'} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label={title}>
        <div className="row"><h3>{title}</h3><span className="spacer" /><button className="icon-btn" onClick={onClose} aria-label="Close">✕</button></div>
        {children}
      </div>
    </div>
  );
}

/** Small team label (team colour dot + name) for tight tables. */
export function TeamChip({ team, className = '' }) {
  if (!team) return null;
  return <Link to={`/teams/${team.id}`} className={`team-chip ${className}`} title={`Team ${team.name}`} style={{ '--tc': team.color || 'var(--muted)' }}><i />{team.name}</Link>;
}
