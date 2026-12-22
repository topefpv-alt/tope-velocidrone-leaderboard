import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useAsync } from '../lib.js';
import { useLeague } from '../league.js';
import { Avatar, ErrorBox, Flag, Loading, TeamLogo } from '../components/ui.jsx';
import { checkLogo } from '../logo.js';
import { BadgeWall, BadgeHistory } from '../components/Badges.jsx';
import { hasRole } from '../roles.jsx';

export default function Teams() {
  const league = useLeague();
  const auth = useAuth();
  const { hash } = useLocation();
  useEffect(() => { if (hash && league.data) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' }); }, [hash, league.data]);
  if (league.loading && !league.data) return <Loading what="teams" />;
  if (league.error) return <ErrorBox error={league.error} />;
  const L = league.data;
  const order = new Map(L.teamTable.map((t, i) => [t.teamId, i]));
  const teams = [...L.teams].sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99));
  return (
    <>
      <div className="kicker">Squads</div>
      <h1>Teams</h1>
      <p className="lead">Every pilot can be in one team. Team managers invite pilots and sign them up for races; pilots accept invites on their profile. Any approved pilot can ask to start a new team.</p>
      {auth.pilot ? <StartTeam auth={auth} reload={league.reload} /> : !auth.signedIn && <p className="dim small"><Link className="link" to="/login">Log in</Link> to join or start a team.</p>}
      <h2>All teams</h2>
      {teams.length ? (
        <div className="grid wide">
          {teams.map((t) => <TeamCard key={t.id} team={t} L={L} canManage={auth.admin || (auth.manager && auth.profile?.team_id === t.id)} isManager={auth.manager && auth.profile?.team_id === t.id} auth={auth} reload={league.reload} me={auth.profile} />)}
        </div>
      ) : <div className="notice">No teams yet. An admin can create them.</div>}
    </>
  );
}

function TeamCard({ team, L, canManage, isManager, auth, reload, me }) {
  const stat = L.teamStats.get(team.id);
  const members = L.profiles.filter((p) => p.team_id === team.id && p.status === 'approved')
    .map((p) => ({ p, r: L.ratingByKey.get(`p:${p.id}`)?.rating ?? null }))
    .sort((a, b) => (b.r ?? 1500) - (a.r ?? 1500));
  const managers = members.filter((m) => hasRole(m.p, 'team_manager'));
  return (
    <div id={team.id} className={`card ${L.teamStats.get(team.id)?.soleTop ? 'glow' : ''}`} style={{ borderTop: `3px solid ${team.color}`, scrollMarginTop: 90 }}>
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <TeamLogo team={team} size={44} />
        <h3 style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={team.name}><Link to={`/teams/${team.id}`} style={{ color: 'inherit' }}>{team.name}</Link></h3>{team.tag && <span className="badge">{team.tag}</span>}
        <span className="spacer" />
        {stat?.rating != null && <span style={{ textAlign: 'right' }}><span className="team-rating">{stat.rating}</span><span className="team-total">{L.teamLine(stat)}</span></span>}
      </div>
      <div className="dim small" style={{ marginTop: 4 }}>{stat?.rank ? `#${stat.rank} team` : 'Unrated'} · {members.length} pilots{managers.length ? ` · managed by ${managers.map((m) => m.p.display_name).join(', ')}` : ''}</div>
      <div style={{ margin: '14px 0' }}><BadgeWall earned={L.teamBadges(team.id)} kind="team" showLocked={false} />
        {L.badgeHistory('team', team.id).length > 0 && <details className="small" style={{ marginTop: 10 }}><summary className="dim">Achievement history</summary><BadgeHistory items={L.badgeHistory('team', team.id)} /></details>}</div>
      <div style={{ display: 'grid', gap: 8 }}>
        {members.length ? members.map(({ p, r }, i) => (
          <div key={p.id} className="pilot-cell">
            <span className={`pos pos-${i + 1}`} style={{ width: 22, fontSize: 13 }}>{i < 3 ? i + 1 : ''}</span>
            <Avatar profile={p} size={24} /><Flag code={p.country} /><Link to={`/pilot/${p.id}`}>{p.display_name}</Link>
            {hasRole(p, 'team_manager') && <span className="badge admin">Manager</span>}
            <span className="spacer" /><span className="mono dim">{r ?? '—'}</span>
            {canManage && !hasRole(p, 'team_manager') && !hasRole(p, 'admin') && p.id !== me?.id && <button className="icon-btn" title="Remove from team" onClick={() => confirm(`Remove ${p.display_name} from ${team.name}?`) && api.removeFromTeam(p.id).then(reload, (e) => alert(e.message))}>✕</button>}
          </div>
        )) : <span className="dim">No pilots yet.</span>}
      </div>
      {canManage && <ManageInvites team={team} L={L} me={me} />}
      {canManage && <ManageTeam team={team} members={members.map((m) => m.p)} isManager={isManager} auth={auth} reload={reload} />}
    </div>
  );
}

function ManageInvites({ team, L, me }) {
  const invites = useAsync(() => api.invites(), []);
  const [pick, setPick] = useState('');
  const [error, setError] = useState(null);
  const mine = (invites.data || []).filter((i) => i.team_id === team.id);
  const invited = new Set(mine.map((i) => i.profile_id));
  const candidates = L.profiles.filter((p) => p.status === 'approved' && p.team_id !== team.id && !invited.has(p.id)).sort((a, b) => a.display_name.localeCompare(b.display_name));
  const send = () => api.invite(team.id, pick, me.id).then(() => { setPick(''); invites.reload(); }, setError);
  return (
    <div style={{ borderTop: '1px solid var(--line)', marginTop: 16, paddingTop: 14 }}>
      <div className="kicker" style={{ marginBottom: 8 }}>Manager tools</div>
      <div className="row">
        <select style={{ flex: 1, minWidth: 160 }} value={pick} onChange={(e) => setPick(e.target.value)}>
          <option value="">Invite a pilot…</option>
          {candidates.map((p) => <option key={p.id} value={p.id}>{p.display_name}{p.team_id ? ` (in ${L.teamById.get(p.team_id)?.name})` : ''}</option>)}
        </select>
        <button className="btn small" disabled={!pick} onClick={send}>Send invite</button>
      </div>
      <ErrorBox error={error} />
      {mine.length > 0 && (
        <div style={{ marginTop: 10, display: 'grid', gap: 6 }}>
          {mine.map((i) => (
            <div key={i.id} className="row small"><span className="badge pending">Invited</span>{L.profileById.get(i.profile_id)?.display_name}<span className="spacer" /><button className="btn small ghost" onClick={() => api.cancelInvite(i.id).then(invites.reload, setError)}>Withdraw</button></div>
          ))}
        </div>
      )}
      <p className="dim small" style={{ marginBottom: 0 }}>Pilots accept on their profile. Sign your pilots up for races on each race's page.</p>
    </div>
  );
}

/** Logo upload (manager or admin), adding team managers, and handing the manager role over. */
function ManageTeam({ team, members, isManager, auth, reload }) {
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState('');
  const run = (p) => { setBusy(true); setError(null); return p.then(reload, setError).finally(() => setBusy(false)); };
  const upload = (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    const bad = checkLogo(file); if (bad) return setError(bad);
    run(api.uploadLogo('teams', team.id, file).then((path) => api.setTeamLogo(team.id, path)));
  };
  const others = members.filter((p) => p.id !== auth.profile?.id && !hasRole(p, 'team_manager'));
  const addManager = () => {
    const p = others.find((x) => x.id === pick);
    if (p && confirm(`Make ${p.display_name} a team manager of ${team.name} too? You stay a manager.`)) run(api.addTeamManager(p.id).then(() => setPick('')));
  };
  const handOver = () => {
    const p = others.find((x) => x.id === pick);
    if (p && confirm(`Make ${p.display_name} the team manager of ${team.name}? You will stop being its manager.`)) run(api.handOverManager(p.id).then(() => auth.refresh()));
  };
  return (
    <div style={{ borderTop: '1px solid var(--line)', marginTop: 14, paddingTop: 14, display: 'grid', gap: 10 }}>
      <div className="row">
        <label className="btn small ghost" style={{ cursor: busy ? 'wait' : 'pointer' }}>{team.logo_path ? 'Change logo' : 'Upload logo'}<input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={busy} onChange={upload} /></label>
        {team.logo_path && <button className="btn small ghost" disabled={busy} onClick={() => run(api.setTeamLogo(team.id, null))}>Remove logo</button>}
        <span className="dim small">PNG, JPEG or WebP, up to 512 KB. Square works best.</span>
      </div>
      {(isManager || auth.admin) && others.length > 0 && (
        <div className="row">
          <select style={{ flex: 1, minWidth: 160 }} value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Pick a teammate…</option>
            {others.map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}
          </select>
          <button className="btn small" disabled={!pick || busy} onClick={addManager}>Add as manager</button>
          {isManager && <button className="btn small ghost" disabled={!pick || busy} onClick={handOver}>Hand over</button>}
        </div>
      )}
      {(isManager || auth.admin) && <p className="dim small" style={{ margin: 0 }}>A team can have several managers. "Hand over" makes them manager and you stop being one.</p>}
      <ErrorBox error={error} />
    </div>
  );
}

/** Ask an admin for a new team. */
function StartTeam({ auth, reload }) {
  const reqs = useAsync(() => api.teamRequests(), []);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', tag: '', color: '#00e5ff', note: '' });
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!file) return setPreview(null); const u = URL.createObjectURL(file); setPreview(u); return () => URL.revokeObjectURL(u); }, [file]);
  const mine = (reqs.data || []).filter((r) => r.requested_by === auth.profile.id);
  const pending = mine.find((r) => r.status === 'pending');
  const last = mine[0];
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const pickFile = (e) => { const f = e.target.files?.[0]; const bad = f && checkLogo(f); if (bad) { setError(bad); setFile(null); } else { setError(null); setFile(f || null); } };
  const submit = async (e) => {
    e.preventDefault(); setError(null);
    if (!form.name.trim()) return setError('Give the team a name.');
    setBusy(true);
    try {
      const logo_path = file ? await api.uploadLogo('requests', auth.profile.id, file) : null;
      await api.requestTeam({ name: form.name.trim(), tag: form.tag.trim() || null, color: form.color, note: form.note.trim(), logo_path });
      setOpen(false); setFile(null); setForm({ name: '', tag: '', color: '#00e5ff', note: '' }); reqs.reload();
    } catch (err) { setError(err); } finally { setBusy(false); }
  };
  if (reqs.loading && !reqs.data) return null;
  if (pending) {
    return (
      <div className="request-card">
        <TeamLogo team={pending} size={44} />
        <div><b>{pending.name}</b>{pending.tag && <span className="badge" style={{ marginLeft: 8 }}>{pending.tag}</span>}<div className="dim small">Your team request is waiting for an admin. When it's approved you move to the new team and become its team manager.</div></div>
        <button className="btn small ghost" onClick={() => api.cancelTeamRequest(pending.id).then(reqs.reload, setError)}>Withdraw</button>
      </div>
    );
  }
  return (
    <>
      {last?.status === 'rejected' && <p className="dim small">An admin turned down your request for “{last.name}”.</p>}
      {last?.status === 'approved' && Date.now() - Date.parse(last.reviewed_at || last.created_at) < 7 * 864e5 && <p className="small" style={{ color: 'var(--cyan)' }}>“{last.name}” was approved. You're its team manager.</p>}
      {!open ? <button className="btn ghost small" onClick={() => setOpen(true)}>Start a new team</button> : (
        <form className="card" onSubmit={submit} style={{ marginTop: 8 }}>
          <h3 style={{ marginTop: 0 }}>Start a new team</h3>
          <div className="form-grid">
            <label className="field">Team name<input value={form.name} maxLength={40} onChange={set('name')} /></label>
            <label className="field">Tag<input value={form.tag} maxLength={6} placeholder="FRL" onChange={set('tag')} /><span className="hint">Up to 6 letters</span></label>
            <label className="field">Colour<input type="color" value={form.color} onChange={set('color')} /></label>
          </div>
          <div className="logo-pick" style={{ marginTop: 14 }}>
            {preview ? <img className="logo-preview" src={preview} alt="Logo preview" /> : <span className="logo-preview" style={{ display: 'grid', placeItems: 'center' }}><span className="team-dot" style={{ background: form.color, width: 18, height: 18 }} /></span>}
            <label className="btn small ghost" style={{ cursor: 'pointer' }}>{file ? 'Change logo' : 'Add a logo'}<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pickFile} /></label>
            <span className="dim small">Optional. PNG, JPEG or WebP, up to 512 KB.</span>
          </div>
          <label className="field" style={{ marginTop: 14 }}>Note for the admin<textarea rows={2} maxLength={300} value={form.note} onChange={set('note')} placeholder="Who's flying with you?" /></label>
          {hasRole(auth.profile, 'team_manager') && auth.profile.team_id && <p className="dim small">You manage a team now. If this is approved you move to the new team.</p>}
          {!hasRole(auth.profile, 'team_manager') && auth.profile.team_id && <p className="dim small">If this is approved you leave your current team and manage the new one.</p>}
          <ErrorBox error={error} />
          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn" disabled={busy}>{busy ? 'Sending…' : 'Send to admin'}</button>
            <button type="button" className="btn ghost small" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </form>
      )}
      {!open && <ErrorBox error={error} />}
    </>
  );
}
