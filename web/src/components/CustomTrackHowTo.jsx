/** How a pilot gets a custom (user-made) track into VelociDrone before flying it. */
export function CustomTrackHowTo({ name, id }) {
  return (
    <div className="help-card">
      <b>{name ? `${name} is a custom track.` : 'This is a custom track.'}</b> Download it in VelociDrone before you fly:
      <ol>
        <li>Open <b>Track Manager</b>.</li>
        <li>Search for <b>{name || 'the track name'}</b>{id ? <> (online id <code>{id}</code>)</> : null}.</li>
        <li>Press <b>Download</b>. It then shows up with all the other maps, ready to fly.</li>
      </ol>
      <span className="dim">Fly it online so your laps reach its leaderboard.</span>
    </div>
  );
}
