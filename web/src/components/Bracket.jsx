import { Flag, TimeGap } from './ui.jsx';

/** Visual bracket for any heat-based format. */
export function BracketView({ event, built, profileById, onHeatClick, meId, etaOf }) {
  if (event.format === 'time_trial') return <div className="notice">Time trials have no heats: fastest lap wins. See standings.</div>;
  const plain = (id) => event.pilots.find((p) => p.id === id)?.name ?? '?';
  // Your own name stands out when you're logged in.
  const name = (id) => (id && id === meId ? <b className="me">{plain(id)}</b> : plain(id));
  const country = (id) => profileById?.get(event.pilots.find((p) => p.id === id)?.profileId)?.country;
  const pos = (heatId, pilotId) => event.results?.[heatId]?.entries?.find((e) => e.pilotId === pilotId);

  if (event.format === 'bump_up') {
    return (
      <div className="bracket flow">
        {built.rounds.map((r) => {
          const field = r.standings.length ? r.standings.map((s) => s.pilotId) : r.heats[0].slots;
          const current = event.status === 'live' && r.heats.some((h) => h.id === built.nextHeat?.id);
          return (
            <div className="bracket-col" key={r.id}>
              <div className={`bracket-box ${r.complete ? 'complete' : ''} ${current ? 'current' : ''}`}>
                <div className="bh">
                  <span className="bracket-letter">{r.bracket}</span>
                  <div>
                    <div className="title">{r.bracket === 'A' ? 'A final' : `${r.bracket} bracket`}</div>
                    <div className="dim small">{r.seededCount} seeded{r.bumpSeats ? ` · ${r.bumpSeats} bump in` : ''}</div>
                  </div>
                  <span className="spacer" />
                  {r.complete ? <span className="badge finished">Done</span> : current ? <span className="badge live">Racing</span> : null}
                </div>
                <div className="bracket-row hdr" style={{ '--heats': r.heats.length }}>
                  <span>#</span><span>Pilot</span>{r.heats.map((h, i) => <span key={h.id} className="hp" style={{ cursor: onHeatClick ? 'pointer' : 'default' }} onClick={() => onHeatClick?.(h)}>H{i + 1}</span>)}<span className="pts">Pts</span>
                </div>
                {field.map((id, i) => {
                  const st = r.standings.find((s) => s.pilotId === id);
                  const adv = r.complete && r.advancing && i < r.advancing;
                  const bumped = id && r.bumpSeats > 0 && r.heats[0].slots.indexOf(id) >= r.seededCount;
                  return (
                    <div className={`bracket-row ${adv ? 'adv' : ''} ${r.bracket === 'A' && r.complete && i === 0 ? 'champ' : ''} ${id && id === meId ? 'me-row' : ''}`} key={id || `empty-${i}`} style={{ '--heats': r.heats.length }}>
                      <span className="dim mono">{st && r.heats.some((h) => h.status === 'done') ? i + 1 : ''}</span>
                      {id ? <span><Flag code={country(id)} /> {name(id)}{bumped && <span className="bumped">↑</span>}</span> : <span className="slot-empty">Bump-up from below</span>}
                      {r.heats.map((h) => { const e = id && pos(h.id, id); return <span key={h.id} className={`hp ${e?.position === 1 ? 'p1' : ''}`}>{e ? (e.dnf ? 'DNF' : e.position) : '·'}</span>; })}
                      <span className="pts">{st?.points ?? ''}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  // Elimination and points: columns of rounds, each a stack of heats.
  return (
    <div className="bracket">
      {built.rounds.map((r) => (
        <div className="bracket-col" key={r.id}>
          <h3>{r.name}</h3>
          <div className="stack">
            {r.heats.map((h) => <HeatBox key={h.id} event={event} heat={h} advancing={r.advancing} name={name} country={country} current={event.status === 'live' && h.id === built.nextHeat?.id} onClick={onHeatClick} meId={meId} eta={etaOf?.(h.id)} />)}
          </div>
        </div>
      ))}
    </div>
  );
}

export function HeatBox({ event, heat, advancing = 0, name, country, current, onClick, meId, eta }) {
  const res = event.results?.[heat.id];
  const lines = res?.entries?.length
    ? [...res.entries].sort((a, b) => a.position - b.position)
    : heat.slots.map((id) => ({ pilotId: id }));
  const best = Math.min(...lines.filter((e) => e.time && !e.dnf).map((e) => e.time));
  return (
    <div className={`heat-box ${heat.status}`} style={{ cursor: onClick ? 'pointer' : 'default', ...(current ? { boxShadow: '0 0 0 1px var(--pink), var(--glow-pink)' } : {}) }} onClick={() => onClick?.(heat)}>
      <div className="hh"><span>{heat.name.split(' · ').pop()}{eta && <span className="dim small"> · ~{eta}</span>}</span>{heat.status === 'done' ? <span className="dim">Done</span> : current ? <span className="badge live">Next</span> : <span className="dim">{heat.status === 'waiting' ? 'Waiting' : 'Ready'}</span>}</div>
      {lines.map((e, i) => (
        <div key={e.pilotId || i} className={`heat-line ${res && advancing && e.position <= advancing && !e.dnf ? 'adv' : ''} ${meId && e.pilotId === meId ? 'me-row' : ''}`}>
          <span className="p">{e.position ? (e.dnf ? '✕' : e.position) : ''}</span>
          <span>{e.pilotId ? <><Flag code={country(e.pilotId)} /> {name(e.pilotId)}</> : <span className="dim">TBD</span>}</span>
          <span className="mono dim small" style={{ textAlign: 'right' }}>{e.time ? <TimeGap plain s={e.time} gap={Number.isFinite(best) ? e.time - best : 0} /> : ''}</span>
        </div>
      ))}
    </div>
  );
}
