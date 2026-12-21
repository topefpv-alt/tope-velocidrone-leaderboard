// Leaderboards come from VelociDrone, so they carry VelociDrone names. On the site we show
// the member's profile name instead (the VelociDrone name stays in the tooltip).
import { useEffect, useState } from 'react';
import { api } from './api.js';

let cache = null;
const load = () => (cache ??= api.profiles().then((list) => {
  const m = new Map();
  for (const p of list) if (p.status === 'approved' && p.velocidrone_name) m.set(p.velocidrone_name.trim().toLowerCase(), p);
  return m;
}).catch(() => { cache = null; return new Map(); }));

export function useMemberNames() {
  const [byVd, setByVd] = useState(null);
  useEffect(() => { let live = true; load().then((m) => live && setByVd(m)); return () => { live = false; }; }, []);
  const member = (vdName) => byVd?.get(String(vdName || '').trim().toLowerCase()) || null;
  return {
    member,
    /** Profile name for a VelociDrone name (falls back to the VelociDrone name). */
    name: (vdName) => member(vdName)?.display_name || vdName,
  };
}

/** A pilot name from a leaderboard: the profile name, with the VelociDrone name on hover. */
export function PilotName({ vd, names }) {
  const shown = names.name(vd);
  return shown === vd ? <>{vd}</> : <span title={`VelociDrone: ${vd}`}>{shown}</span>;
}
