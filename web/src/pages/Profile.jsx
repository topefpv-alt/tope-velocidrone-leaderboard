import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useAsync } from '../lib.js';
import { Avatar, ErrorBox } from '../components/ui.jsx';
import { Pending } from '../components/Gate.jsx';
import { Navigate } from 'react-router-dom';

export default function Profile() {
  const auth = useAuth();
  const teams = useAsync(() => (auth.approved ? api.teams() : []), [auth.approved]);
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { if (auth.profile) setForm({ display_name: auth.profile.display_name || '', velocidrone_name: auth.profile.velocidrone_name || '', country: auth.profile.country || '', team_id: auth.profile.team_id || '' }); }, [auth.profile]);
  if (auth.loading) return null;
  if (!auth.signedIn) return <Navigate to="/login" replace />;
  if (!form) return null;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault(); setError(null);
    try {
      await api.updateProfile(auth.profile.id, { display_name: form.display_name.trim() || 'Pilot', velocidrone_name: form.velocidrone_name.trim() || null, country: form.country.trim().toUpperCase() || null, ...(auth.approved ? { team_id: form.team_id || null } : {}) });
      await auth.refresh(); setMsg('Saved'); setTimeout(() => setMsg(null), 2000);
    } catch (err) { setError(err); }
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
            {auth.profile.role === 'admin' && <span className="badge admin">Admin</span>}
            <span className={`badge ${auth.profile.status}`}>{auth.profile.status}</span>
            {auth.profile.discord_name && <span className="muted small">Discord: {auth.profile.discord_name}</span>}
          </div>
        </div>
        <span className="spacer" />
        <button className="btn ghost" onClick={() => api.signOut()}>Log out</button>
      </div>
      <form className="card" style={{ marginTop: 26 }} onSubmit={save}>
        <div className="form-grid">
          <label className="field">Display name<input value={form.display_name} maxLength={40} onChange={set('display_name')} /></label>
          <label className="field">VelociDrone name<input value={form.velocidrone_name} maxLength={60} onChange={set('velocidrone_name')} /><span className="hint">As it appears on the leaderboards</span></label>
          <label className="field">Country<input value={form.country} maxLength={2} placeholder="LV" onChange={set('country')} /><span className="hint">Two-letter code</span></label>
          {auth.approved && (
            <label className="field">Team
              <select value={form.team_id} onChange={set('team_id')}>
                <option value="">No team</option>
                {(teams.data || []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
          )}
        </div>
        <ErrorBox error={error} />
        <div className="row" style={{ marginTop: 18 }}><button className="btn">Save profile</button>{msg && <span className="muted">{msg}</span>}</div>
      </form>
    </>
  );
}
