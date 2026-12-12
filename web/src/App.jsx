import { NavLink, Route, Routes, Link, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { AuthProvider, useAuth } from './auth.jsx';
import { api, DEMO } from './api.js';
import { Avatar } from './components/ui.jsx';
import Home from './pages/Home.jsx';
import Tracks from './pages/Tracks.jsx';
import Track from './pages/Track.jsx';
import VdPilots from './pages/VdPilots.jsx';
import VdPilot from './pages/VdPilot.jsx';
import History from './pages/History.jsx';
import Events from './pages/Events.jsx';
import EventPage from './pages/Event.jsx';
import Leaders from './pages/Leaders.jsx';
import Teams from './pages/Teams.jsx';
import Profile from './pages/Profile.jsx';
import Admin from './pages/Admin.jsx';
import AdminEvent from './pages/AdminEvent.jsx';
import Login from './pages/Login.jsx';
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
  const lock = auth.approved ? null : <span className="lock" title="Members only">🔒</span>;
  const invites = useAsync(() => (auth.approved ? api.invites() : []), [auth.approved, auth.profile?.team_id, pathname]);
  const myInvites = (invites.data || []).filter((i) => i.profile_id === auth.profile?.id).length;
  return (
    <>
      {DEMO && (
        <div className="demo-bar">
          Demo mode · fake data and fake login until Supabase is connected
          <button onClick={() => api.resetDemo().then(() => location.reload())}>Reset demo</button>
        </div>
      )}
      <header className="top">
        <div className="wrap">
          <Link to="/" className="brand"><span className="brand-mark" /><span>VelociDrone<small>Racing League</small></span></Link>
          <nav className="nav">
            <NavLink to="/tracks">Leaderboards</NavLink>
            <NavLink to="/pilots">Pilots</NavLink>
            <NavLink to="/history">History</NavLink>
            <span className="sep" />
            <NavLink to="/events">Races{lock}</NavLink>
            <NavLink to="/leaders">Ratings{lock}</NavLink>
            <NavLink to="/teams">Teams{lock}</NavLink>
            {auth.admin && <NavLink to="/admin">Admin</NavLink>}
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
          <Route path="/events" element={<Gate><Events /></Gate>} />
          <Route path="/events/:id" element={<Gate><EventPage /></Gate>} />
          <Route path="/leaders" element={<Gate><Leaders /></Gate>} />
          <Route path="/teams" element={<Gate><Teams /></Gate>} />
          <Route path="/pilot/:id" element={<Gate><Pilot /></Gate>} />
          <Route path="/admin" element={<Gate admin><Admin /></Gate>} />
          <Route path="/admin/events/:id" element={<Gate admin><AdminEvent /></Gate>} />
          <Route path="*" element={<div className="notice">Nothing here. <Link className="link" to="/">Back to the start line</Link>.</div>} />
        </Routes>
      </main>
      <footer className="foot">
        <div className="wrap">
          <span>VelociDrone Racing League</span>
          <span>Leaderboard data from VelociDrone</span>
          <span>Not affiliated with VelociDrone or Bat Cave Games</span>
        </div>
      </footer>
    </>
  );
}
