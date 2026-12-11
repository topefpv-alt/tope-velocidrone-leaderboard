// Pure helpers: ranking rows and working out what changed between two pulls.

export function pilotKey(row) {
  return row.userId != null ? `u${row.userId}` : `n${String(row.pilot).toLowerCase()}`;
}

/** Keep each pilot's best time, sort fastest first, add rank. */
export function rankRows(rows) {
  const best = new Map();
  for (const r of rows) {
    if (!r || !r.pilot || !Number.isFinite(r.time) || r.time <= 0) continue;
    const k = pilotKey(r);
    const cur = best.get(k);
    if (!cur || r.time < cur.time) best.set(k, r);
  }
  return [...best.values()]
    .sort((a, b) => a.time - b.time || String(a.setAt).localeCompare(String(b.setAt)) || a.pilot.localeCompare(b.pilot))
    .map((r, i) => ({ ...r, rank: i + 1 }));
}

/**
 * Compare the previous ranked rows with the new ones and return events for
 * pilots who set a new personal best or appeared for the first time.
 */
export function diffLeaderboards(prevRows, nextRows, track, at = new Date().toISOString()) {
  if (!prevRows) return []; // first pull of a track is a baseline, not news
  const prevByKey = new Map(prevRows.map((r) => [pilotKey(r), r]));
  const prevRecord = prevRows[0] || null;
  const events = [];
  for (const r of nextRows) {
    const before = prevByKey.get(pilotKey(r));
    if (before && !(r.time < before.time - 1e-9)) continue;
    const isRecord = r.rank === 1 && (!prevRecord || r.time < prevRecord.time - 1e-9);
    events.push({
      id: `${track.id}-${pilotKey(r)}-${r.time}`,
      type: before ? 'pb' : 'new',
      record: isRecord,
      trackId: track.id,
      trackName: track.name,
      scenery: track.scenery || null,
      pilot: r.pilot,
      userId: r.userId ?? null,
      country: r.country ?? null,
      model: r.model ?? null,
      time: r.time,
      prevTime: before ? before.time : null,
      rank: r.rank,
      prevRank: before ? before.rank : null,
      prevRecord: isRecord && prevRecord ? { pilot: prevRecord.pilot, time: prevRecord.time } : null,
      at: r.setAt || at,
      seenAt: at,
    });
  }
  // Records first, then by rank, so the most important news leads.
  return events.sort((a, b) => Number(b.record) - Number(a.record) || a.rank - b.rank);
}
