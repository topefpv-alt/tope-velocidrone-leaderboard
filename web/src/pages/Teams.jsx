import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useAsync } from '../lib.js';
import { useLeague } from '../league.js';
import { Avatar, ErrorBox, Flag, Loading } from '../components/ui.jsx';
import { BadgeWall } from '../components/Badges.jsx';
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
      <p className="lead">Every pilot can be in one team. Team managers invite pilots and sign them up for races; pilots accept invites on their profile.</p>
      <h2>All teams</h2>
      {teams.length ? (
        <div className="grid wide">
          {teams.map((t) => <TeamCard key={t.id} team={t} L={L} canManage={auth.admin || (auth.manager && auth.profile?.team_id === t.id)} reload={league.reload} me={auth.profile} />)}
        </div>
      ) : <div className="notice">No teams yet. An admin can create them.</div>}
    </>
  );
}

function TeamCard({ team, L, canManage, reload, me }) {
  const stat = L.teamStats.get(team.id);
  const members = L.profiles.filter((p) => p.team_id === team.id && p.status === 'approved')
    .map((p) => ({ p, r: L.ratingByKey.get(`p:${p.id}`)?.rating ?? null }))
    .sort((a, b) => (b.r ?? 1500) - (a.r ?? 1500));
  const managers = members.filter((m) => hasRole(m.p, 'team_manager'));
  return (
    <div id={team.id} className={`card ${stat?.rank === 1 ? 'glow' : ''}`} style={{ borderTop: `3px solid ${team.color}`, scrollMarginTop: 90 }}>
      <div className="row">
        <span className="team-dot" style={{ background: team.color, width: 16, height: 16 }} />
        <h3>{team.name}</h3>{team.tag && <span className="badge">{team.tag}</span>}
        <span className="spacer" />
        {stat?.rating != null && <span style={{ textAlign: 'right' }}><span className="team-rating">{stat.rating}</span><span className="team-total">total {stat.total.toLocaleString()}</span></span>}
      </div>
      <div className="dim small" style={{ marginTop: 4 }}>{stat?.rank ? `#${stat.rank} team` : 'Unrated'} · {members.length} pilots{managers.length ? ` · managed by ${managers.map((m) => m.p.display_name).join(', ')}` : ''}</div>
      <div style={{ margin: '14px 0' }}><BadgeWall earned={L.teamBadges(team.id)} kind="team" showLocked={false} /></div>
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
