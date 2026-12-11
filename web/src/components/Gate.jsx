import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';

/** Members-only wrapper: login + approval (and admin role when asked). */
export function Gate({ children, admin = false }) {
  const auth = useAuth();
  if (auth.loading) return <div className="notice">Loading…</div>;
  if (!auth.signedIn) {
    return (
      <div className="card glow gate">
        <div className="rings" />
        <h1>Members only</h1>
        <p className="muted">Races, brackets, ratings and teams are for league members. Log in with Discord to request access.</p>
        <Link to="/login" className="btn">Log in</Link>
      </div>
    );
  }
  if (!auth.approved) return <Pending />;
  if (admin && !auth.admin) return <div className="notice">This page is for admins.</div>;
  return children;
}

export function Pending() {
  const { profile } = useAuth();
  if (profile?.status === 'blocked') {
    return <div className="card gate"><h1>No access</h1><p className="muted">An admin has blocked this account.</p></div>;
  }
  return (
    <div className="card glow gate">
      <div className="rings" />
      <div className="kicker">In the holding pattern</div>
      <h1>Waiting for approval</h1>
      <p className="muted">Thanks, {profile?.display_name}. An admin needs to approve your account before you can see races and sign up. Leaderboards are open to everyone in the meantime.</p>
      <Link to="/tracks" className="btn ghost">Browse leaderboards</Link>
    </div>
  );
}
