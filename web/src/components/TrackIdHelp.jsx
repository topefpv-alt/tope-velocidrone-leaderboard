/** "How do I find the track id?" — shown wherever a race manager picks a track by id. */
export function TrackIdHelp({ open = false }) {
  return (
    <details className="help" open={open}>
      <summary>How do I find a track id?</summary>
      <div className="small muted">
        <p><b>Official track:</b> on the <b>Leaderboard tracks</b> tab, type the track name in "Find an official track" and pick it: the id fills in. Or open the track's leaderboard on <a className="link" href="https://www.velocidrone.com" target="_blank" rel="noreferrer">velocidrone.com</a>: the address ends in <code>/leaderboard/&lt;scenery&gt;/&lt;track id&gt;/All</code>, and the second number is the track id.</p>
        <p><b>Custom (user-made) track:</b> use its <i>online id</i>. On the PC where the track is saved, open VelociDrone's track file <code>user11.db</code> with the free <a className="link" href="https://sqlitebrowser.org" target="_blank" rel="noreferrer">DB Browser for SQLite</a> (open it read-only):</p>
        <ul>
          <li>Windows: <code>%USERPROFILE%\AppData\LocalLow\velocidrone\velocidrone\user11.db</code></li>
          <li>Linux: <code>~/.config/unity3d/velocidrone/velocidrone/user11.db</code></li>
        </ul>
        <p>In the <code>tracks</code> table, find the track by name; the number in <code>online_id</code> is the id (for example 41234). Close VelociDrone first. A track only has an online id once it has been uploaded, and its leaderboard only has times once pilots fly it online.</p>
      </div>
    </details>
  );
}
