import logo from './assets/frl-logo.svg';
import { NavLink, Route, Routes, Link, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './auth.jsx';
import { api, DEMO, takeAuthError } from './api.js';
import { Avatar } from './components/ui.jsx';
import Home from './pages/Home.jsx';
import Tracks from './pages/Tracks.jsx';
import Track from './pages/Track.jsx';
import VdPilots from './pages/VdPilots.jsx';
import VdPilot from './pages/VdPilot.jsx';
import History from './pages/History.jsx';
import ChatPage from './pages/ChatPage.jsx';
import Classes from './pages/Classes.jsx';
import Events from './pages/Events.jsx';
import EventPage from './pages/Event.jsx';
import Leaders from './pages/Leaders.jsx';
import TeamPage from './pages/TeamPage.jsx';
import Teams from './pages/Teams.jsx';
import Profile from './pages/Profile.jsx';
import Admin from './pages/Admin.jsx';
import AdminEvent from './pages/AdminEvent.jsx';
import Login, { NewPassword } from './pages/Login.jsx';
import Pilot from './pages/Pilot.jsx';
import { useAsync } from './lib.js';
import { Gate } from './components/Gate.jsx';

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}

function Shell() {
  const auth = useAuth();
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  const invites = useAsync(() => (auth.approved ? api.invites() : []), [auth.approved, auth.profile?.team_id, pathname]);
  const myInvites = (invites.data || []).filter((i) => i.profile_id === auth.profile?.id).length;
  const [loginError, setLoginError] = useState(null);
  useEffect(() => { if (!auth.loading) { const e = takeAuthError() || auth.error; if (e) setLoginError(e); } }, [auth.loading, auth.error]);
  return (
    <>
      {auth.recovery && <NewPassword />}
      {loginError && (
        <div className="demo-bar" style={{ background: 'rgba(255,46,136,.18)', color: '#ffd1e4' }}>
          Login problem: {loginError}
          <button onClick={() => setLoginError(null)}>Close</button>
        </div>
      )}
      {DEMO && (
        <div className="demo-bar">
          Demo mode · fake data and fake login until Supabase is connected
          <button onClick={() => api.resetDemo().then(() => location.reload())}>Reset demo</button>
        </div>
      )}
      <header className="top">
        <div className="wrap">
          <Link to="/" className="brand"><img className="brand-logo" src={logo} alt="" width="40" height="40" /><span>Failsafe<small>Racing League</small></span></Link>
          <nav className="nav">
            <NavLink to="/tracks">Leaderboards</NavLink>
            <NavLink to="/pilots">Pilots</NavLink>
            <NavLink to="/history">History</NavLink>
            <span className="sep" />
            <NavLink to="/events">Races</NavLink>
            <NavLink to="/leaders">Ratings</NavLink>
            <NavLink to="/teams">Teams</NavLink>
            <NavLink to="/chat">Chat</NavLink>
            {(auth.admin || auth.raceManager) && <NavLink to="/admin">{auth.admin ? 'Admin' : 'Manage'}<span className="lock">🔒</span></NavLink>}
          </nav>
          <span className="spacer" />
          {auth.signedIn ? (
            <Link to="/me" className="user-chip">
              {auth.profile.display_name}
              {!auth.approved && <span className="badge pending">Pending</span>}
              {myInvites > 0 && <span className="dot-alert" title="Team invite waiting" />}
              <Avatar profile={auth.profile} />
            </Link>
          ) : (
            <Link to="/login" className="btn small">Log in</Link>
          )}
        </div>
      </header>
      <main className="wrap">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/tracks" element={<Tracks />} />
          <Route path="/tracks/:id" element={<Track />} />
          <Route path="/pilots" element={<VdPilots />} />
          <Route path="/pilots/:slug" element={<VdPilot />} />
          <Route path="/history" element={<History />} />
          <Route path="/login" element={<Login />} />
          <Route path="/me" element={<Profile />} />
          <Route path="/events" element={<Events />} />
          <Route path="/events/:id" element={<EventPage />} />
          <Route path="/leaders" element={<Leaders />} />
          <Route path="/teams" element={<Teams />} />
          <Route path="/teams/:id" element={<TeamPage />} />
          <Route path="/pilot/:id" element={<Pilot />} />
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/classes" element={<Classes />} />
          <Route path="/admin" element={<Gate staff><Admin /></Gate>} />
          <Route path="/admin/events/:id" element={<Gate races><AdminEvent /></Gate>} />
          <Route path="*" element={<div className="notice">Nothing here. <Link className="link" to="/">Back to the start line</Link>.</div>} />
        </Routes>
      </main>
      <footer className="foot">
        <div className="wrap">
          <span>Failsafe Racing League · FRL</span>
          <span>Leaderboard data from VelociDrone</span>
          <Link to="/classes">Quad classes</Link>
          <span>Not affiliated with VelociDrone or Bat Cave Games</span>
          <span className="dim" title="Site version">build {(import.meta.env.VITE_BUILD || 'dev').slice(0, 7)}</span>
        </div>
      </footer>
    </>
  );
}
