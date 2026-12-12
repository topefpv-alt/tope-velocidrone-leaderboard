import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useAsync, dateTime, relTime } from '../lib.js';
import { Avatar, ErrorBox, Loading, StatusBadge } from '../components/ui.jsx';
import { FORMATS } from '../../../engine/index.js';

export default function Admin() {
  const [tab, setTab] = useState('members');
  const pending = useAsync(() => api.profiles().then((p) => p.filter((x) => x.status === 'pending').length), [tab]);
  return (
    <>
      <div className="kicker">Race control</div>
      <h1>Admin</h1>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'members'} onClick={() => setTab('members')}>Members{pending.data ? ` (${pending.data} waiting)` : ''}</button>
        <button role="tab" aria-selected={tab === 'races'} onClick={() => setTab('races')}>Races</button>
        <button role="tab" aria-selected={tab === 'teams'} onClick={() => setTab('teams')}>Teams</button>
      </div>
      {tab === 'members' && <Members />}
      {tab === 'races' && <Races />}
      {tab === 'teams' && <TeamsAdmin />}
    </>
  );
}

function Members() {
  const auth = useAuth();
  const list = useAsync(() => api.profiles(), []);
  const teams = useAsync(() => api.teams(), []);
  const [error, setError] = useState(null);
  if (list.loading && !list.data) return <Loading />;
  const act = (id, patch) => api.updateProfile(id, patch).then(list.reload, setError);
  const order = { pending: 0, approved: 1, blocked: 2 };
  const people = [...(list.data || [])].sort((a, b) => order[a.status] - order[b.status] || String(b.created_at).localeCompare(String(a.created_at)));
  return (
    <>
      <ErrorBox error={error} />
      <p className="muted">New Discord logins start as <b>pending</b>. Approve the people you know; block anyone who shouldn't get in. <b>Team managers</b> can invite pilots to their own team and sign their pilots up for races. <b>Admins</b> can do everything, including moving anyone between teams.</p>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Member</th><th>Status</th><th>Role</th><th>Team</th><th className="hide-sm">Joined</th><th /></tr></thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.id}>
                <td><span className="pilot-cell"><Avatar profile={p} size={28} /><span><b>{p.display_name}</b>{p.discord_name && <div className="dim small">@{p.discord_name}</div>}</span></span></td>
                <td><span className="row" style={{ gap: 6 }}><span className={`badge ${p.status}`}>{p.status}</span>{p.role === 'admin' && <span className="badge admin">Admin</span>}</span></td>
                <td style={{ width: 150 }}>
                  {p.id === auth.profile.id || p.status !== 'approved' ? <span className="muted small">{p.role === 'manager' ? 'Team manager' : p.role}</span> : (
                    <select value={p.role} onChange={(e) => {
                      const role = e.target.value;
                      if (role === 'admin' && !confirm(`Make ${p.display_name} an admin? They will be able to do everything you can.`)) return;
                      if (role === 'manager' && !p.team_id) return setError(`Put ${p.display_name} in a team first: a team manager manages their own team.`);
                      act(p.id, { role });
                    }}>
                      <option value="pilot">Pilot</option>
                      <option value="manager">Team manager</option>
                      <option value="admin">Admin</option>
                    </select>
                  )}
                </td>
                <td style={{ width: 170 }}>
                  <select value={p.team_id || ''} onChange={(e) => act(p.id, { team_id: e.target.value || null })}>
                    <option value="">No team</option>
                    {(teams.data || []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </td>
                <td className="hide-sm dim">{relTime(p.created_at)}</td>
                <td className="num">
                  {p.id === auth.profile.id ? <span className="dim small">You</span> : (
                    <span className="row" style={{ justifyContent: 'flex-end', gap: 6 }}>
                      {p.status !== 'approved' && <button className="btn small" onClick={() => act(p.id, { status: 'approved' })}>Approve</button>}
                      {p.status !== 'blocked' && <button className="btn small ghost" onClick={() => act(p.id, { status: 'blocked', role: 'pilot' })}>Block</button>}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Races() {
  const list = useAsync(() => api.events(), []);
  if (list.loading && !list.data) return <Loading />;
  return (
    <>
      <div className="row" style={{ marginBottom: 14 }}><span className="muted">Draft races are only visible to admins.</span><span className="spacer" /><Link to="/admin/events/new" className="btn">+ New race</Link></div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Race</th><th>Format</th><th>Status</th><th className="hide-sm">Starts</th><th className="num">Pilots</th></tr></thead>
          <tbody>
            {[...(list.data || [])].reverse().map((e) => (
              <tr key={e.id}>
                <td><Link to={`/admin/events/${e.id}`} className="link">{e.name}</Link></td>
                <td className="muted">{FORMATS[e.format]?.label}{e.teamEvent ? ' · teams' : ''}</td>
                <td><StatusBadge status={e.status} /></td>
                <td className="hide-sm dim">{dateTime(e.startsAt)}</td>
                <td className="num">{e.pilots.length}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function TeamsAdmin() {
  const list = useAsync(() => api.teams(), []);
  const [draft, setDraft] = useState({ name: '', tag: '', color: '#ff2e88' });
  const [error, setError] = useState(null);
  const save = (t) => api.saveTeam(t).then(list.reload, setError);
  if (list.loading && !list.data) return <Loading />;
  return (
    <>
      <ErrorBox error={error} />
      <div className="table-wrap">
        <table>
          <thead><tr><th>Colour</th><th>Name</th><th>Tag</th><th /></tr></thead>
          <tbody>
            {(list.data || []).map((t) => (
              <tr key={t.id}>
                <td style={{ width: 70 }}><input type="color" defaultValue={t.color} onBlur={(e) => e.target.value !== t.color && save({ id: t.id, color: e.target.value })} /></td>
                <td><input defaultValue={t.name} maxLength={40} onBlur={(e) => e.target.value.trim() && e.target.value !== t.name && save({ id: t.id, name: e.target.value.trim() })} /></td>
                <td style={{ width: 110 }}><input defaultValue={t.tag || ''} maxLength={6} onBlur={(e) => e.target.value !== (t.tag || '') && save({ id: t.id, tag: e.target.value || null })} /></td>
                <td className="num"><button className="icon-btn" title="Delete team" onClick={() => confirm(`Delete ${t.name}? Members become teamless.`) && api.deleteTeam(t.id).then(list.reload, setError)}>🗑</button></td>
              </tr>
            ))}
            <tr>
              <td><input type="color" value={draft.color} onChange={(e) => setDraft({ ...draft, color: e.target.value })} /></td>
              <td><input placeholder="New team name" value={draft.name} maxLength={40} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></td>
              <td><input placeholder="TAG" value={draft.tag} maxLength={6} onChange={(e) => setDraft({ ...draft, tag: e.target.value })} /></td>
              <td className="num"><button className="btn small" disabled={!draft.name.trim()} onClick={() => save({ name: draft.name.trim(), tag: draft.tag || null, color: draft.color }).then(() => setDraft({ name: '', tag: '', color: '#ff2e88' }))}>Add</button></td>
            </tr>
          </tbody>
        </table>
      </div>
    </>
  );
}
