import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { Loading } from '../components/ui.jsx';
import { useClasses } from '../classes.js';

export default function Classes() {
  const { loading, classes } = useClasses();
  const loc = useLocation();
  // Jump to the class named in the link (#class-1), once the list is loaded.
  useEffect(() => {
    const id = loc.hash?.replace(/^#/, '');
    if (id && !loading) document.getElementById(id)?.scrollIntoView({ block: 'start' });
  }, [loc.hash, loading]);
  if (loading) return <Loading what="quad classes" />;
  return (
    <>
      <div className="kicker">VelociDrone quads</div>
      <h1>Quad classes</h1>
      <p className="lead">
        Every leaderboard and race says which quads count. <b>Open class</b> means any quad. A numbered class (Class 1, Class 2 …) means
        only the quads listed under it: pick one of them in VelociDrone before you fly, or your laps won't show on that leaderboard or count for that race.
      </p>
      <div className="card" id="class-open" style={{ marginBottom: 14 }}>
        <h3 style={{ marginTop: 0 }}>Open class</h3>
        <p className="muted" style={{ margin: 0 }}>Any quad in VelociDrone. Your fastest lap counts, whatever you flew.</p>
      </div>
      {classes.length ? (
        <div className="class-grid">
          {classes.map((c) => (
            <div key={c.id} id={`class-${c.id}`} className="card">
              <h3 style={{ marginTop: 0 }}>{c.title} <span className="dim small">{c.quads.length} quads</span></h3>
              <ul className="class-quads">{c.quads.map((q) => <li key={q}>{q}</li>)}</ul>
            </div>
          ))}
        </div>
      ) : <div className="notice">The class list comes from VelociDrone and appears after the next leaderboard update.</div>}
      <p className="dim small" style={{ marginTop: 16 }}>From VelociDrone's own quad list, refreshed once a day. In VelociDrone the class is shown next to each quad when you pick it.</p>
    </>
  );
}
