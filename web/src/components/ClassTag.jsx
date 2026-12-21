import { Link } from 'react-router-dom';
import { classTitle, useClasses } from '../classes.js';

/** "Open class" / "Class 1" tag that links to the class list. */
export function ClassTag({ id, small, link = true }) {
  const cls = `class-tag ${id ? 'limited' : 'open'} ${small ? 'small' : ''}`;
  // Inside a card that is itself a link: a plain tag (links can't hold links).
  if (!link) return <span className={cls}>{classTitle(id)}</span>;
  return (
    <Link to={id ? `/classes#class-${id}` : '/classes'} className={cls} title={id ? `Only quads in ${classTitle(id)}: see the list` : 'Any quad'}>
      {classTitle(id)}
    </Link>
  );
}

/** On a race page: which quads to fly, with a few of the class's quads named. */
export function RaceClass({ id }) {
  const { quadsOf } = useClasses();
  const quads = id ? quadsOf(id) : [];
  return (
    <div className="race-class">
      <span className="dim small">Quads</span> <ClassTag id={id} />{' '}
      <span className="small">
        {id
          ? <>Only {classTitle(id)} quads count{quads.length ? <>: {quads.slice(0, 5).join(', ')}{quads.length > 5 && <> and <Link className="link" to={`/classes#class-${id}`}>{quads.length - 5} more</Link></>}</> : <> (<Link className="link" to={`/classes#class-${id}`}>see the list</Link>)</>}.</>
          : 'Any quad counts.'}
      </span>
    </div>
  );
}
