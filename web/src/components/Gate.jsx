import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';

/** Members-only wrapper: login + approval (and admin role when asked). */
/** Login + approval + role wrapper for management pages. staff = admin or race manager; races = can run races. */
export function Gate({ children, admin = false, staff = false, races = false }) {
  const auth = useAuth();
  if (auth.loading) return <div className="notice">Loading…</div>;
  if (!auth.signedIn) {
    return (
      <div className="card glow gate">
        <div className="rings" />
        <h1>Log in required</h1>
        <p className="muted">This part of the site is for admins and race managers.</p>
        <Link to="/login" className="btn">Log in</Link>
      </div>
    );
  }
  if (!auth.approved) return <Pending />;
  if (admin && !auth.admin) return <div className="notice">This page is for admins.</div>;
  if ((staff || races) && !auth.raceManager) return <div className="notice">This page is for admins and race managers.</div>;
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
      <p className="muted">Thanks, {profile?.display_name}. An admin needs to approve your account before you can sign up for races or join a team. You can browse everything in the meantime.</p>
      <Link to="/events" className="btn ghost">Browse races</Link>
    </div>
  );
}
