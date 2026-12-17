import { useState } from 'react';
import { useSite } from '../lib.js';
import { Loading } from '../components/ui.jsx';
import { Feed, mergeFeed } from '../components/Feed.jsx';
import { useLeague } from '../league.js';
import { slugMap } from '../leaderboard-utils.js';

export default function History() {
  const history = useSite('history');
  const pilots = useSite('pilots');
  const league = useLeague();
  const [filter, setFilter] = useState('all');
  const [limit, setLimit] = useState(60);
  if (history.loading) return <Loading what="history" />;
  const all = mergeFeed(history.data, league.data?.feed());
  const wins = ['race_win', 'tt_win', 'team_win'];
  const list = all.filter((e) => filter === 'all' || (filter === 'wins' ? wins.includes(e.type)
    : filter === 'record' ? e.record : e.type === filter && !e.record));
  return (
    <>
      <div className="kicker">Since tracking started</div>
      <h1>Race history</h1>
      <p className="lead">Every race and time trial win, new badge, personal best, first run and track record, newest first.</p>
      <div className="tabs" role="tablist">
        {[['all', 'Everything'], ['wins', 'Race wins'], ['badge', 'Badges'], ['record', 'Records'], ['pb', 'PBs'], ['new', 'First runs']].map(([k, l]) => (
          <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </div>
      <Feed events={list.slice(0, limit)} pilotSlugs={slugMap(pilots.data)} />
      {list.length > limit && <div style={{ textAlign: 'center', marginTop: 18 }}><button className="btn ghost" onClick={() => setLimit(limit + 100)}>Show more</button></div>}
    </>
  );
}
