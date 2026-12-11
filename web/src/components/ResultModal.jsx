import { useState } from 'react';
import { api } from '../api.js';
import { validateHeatResult } from '../../../engine/index.js';
import { ErrorBox, Modal } from './ui.jsx';

/** Admin: enter or clear the finishing order of one heat. */
export function ResultModal({ event, heat, onClose, onSaved }) {
  const existing = event.results?.[heat.id]?.entries;
  const [rows, setRows] = useState(() => heat.slots.map((id, i) => {
    const e = existing?.find((x) => x.pilotId === id);
    return { pilotId: id, position: e?.position ?? i + 1, time: e?.time ?? '', dnf: !!e?.dnf };
  }));
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const name = (id) => event.pilots.find((p) => p.id === id)?.name ?? '?';
  if (heat.slots.some((s) => s == null)) {
    return <Modal title={heat.name} onClose={onClose}><p className="muted">This heat is waiting for pilots from an earlier heat or bracket.</p></Modal>;
  }
  const update = (i, k, v) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const move = (i, d) => {
    const sorted = [...rows].sort((a, b) => a.position - b.position);
    const idx = sorted.findIndex((r) => r.pilotId === rows[i].pilotId);
    const swap = sorted[idx + d];
    if (!swap) return;
    setRows(rows.map((r) => (r.pilotId === rows[i].pilotId ? { ...r, position: swap.position } : r.pilotId === swap.pilotId ? { ...r, position: rows[i].position } : r)));
  };
  const save = async () => {
    const entries = rows.map((r) => ({ pilotId: r.pilotId, position: Number(r.position), ...(r.time !== '' && Number.isFinite(Number(r.time)) ? { time: Number(r.time) } : {}), ...(r.dnf ? { dnf: true } : {}) }));
    const problems = validateHeatResult(heat, entries);
    if (problems.length) return setError(problems.join(' '));
    setBusy(true);
    try { await api.setHeatResult(event.id, heat.id, { entries, completedAt: new Date().toISOString() }); onSaved(); }
    catch (err) { setError(err); setBusy(false); }
  };
  const clear = async () => {
    setBusy(true);
    try { await api.setHeatResult(event.id, heat.id, null); onSaved(); } catch (err) { setError(err); setBusy(false); }
  };
  const sorted = rows.map((r, i) => ({ r, i })).sort((a, b) => a.r.position - b.r.position);
  return (
    <Modal title={`Result · ${heat.name}`} onClose={onClose}>
      <p className="muted small">Set the finishing order with the arrows or type positions. Lap time is optional and breaks points ties.</p>
      <div className="result-row dim small"><span>Pilot</span><span>Pos</span><span>Time (s)</span><span>DNF</span></div>
      {sorted.map(({ r, i }) => (
        <div className="result-row" key={r.pilotId}>
          <span className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
            <button className="icon-btn" onClick={() => move(i, -1)} aria-label="Move up">▲</button>
            <button className="icon-btn" onClick={() => move(i, 1)} aria-label="Move down">▼</button>
            <b>{name(r.pilotId)}</b>
          </span>
          <input type="number" min="1" max={rows.length} value={r.position} onChange={(e) => update(i, 'position', e.target.value)} />
          <input type="number" step="0.001" min="0" value={r.time} placeholder="—" onChange={(e) => update(i, 'time', e.target.value)} />
          <input type="checkbox" checked={r.dnf} onChange={(e) => update(i, 'dnf', e.target.checked)} />
        </div>
      ))}
      <ErrorBox error={error} />
      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn" disabled={busy} onClick={save}>Save result</button>
        {existing && <button className="btn ghost" disabled={busy} onClick={clear}>Clear result</button>}
        <span className="spacer" />
        <button className="btn ghost" onClick={onClose}>Cancel</button>
      </div>
      {existing && <p className="dim small" style={{ marginTop: 12 }}>Changing a finished heat can change who moves on in later heats. Later results stay saved but are only used if the same pilots are still in those heats.</p>}
    </Modal>
  );
}
