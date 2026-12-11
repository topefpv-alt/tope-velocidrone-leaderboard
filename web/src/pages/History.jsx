import { useState } from 'react';
import { useSite } from '../lib.js';
import { Loading } from '../components/ui.jsx';
import { Feed } from '../components/Feed.jsx';
import { slugMap } from '../leaderboard-utils.js';

export default function History() {
  const history = useSite('history');
  const pilots = useSite('pilots');
  const [filter, setFilter] = useState('all');
  const [limit, setLimit] = useState(60);
  if (history.loading) return <Loading what="history" />;
  const all = history.data || [];
  const list = all.filter((e) => filter === 'all' || (filter === 'record' ? e.record : e.type === filter && !e.record));
  return (
    <>
      <div className="kicker">Since tracking started</div>
      <h1>Race history</h1>
      <p className="lead">Every new personal best, first run and track record, newest first.</p>
      <div className="tabs" role="tablist">
        {[['all', 'Everything'], ['record', 'Records'], ['pb', 'PBs'], ['new', 'First runs']].map(([k, l]) => (
          <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </div>
      <Feed events={list.slice(0, limit)} pilotSlugs={slugMap(pilots.data)} />
      {list.length > limit && <div style={{ textAlign: 'center', marginTop: 18 }}><button className="btn ghost" onClick={() => setLimit(limit + 100)}>Show more</button></div>}
    </>
  );
}
