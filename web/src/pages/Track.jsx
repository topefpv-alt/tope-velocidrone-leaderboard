import { useMemberNames, PilotName } from '../names.jsx';
import { ClassTag } from '../components/ClassTag.jsx';
import { trackClassId, classTitle } from '../classes.js';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useSite, dateOnly } from '../lib.js';
import { Flag, Loading, Rel, Search, Time, TimeGap } from '../components/ui.jsx';
import { Feed } from '../components/Feed.jsx';
import { slugMap, slugOf } from '../leaderboard-utils.js';
import { CustomTrackHowTo, ModeTip } from '../components/CustomTrackHowTo.jsx';
import { useAuth } from '../auth.jsx';

export default function Track() {
  const names = useMemberNames();
  const { id } = useParams();
  const board = useSite(`track:${id}`);
  const history = useSite('history');
  const pilots = useSite('pilots');
  const meta = useSite('meta').data;
  const [q, setQ] = useState('');
  const auth = useAuth();
  const me = auth.profile?.velocidrone_name?.trim().toLowerCase();
  const slugs = useMemo(() => slugMap(pilots.data), [pilots.data]);
  if (board.loading) return <Loading what="track" />;
  if (!board.data) return <div className="notice">Unknown track.</div>;
  const { summary: t, rows } = board.data;
  const record = rows[0]?.time;
  const shown = q ? rows.filter((r) => `${r.pilot} ${names.name(r.pilot)}`.toLowerCase().includes(q.toLowerCase())) : rows;
  const events = (history.data || []).filter((e) => String(e.trackId) === String(id));
  const progression = events.filter((e) => e.record);

  return (
    <>
      <div className="crumbs"><Link to="/tracks">Leaderboards</Link>{t.scenery ? <> / {t.scenery}</> : null} · {t.raceModeLabel || '3 laps'} · <ClassTag id={trackClassId(t)} />{t.official === false ? ` · custom track, online id ${t.id}` : ` · track id ${t.id}`}</div>
      <div className="event-hero">
        <div>
          <h1>{t.name}</h1>
          <p className="lead">{rows.length} {meta?.registeredOnly ? 'FRL ' : ''}pilots{t.lastChange && <> · last new time <Rel iso={t.lastChange} /></>}</p>
          {t.official === false && <CustomTrackHowTo name={t.name} id={t.id} />}
          <ModeTip raceMode={t.raceMode ?? 6} classId={trackClassId(t)} classTitle={trackClassId(t) ? classTitle(trackClassId(t)) : null} what="this leaderboard" />
        </div>
        {rows[0] && (
          <div className="card glow" style={{ minWidth: 240 }}>
            <div className="kicker" style={{ marginBottom: 6 }}>Track record</div>
            <div className="record grad-text" style={{ font: '700 38px var(--mono)' }}><Time s={record} /></div>
            <div className="muted"><Flag code={rows[0].country} /> <PilotName vd={rows[0].pilot} names={names} /></div>
          </div>
        )}
      </div>
      <div className="cols" style={{ marginTop: 24 }}>
        <section>
          <div className="row" style={{ marginBottom: 12 }}><Search value={q} onChange={setQ} /></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>#</th><th>Pilot</th><th className="num">Time</th><th className="hide-sm">Quad</th><th className="hide-sm">Set</th></tr></thead>
              <tbody>
                {shown.map((r) => {
                  const slug = slugOf(r, slugs);
                  return (
                    <tr key={r.rank} className={`${r.rank === 1 ? 'podium-1' : ''} ${me && r.pilot.trim().toLowerCase() === me ? 'me-row' : ''}`}>
                      <td className={`pos pos-${r.rank}`}>{r.rank}</td>
                      <td><span className="pilot-cell"><Flag code={r.country} />{slug ? <Link to={`/pilots/${slug}`} className={me && r.pilot.trim().toLowerCase() === me ? 'me' : ''}>{<PilotName vd={r.pilot} names={names} />}</Link> : r.pilot}</span></td>
                      <td className="num"><TimeGap s={r.time} gap={r.rank === 1 ? 0 : r.time - record} /></td>
                      <td className="hide-sm muted">{r.model}</td>
                      <td className="hide-sm dim" title={dateOnly(r.setAt)}><Rel iso={r.setAt} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
        <aside>
          <h2>Record progression</h2>
          {progression.length ? <Feed events={progression} showTrack={false} pilotSlugs={slugs} /> : <div className="notice">The record hasn't changed since tracking started.</div>}
          <h2>Recent results</h2>
          <Feed events={events.slice(0, 15)} showTrack={false} pilotSlugs={slugs} />
        </aside>
      </div>
    </>
  );
}
