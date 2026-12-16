import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useAsync } from '../lib.js';
import { Avatar, ErrorBox } from '../components/ui.jsx';
import { Pending } from '../components/Gate.jsx';
import { Navigate } from 'react-router-dom';
import { useLeague } from '../league.js';
import { PilotCard } from './Pilot.jsx';
import { VdNameCheck } from '../components/VdNameCheck.jsx';
import { RoleBadges, hasRole } from '../roles.jsx';

export default function Profile() {
  const auth = useAuth();
  const teams = useAsync(() => (auth.approved ? api.teams() : []), [auth.approved]);
  const invites = useAsync(() => (auth.approved ? api.invites() : []), [auth.approved, auth.profile?.team_id]);
  const league = useLeague();
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { if (auth.profile) setForm({ display_name: auth.profile.display_name || '', velocidrone_name: auth.profile.velocidrone_name || '', country: auth.profile.country || '', }); }, [auth.profile]);
  if (auth.loading) return null;
  if (!auth.signedIn) return <Navigate to="/login" replace />;
  if (!form) return null;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault(); setError(null);
    try {
      await api.updateProfile(auth.profile.id, { display_name: form.display_name.trim() || 'Pilot', velocidrone_name: form.velocidrone_name.trim() || null, country: form.country.trim().toUpperCase() || null });
      await auth.refresh(); setMsg('Saved'); setTimeout(() => setMsg(null), 2000);
    } catch (err) { setError(/velocidrone_name/.test(err?.message || '') ? 'Another member already uses that VelociDrone name. If it is yours, ask an admin.' : err); }
  };
  return (
    <>
      {!auth.approved && <Pending />}
      <div className="row" style={{ gap: 16 }}>
        <Avatar profile={auth.profile} size={64} />
        <div>
          <div className="kicker" style={{ marginBottom: 6 }}>Pilot profile</div>
          <h1 style={{ fontSize: 36 }}>{auth.profile.display_name}</h1>
          <div className="row" style={{ marginTop: 6 }}>
            <RoleBadges profile={auth.profile} />
            <span className={`badge ${auth.profile.status}`}>{auth.profile.status}</span>
          </div>
        </div>
        <span className="spacer" />
        <button className="btn ghost" onClick={() => api.signOut()}>Log out</button>
      </div>
      {auth.approved && <TeamBox auth={auth} teams={teams.data || []} invites={(invites.data || []).filter((i) => i.profile_id === auth.profile.id)} onChange={() => { invites.reload(); auth.refresh(); league.reload(); }} setError={setError} />}
      {auth.approved && league.data && <PilotCard L={league.data} profile={auth.profile} />}
      <h2>Edit profile</h2>
      <form className="card" onSubmit={save}>
        <div className="form-grid">
          <label className="field">Display name<input value={form.display_name} maxLength={40} onChange={set('display_name')} /></label>
          <label className="field">VelociDrone name<input value={form.velocidrone_name} maxLength={60} onChange={set('velocidrone_name')} /><span className="hint">Exactly as it appears on the VelociDrone leaderboards</span><VdNameCheck name={form.velocidrone_name} onPick={(v) => setForm((f) => ({ ...f, velocidrone_name: v }))} /></label>
          <label className="field">Country<input value={form.country} maxLength={2} placeholder="LV" onChange={set('country')} /><span className="hint">Two-letter code</span></label>
        </div>
        <ErrorBox error={error} />
        <div className="row" style={{ marginTop: 18 }}><button className="btn">Save profile</button>{msg && <span className="muted">{msg}</span>}</div>
      </form>
    </>
  );
}

function TeamBox({ auth, teams, invites, onChange, setError }) {
  const team = teams.find((t) => t.id === auth.profile.team_id);
  const name = (id) => teams.find((t) => t.id === id)?.name || 'a team';
  return (
    <div style={{ marginTop: 22 }}>
      {invites.map((i) => (
        <div key={i.id} className="invite">
          <span className="dot-alert" /> <span><b>{name(i.team_id)}</b> invited you to join{team ? ` (you'd leave ${team.name})` : ''}.</span>
          <span className="spacer" />
          <button className="btn small" onClick={() => api.respondInvite(i.id, true).then(onChange, setError)}>Accept</button>
          <button className="btn small ghost" onClick={() => api.respondInvite(i.id, false).then(onChange, setError)}>Decline</button>
        </div>
      ))}
      {team && !hasRole(auth.profile, 'team_manager') && (
        <div className="row small muted">You fly for <b style={{ color: team.color }}>{team.name}</b>.<button className="btn small ghost" onClick={() => confirm(`Leave ${team.name}?`) && api.updateProfile(auth.profile.id, { team_id: null }).then(onChange, setError)}>Leave team</button></div>
      )}
    </div>
  );
}
