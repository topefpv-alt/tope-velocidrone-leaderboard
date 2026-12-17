import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useAsync, dateTime, relTime } from '../lib.js';
import { Avatar, ErrorBox, Loading, StatusBadge, TeamLogo } from '../components/ui.jsx';
import { FORMATS } from '../../../engine/index.js';
import { ROLES, hasRole } from '../roles.jsx';
import AdminTracks from './AdminTracks.jsx';
import { VdNameCheck } from '../components/VdNameCheck.jsx';
import { Fragment } from 'react';

export default function Admin() {
  const auth = useAuth();
  const [tab, setTab] = useState(auth.admin ? 'members' : 'races');
  const pending = useAsync(() => (auth.admin ? api.profiles().then((p) => p.filter((x) => x.status === 'pending').length) : 0), [tab]);
  const requests = useAsync(() => (auth.admin ? api.teamRequests().then((r) => r.filter((x) => x.status === 'pending').length) : 0), [tab]);
  return (
    <>
      <div className="kicker">Race control</div>
      <h1>{auth.admin ? 'Admin' : 'Manage races'}</h1>
      <div className="tabs" role="tablist">
        {auth.admin && <button role="tab" aria-selected={tab === 'members'} onClick={() => setTab('members')}>Members{pending.data ? ` (${pending.data} waiting)` : ''}</button>}
        <button role="tab" aria-selected={tab === 'races'} onClick={() => setTab('races')}>Races</button>
        <button role="tab" aria-selected={tab === 'tracks'} onClick={() => setTab('tracks')}>Leaderboard tracks</button>
        {auth.admin && <button role="tab" aria-selected={tab === 'teams'} onClick={() => setTab('teams')}>Teams{requests.data ? ` (${requests.data} request${requests.data > 1 ? 's' : ''})` : ''}</button>}
      </div>
      {tab === 'members' && auth.admin && <Members />}
      {tab === 'races' && <Races />}
      {tab === 'tracks' && <AdminTracks />}
      {tab === 'teams' && auth.admin && <TeamsAdmin />}
    </>
  );
}

function Members() {
  const auth = useAuth();
  const list = useAsync(() => api.profiles(), []);
  const priv = useAsync(() => api.privateInfo(), []);
  const teams = useAsync(() => api.teams(), []);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null);
  if (list.loading && !list.data) return <Loading />;
  const discord = new Map((priv.data || []).map((x) => [x.id, x.discord_name]));
  const act = (id, patch) => { setError(null); return api.updateProfile(id, patch).then(list.reload, setError); };
  const toggleRole = (p, role, on) => {
    if (role === 'admin' && on && !confirm(`Make ${p.display_name} an admin? They will be able to do everything you can.`)) return;
    if (role === 'team_manager' && on && !p.team_id) return setError(`Put ${p.display_name} in a team first: a team manager manages their own team.`);
    const roles = on ? [...new Set([...(p.roles || []), role])] : (p.roles || []).filter((r) => r !== role);
    act(p.id, { roles });
  };
  const order = { pending: 0, approved: 1, blocked: 2 };
  const people = [...(list.data || [])].sort((a, b) => order[a.status] - order[b.status] || String(b.created_at).localeCompare(String(a.created_at)));
  return (
    <>
      <ErrorBox error={error} />
      <p className="muted">New Discord logins start as <b>pending</b>. Approve the people you know; block anyone who shouldn't get in. A member can hold several roles at once:</p>
      <ul className="muted small" style={{ marginTop: -6 }}>
        {ROLES.map((r) => <li key={r.id}><b>{r.label}</b>: {r.hint}</li>)}
      </ul>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Member</th><th>Status</th><th>Roles</th><th>Team</th><th className="hide-sm">Joined</th><th /></tr></thead>
          <tbody>
            {people.map((p) => (
              <Fragment key={p.id}>
              <tr>
                <td><span className="pilot-cell"><Avatar profile={p} size={28} /><span>
                  <Link to={`/pilot/${p.id}`} className="link" title="Open pilot card"><b>{p.display_name}</b></Link>
                  {discord.get(p.id) && <div className="dim small">@{discord.get(p.id)}</div>}
                  <div className="dim small">VelociDrone: {p.velocidrone_name || <i>not set</i>}</div>
                </span></span></td>
                <td><span className={`badge ${p.status}`}>{p.status}</span></td>
                <td style={{ whiteSpace: 'normal', minWidth: 250 }}>
                  <div className="role-checks">
                    {ROLES.map((r) => {
                      const on = hasRole(p, r.id);
                      const locked = p.id === auth.profile.id && r.id === 'admin';
                      return (
                        <label key={r.id} className={`role-check ${on ? 'on' : ''}`} title={locked ? "You can't remove your own admin role" : r.hint}>
                          <input type="checkbox" checked={on} disabled={locked} onChange={(e) => toggleRole(p, r.id, e.target.checked)} />{r.label}
                        </label>
                      );
                    })}
                  </div>
                </td>
                <td style={{ width: 170 }}>
                  <select value={p.team_id || ''} onChange={(e) => act(p.id, { team_id: e.target.value || null })}>
                    <option value="">No team</option>
                    {(teams.data || []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </td>
                <td className="hide-sm dim">{relTime(p.created_at)}</td>
                <td className="num">
                  <span className="row" style={{ justifyContent: 'flex-end', gap: 6 }}>
                    <button className="btn small ghost" onClick={() => setEditing(editing === p.id ? null : p.id)}>{editing === p.id ? 'Close' : 'Edit'}</button>
                    {p.id === auth.profile.id ? <span className="dim small">You</span> : (
                      <>
                        {p.status !== 'approved' && <button className="btn small" onClick={() => act(p.id, { status: 'approved' })}>Approve</button>}
                        {p.status !== 'blocked' && <button className="btn small ghost" onClick={() => act(p.id, { status: 'blocked', roles: ['pilot'] })}>Block</button>}
                      </>
                    )}
                  </span>
                </td>
              </tr>
              {editing === p.id && (
                <tr className="member-edit"><td colSpan={6}>
                  <MemberEdit p={p} onCancel={() => setEditing(null)} onSave={(patch) => api.updateProfile(p.id, patch).then(() => { setEditing(null); list.reload(); })} />
                </td></tr>
              )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** An admin fixes a member's names and country (the database lets only admins edit other members). */
function MemberEdit({ p, onSave, onCancel }) {
  const [f, setF] = useState({ display_name: p.display_name || '', velocidrone_name: p.velocidrone_name || '', country: p.country || '' });
  const [err, setErr] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = (e) => {
    e.preventDefault();
    setErr(null);
    const country = f.country.trim().toUpperCase();
    if (country && !/^[A-Z]{2}$/.test(country)) return setErr('Country is a two-letter code, like LV.');
    onSave({ display_name: f.display_name.trim() || 'Pilot', velocidrone_name: f.velocidrone_name.trim() || null, country: country || null })
      .catch((x) => setErr(/velocidrone_name/.test(x?.message || '') ? 'Another member already uses that VelociDrone name.' : x));
  };
  return (
    <form onSubmit={save}>
      <div className="form-grid">
        <label className="field">Display name<input value={f.display_name} maxLength={40} onChange={set('display_name')} /></label>
        <label className="field">VelociDrone name<input value={f.velocidrone_name} maxLength={60} onChange={set('velocidrone_name')} /><span className="hint">Exactly as on the VelociDrone leaderboards (capitals don't matter)</span><VdNameCheck name={f.velocidrone_name} onPick={(v) => setF((x) => ({ ...x, velocidrone_name: v }))} /></label>
        <label className="field">Country<input value={f.country} maxLength={2} placeholder="LV" onChange={set('country')} /><span className="hint">Two-letter code</span></label>
      </div>
      <ErrorBox error={err} />
      <div className="row" style={{ marginTop: 12 }}><button className="btn small">Save</button><button type="button" className="btn small ghost" onClick={onCancel}>Cancel</button><span className="spacer" /><Link to={`/pilot/${p.id}`} className="link small">Open pilot card →</Link></div>
    </form>
  );
}

function Races() {
  const list = useAsync(() => api.events(), []);
  if (list.loading && !list.data) return <Loading />;
  return (
    <>
      <div className="row" style={{ marginBottom: 14 }}><span className="muted">Draft races are only visible to admins and race managers.</span><span className="spacer" /><Link to="/admin/events/new" className="btn">+ New race</Link></div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Race</th><th>Format</th><th>Status</th><th className="hide-sm">Starts</th><th className="num">Pilots</th></tr></thead>
          <tbody>
            {[...(list.data || [])].reverse().map((e) => (
              <tr key={e.id}>
                <td><Link to={`/admin/events/${e.id}`} className="link">{e.name}</Link>{e.settings?.qualifying?.sync && !e.trackId && e.status !== 'finished' && <span className="badge draft" style={{ marginLeft: 8 }} title="Qualifying is set up but the track is TBA: no times are read until it is picked.">Track TBA</span>}</td>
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

function TeamRequests({ onChange }) {
  const reqs = useAsync(() => api.teamRequests(), []);
  const people = useAsync(() => api.profiles(), []);
  const [error, setError] = useState(null);
  const pending = (reqs.data || []).filter((r) => r.status === 'pending');
  if (!pending.length) return null;
  const who = (id) => people.data?.find((p) => p.id === id);
  const review = (r, ok) => {
    if (ok && !confirm(`Create "${r.name}" and make ${who(r.requested_by)?.display_name || 'the pilot'} its team manager?`)) return;
    api.reviewTeamRequest(r.id, ok).then(() => { reqs.reload(); onChange(); }, setError);
  };
  return (
    <>
      <h2>Team requests</h2>
      {pending.map((r) => (
        <div key={r.id} className="request-card">
          <TeamLogo team={r} size={48} />
          <div>
            <b>{r.name}</b>{r.tag && <span className="badge" style={{ marginLeft: 8 }}>{r.tag}</span>}
            <div className="dim small">From {who(r.requested_by)?.display_name || 'a pilot'} · {relTime(r.created_at)}</div>
            {r.note && <div className="small" style={{ marginTop: 4 }}>“{r.note}”</div>}
          </div>
          <div className="row"><button className="btn small" onClick={() => review(r, true)}>Approve</button><button className="btn small ghost" onClick={() => review(r, false)}>Reject</button></div>
        </div>
      ))}
      <ErrorBox error={error} />
      <h2>All teams</h2>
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
      <TeamRequests onChange={list.reload} />
      <ErrorBox error={error} />
      <div className="table-wrap">
        <table>
          <thead><tr><th>Logo</th><th>Colour</th><th>Name</th><th>Tag</th><th /></tr></thead>
          <tbody>
            {(list.data || []).map((t) => (
              <tr key={t.id}>
                <td style={{ width: 60 }}><TeamLogo team={t} size={32} /></td>
                <td style={{ width: 70 }}><input type="color" defaultValue={t.color} onBlur={(e) => e.target.value !== t.color && save({ id: t.id, color: e.target.value })} /></td>
                <td><input defaultValue={t.name} maxLength={40} onBlur={(e) => e.target.value.trim() && e.target.value !== t.name && save({ id: t.id, name: e.target.value.trim() })} /></td>
                <td style={{ width: 110 }}><input defaultValue={t.tag || ''} maxLength={6} onBlur={(e) => e.target.value !== (t.tag || '') && save({ id: t.id, tag: e.target.value || null })} /></td>
                <td className="num"><button className="icon-btn" title="Delete team" onClick={() => confirm(`Delete ${t.name}? Members become teamless.`) && api.deleteTeam(t.id).then(list.reload, setError)}>🗑</button></td>
              </tr>
            ))}
            <tr>
              <td />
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
