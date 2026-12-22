/**
 * How to get a race's tracks in VelociDrone. Custom (user-made) tracks have to be
 * downloaded first; official ones are already in the game.
 * Either { name, id } for one custom track, or tracks: [{ name, id, custom }].
 */
export function CustomTrackHowTo({ name, id, tracks }) {
  const list = tracks || [{ name, id, custom: true }];
  const custom = list.filter((t) => t.custom);
  if (!custom.length) return null;
  const names = custom.map((t) => t.name || 'the track');
  return (
    <div className="help-card">
      {list.length > 1 ? (
        <>
          <b>This race has {list.length} tracks.</b>
          <ul className="track-howto-list">
            {list.map((t) => (
              <li key={t.id}><b>{t.name || `Track ${t.id}`}</b>{t.id ? <> <code>{t.id}</code></> : null}: {t.custom ? 'custom track, download it (steps below)' : 'official track, already in VelociDrone'}</li>
            ))}
          </ul>
        </>
      ) : <><b>{names[0] !== 'the track' ? `${names[0]} is a custom track.` : 'This is a custom track.'}</b> Download it in VelociDrone before you fly:</>}
      <ol>
        <li>Open <b>Track Manager</b>.</li>
        <li>Search for {custom.map((t, i) => <span key={t.id}>{i ? ' and ' : ''}<b>{t.name || 'the track name'}</b>{t.id ? <> (online id <code>{t.id}</code>)</> : null}</span>)}.</li>
        <li>Press <b>Download</b>{custom.length > 1 ? ' on each' : ''}. {custom.length > 1 ? 'They then show up' : 'It then shows up'} with all the other maps, ready to fly.</li>
      </ol>
      <span className="dim">Fly online so your laps reach the leaderboard.</span>
    </div>
  );
}

const LAPS = { 3: '1 lap', 6: '3 laps', 10: 'weekly time trial' };

/**
 * Which race mode to pick in VelociDrone's track options so the laps count.
 * A class race on 3 laps is "Single Class - 3 Laps" (the game's own wording).
 */
export function ModeTip({ raceMode = 6, classId, what = 'this leaderboard', classTitle }) {
  const option = classId && Number(raceMode) === 6 ? 'Single Class - 3 Laps' : null;
  return (
    <div className="help-card mode-tip">
      <b>Track options:</b> choose {option ? <b>{option}</b> : <>the <b>{LAPS[raceMode] || '3 laps'}</b> race mode</>}
      {classId && classTitle ? <> and fly a {classTitle} quad</> : null} to take part in {what}. Laps flown in any other mode don't count.
    </div>
  );
}
