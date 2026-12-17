import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Avatar, Rel } from './ui.jsx';

const POLL_MS = 8000;

/**
 * A chat room for approved members. room: 'league' or 'event:<race id>'.
 * New messages are fetched every few seconds while the page is open.
 */
export function Chat({ room, height = 420, intro }) {
  const auth = useAuth();
  const [msgs, setMsgs] = useState(null);
  const [profiles, setProfiles] = useState(new Map());
  const [text, setText] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const box = useRef(null);
  const stick = useRef(true);

  const load = useCallback(async () => {
    try { setMsgs(await api.chat(room)); } catch (e) { setError(e.message || String(e)); }
  }, [room]);

  useEffect(() => {
    if (!auth.approved) return undefined;
    api.profiles().then((list) => setProfiles(new Map(list.map((p) => [p.id, p])))).catch(() => {});
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, POLL_MS);
    return () => clearInterval(t);
  }, [auth.approved, load]);

  // Keep the view at the newest message unless the reader scrolled up.
  useEffect(() => { const el = box.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [msgs]);

  if (auth.loading) return null;
  if (!auth.approved) {
    return <div className="notice">The chat is for FRL members. {auth.signedIn ? 'It opens once an admin approves your account.' : <><Link className="link" to="/login">Log in</Link> to read and write.</>}</div>;
  }

  const send = async (e) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true); setError(null);
    try { await api.sendChat(room, body); setText(''); stick.current = true; await load(); } catch (err) { setError(err.message || String(err)); }
    setBusy(false);
  };
  const remove = async (m) => {
    try { await api.deleteChat(m.id); await load(); } catch (err) { setError(err.message || String(err)); }
  };

  return (
    <div className="chat">
      {intro && <p className="dim small" style={{ marginTop: 0 }}>{intro}</p>}
      <div className="chat-log" ref={box} style={{ height }} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}>
        {msgs == null ? <div className="dim small">Loading…</div>
          : !msgs.length ? <div className="dim small">No messages yet. Say hi!</div>
            : msgs.map((m) => {
              const p = profiles.get(m.profile_id);
              const mine = m.profile_id === auth.profile?.id;
              return (
                <div key={m.id} className={`chat-msg ${mine ? 'mine' : ''}`}>
                  <Avatar profile={p} size={26} />
                  <div className="chat-body">
                    <div className="chat-head">
                      <Link to={`/pilot/${m.profile_id}`} className="link">{p?.display_name || 'Pilot'}</Link>
                      <span className="dim"><Rel iso={m.created_at} /></span>
                      {(mine || auth.admin) && <button className="chat-del" title="Delete message" onClick={() => remove(m)}>Delete</button>}
                    </div>
                    <div className="chat-text">{m.body}</div>
                  </div>
                </div>
              );
            })}
      </div>
      <form className="chat-form" onSubmit={send}>
        <input value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder="Write a message…" aria-label="Message" />
        <button className="btn" disabled={busy || !text.trim()}>Send</button>
      </form>
      {error && <div className="error small" style={{ marginTop: 6 }}>{error}</div>}
    </div>
  );
}
