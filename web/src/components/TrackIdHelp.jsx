/** "How do I find the track id?" — shown wherever a race manager picks a track by id. */
export function TrackIdHelp({ open = false }) {
  return (
    <details className="help" open={open}>
      <summary>How do I find a track id?</summary>
      <div className="small muted">
        <p><b>Official track:</b> on the <b>Leaderboard tracks</b> tab, type the track name in "Find an official track" and pick it: the id fills in. Or open the track's leaderboard on <a className="link" href="https://www.velocidrone.com" target="_blank" rel="noreferrer">velocidrone.com</a>: the address ends in <code>/leaderboard/&lt;scenery&gt;/&lt;track id&gt;/All</code>, and the second number is the track id.</p>
        <p><b>Custom (user-made) track:</b> VelociDrone calls its id the <i>online id</i>. The game doesn't show it yet (VelociDrone support says a coming release will show it in front of the track name). Until then, read it from the game's own track list on a PC that has the track (you made it, or downloaded it by flying it online):</p>
        <ol>
          <li>Close VelociDrone.</li>
          <li>Windows: press <b>Win + R</b>, paste <code>%USERPROFILE%\AppData\LocalLow\velocidrone\velocidrone</code> and press Enter. Linux: open <code>~/.config/unity3d/velocidrone/velocidrone</code>.</li>
          <li>Copy <code>user11.db</code> to your desktop (work on the copy, so the game's file stays untouched).</li>
          <li>Open the copy with the free <a className="link" href="https://sqlitebrowser.org" target="_blank" rel="noreferrer">DB Browser for SQLite</a> and go to <b>Browse Data</b>, table <code>tracks</code>.</li>
          <li>Type part of the track name in the filter box under the <code>name</code> column. Spaces are saved as <code>+</code>, so "ER LEVEL 5 LAP" shows as <code>ER+LEVEL+5+LAP</code>.</li>
          <li>The number in <code>online_id</code> is the id (ER LEVEL 5 LAP is 41234). Add it here as a custom track.</li>
        </ol>
        <p>The <code>protected_track</code> column tells tracks apart: 1 = official, 2 = a user track you downloaded, 0 = your own track. A track with online id 0 or empty hasn't been uploaded yet: upload it in VelociDrone first. Its leaderboard only has times once pilots fly it online.</p>
      </div>
    </details>
  );
}
