import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { api, DEMO } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorBox } from '../components/ui.jsx';

const DiscordLogo = () => (
  <svg width="22" height="22" viewBox="0 0 127 96" fill="currentColor" aria-hidden="true"><path d="M107.7 8.1A105 105 0 0 0 81.5 0a72 72 0 0 0-3.4 6.9 97.7 97.7 0 0 0-29.1 0A72 72 0 0 0 45.6 0a105.9 105.9 0 0 0-26.3 8.1C2.8 32.7-1.7 56.6.5 80.2a105.7 105.7 0 0 0 32.2 16.2 77.7 77.7 0 0 0 6.9-11.1 68.4 68.4 0 0 1-10.9-5.2l2.7-2.1a75.6 75.6 0 0 0 64.3 0l2.7 2.1a68.7 68.7 0 0 1-10.9 5.2 77 77 0 0 0 6.9 11.1 105.3 105.3 0 0 0 32.2-16.2c2.6-27.3-4.5-51-18.9-72.1ZM42.5 65.7c-6.3 0-11.4-5.7-11.4-12.8s5-12.8 11.4-12.8 11.5 5.8 11.4 12.8-5 12.8-11.4 12.8Zm42 0c-6.3 0-11.4-5.7-11.4-12.8s5-12.8 11.4-12.8 11.5 5.8 11.4 12.8-5 12.8-11.4 12.8Z" /></svg>
);

export default function Login() {
  const auth = useAuth();
  const [error, setError] = useState(null);
  if (auth.signedIn) return <Navigate to="/me" replace />;
  const go = (as) => api.signIn(as).catch(setError);
  return (
    <div className="card glow gate">
      <div className="rings" />
      <div className="kicker">Pilot check-in</div>
      <h1>Log in</h1>
      <p className="muted">Use your Discord account. Everything on the site is open to read; logging in lets you sign up for races, join a team and, with the right role, run races. New members wait for an admin to approve them.</p>
      <ErrorBox error={error} />
      <div style={{ display: 'grid', gap: 12, marginTop: 18 }}>
        <button className="btn discord" onClick={() => go('admin')}><DiscordLogo /> {DEMO ? 'Demo: log in as the admin' : 'Continue with Discord'}</button>
        {DEMO && <button className="btn ghost" onClick={() => go('race')}>Demo: log in as a race manager</button>}
        {DEMO && <button className="btn ghost" onClick={() => go('manager')}>Demo: log in as a team manager</button>}
        {DEMO && <button className="btn ghost" onClick={() => go('pending')}>Demo: log in as a new pilot (pending)</button>}
      </div>
    </div>
  );
}
