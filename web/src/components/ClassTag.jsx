import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { classTitle, useClasses } from '../classes.js';

/** Window listing the quads of one class (or explaining Open class). */
export function ClassHelp({ id, onClose }) {
  const { loading, quadsOf } = useClasses();
  const quads = id ? quadsOf(id) : [];
  return createPortal(
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" role="dialog" aria-label={classTitle(id)} onClick={(e) => e.stopPropagation()}>
        <h3>{classTitle(id)}</h3>
        {!id ? <p className="muted">Any quad in VelociDrone counts. Your fastest lap counts, whatever you flew.</p>
          : loading ? <p className="dim">Loading…</p>
            : quads.length ? (
              <>
                <p className="muted small">Only these quads count. Pick one of them in VelociDrone before you fly.</p>
                <ul className="class-quads">{quads.map((q) => <li key={q}>{q}</li>)}</ul>
              </>
            ) : <p className="muted">The quad list for this class appears after the next leaderboard update.</p>}
        <div className="row" style={{ marginTop: 16 }}>
          <Link className="link small" to="/classes" onClick={onClose}>All quad classes</Link>
          <span className="spacer" />
          <button className="btn small" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** "Open class" / "Class 1" tag: click it to see which quads count. */
export function ClassTag({ id, small }) {
  const [open, setOpen] = useState(false);
  const show = (e) => { e.preventDefault(); e.stopPropagation(); setOpen(true); };
  return (
    <>
      <span role="button" tabIndex={0} className={`class-tag ${id ? 'limited' : 'open'} ${small ? 'small' : ''}`}
        title="Which quads count? Click to see" onClick={show} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && show(e)}>
        {classTitle(id)} <span className="class-q">?</span>
      </span>
      {open && <ClassHelp id={id} onClose={() => setOpen(false)} />}
    </>
  );
}

/** On a race page: which quads to fly. */
export function RaceClass({ id }) {
  return (
    <div className="race-class">
      <span className="dim small">Quads</span> <ClassTag id={id} />{' '}
      <span className="small muted">{id ? `Only ${classTitle(id)} quads count. Click the tag to see them.` : 'Any quad counts.'}</span>
    </div>
  );
}
