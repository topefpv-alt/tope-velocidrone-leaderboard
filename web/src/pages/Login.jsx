import { useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { api, DEMO } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorBox } from '../components/ui.jsx';
import { Captcha, CAPTCHA_SITE_KEY } from '../components/Captcha.jsx';

const DiscordLogo = () => (
  <svg width="22" height="22" viewBox="0 0 127 96" fill="currentColor" aria-hidden="true"><path d="M107.7 8.1A105 105 0 0 0 81.5 0a72 72 0 0 0-3.4 6.9 97.7 97.7 0 0 0-29.1 0A72 72 0 0 0 45.6 0a105.9 105.9 0 0 0-26.3 8.1C2.8 32.7-1.7 56.6.5 80.2a105.7 105.7 0 0 0 32.2 16.2 77.7 77.7 0 0 0 6.9-11.1 68.4 68.4 0 0 1-10.9-5.2l2.7-2.1a75.6 75.6 0 0 0 64.3 0l2.7 2.1a68.7 68.7 0 0 1-10.9 5.2 77 77 0 0 0 6.9 11.1 105.3 105.3 0 0 0 32.2-16.2c2.6-27.3-4.5-51-18.9-72.1ZM42.5 65.7c-6.3 0-11.4-5.7-11.4-12.8s5-12.8 11.4-12.8 11.5 5.8 11.4 12.8-5 12.8-11.4 12.8Zm42 0c-6.3 0-11.4-5.7-11.4-12.8s5-12.8 11.4-12.8 11.5 5.8 11.4 12.8-5 12.8-11.4 12.8Z" /></svg>
);

/** Same rules as the Supabase password settings in the README. */
export function passwordProblem(pw) {
  if (pw.length < 10) return 'Use at least 10 characters.';
  if (pw.length > 72) return 'Use at most 72 characters.';
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/[0-9]/.test(pw)) return 'Mix lower case, upper case and a number.';
  return null;
}
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 254;

export default function Login() {
  const auth = useAuth();
  const [error, setError] = useState(null);
  if (auth.signedIn) return <Navigate to="/me" replace />;
  const go = (as) => api.signIn(as).catch(setError);
  return (
    <div className="card glow gate">
      <div className="rings" />
      <div className="kicker">Pilot check-in</div>
      <h1>Log in</h1>
      <p className="muted">Everything on the site is open to read. Logging in lets you sign up for races, join a team and, with the right role, run races. New members wait for an admin to approve them.</p>
      <ErrorBox error={error} />
      <div style={{ display: 'grid', gap: 12, marginTop: 18 }}>
        <button className="btn discord" onClick={() => go('admin')}><DiscordLogo /> {DEMO ? 'Demo: log in as the admin' : 'Continue with Discord'}</button>
        {DEMO && <button className="btn ghost" onClick={() => go('race')}>Demo: log in as a race manager</button>}
        {DEMO && <button className="btn ghost" onClick={() => go('manager')}>Demo: log in as a team manager</button>}
        {DEMO && <button className="btn ghost" onClick={() => go('pending')}>Demo: log in as a new pilot (pending)</button>}
      </div>
      {!DEMO && (CAPTCHA_SITE_KEY ? <EmailLogin /> : <p className="dim small" style={{ marginTop: 18 }}>Email login is coming soon.</p>)}
    </div>
  );
}

function EmailLogin() {
  const [mode, setMode] = useState(null); // null | 'in' | 'up' | 'reset'
  const [form, setForm] = useState({ email: '', password: '', password2: '', name: '', website: '' });
  const [token, setToken] = useState(null);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);
  const captcha = useRef(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  if (!mode) return <button className="btn ghost" style={{ marginTop: 12, width: '100%' }} onClick={() => setMode('in')}>Use email and password</button>;
  const submit = async (e) => {
    e.preventDefault(); setError(null);
    const email = form.email.trim().toLowerCase();
    if (form.website) return setDone('Thanks!'); // honeypot: only bots fill the hidden field
    if (!emailOk(email)) return setError('Enter a valid email address.');
    if (mode === 'up') {
      if (!form.name.trim()) return setError('Choose a pilot name.');
      const bad = passwordProblem(form.password); if (bad) return setError(bad);
      if (form.password !== form.password2) return setError("The passwords don't match.");
    }
    if (mode !== 'reset' && !form.password) return setError('Enter your password.');
    if (!token) return setError('Please complete the human check first.');
    setBusy(true);
    try {
      if (mode === 'in') await api.signInEmail({ email, password: form.password, captchaToken: token });
      if (mode === 'up') {
        await api.signUpEmail({ email, password: form.password, displayName: form.name.trim().slice(0, 40), captchaToken: token });
        setDone('Check your inbox and confirm your email address. After that an admin approves your account, and you can log in.');
      }
      if (mode === 'reset') {
        await api.resetPassword({ email, captchaToken: token });
        setDone('If that address has an account, a reset link is on its way. Open it in this browser.');
      }
    } catch (err) {
      // Same answer for unknown email and wrong password: don't reveal who has an account.
      setError(/invalid login credentials/i.test(err.message) ? 'Wrong email or password.' : /email not confirmed/i.test(err.message) ? 'Confirm your email address first: open the link we emailed you.' : err.message);
    } finally { setBusy(false); captcha.current?.reset(); }
  };
  const tab = (m, label) => <button type="button" role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setError(null); setDone(null); }}>{label}</button>;
  return (
    <form onSubmit={submit} style={{ marginTop: 18 }} autoComplete="on">
      <div className="tabs" role="tablist" style={{ margin: '0 0 14px' }}>{tab('in', 'Log in')}{tab('up', 'Create account')}{tab('reset', 'Forgot password')}</div>
      {done ? <div className="notice">{done}</div> : (
        <div style={{ display: 'grid', gap: 12 }}>
          {mode === 'up' && <label className="field">Pilot name<input value={form.name} maxLength={40} onChange={set('name')} autoComplete="nickname" /></label>}
          <label className="field">Email<input type="email" value={form.email} maxLength={254} onChange={set('email')} autoComplete="email" /></label>
          {mode !== 'reset' && <label className="field">Password<input type="password" value={form.password} maxLength={72} onChange={set('password')} autoComplete={mode === 'up' ? 'new-password' : 'current-password'} />{mode === 'up' && <span className="hint">At least 10 characters with lower case, upper case and a number.</span>}</label>}
          {mode === 'up' && <label className="field">Repeat password<input type="password" value={form.password2} maxLength={72} onChange={set('password2')} autoComplete="new-password" /></label>}
          <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={form.website} onChange={set('website')} name="website" />
          <Captcha ref={captcha} onToken={setToken} onError={setError} />
          <ErrorBox error={error} />
          <button className="btn" disabled={busy}>{busy ? 'Please wait…' : mode === 'in' ? 'Log in' : mode === 'up' ? 'Create account' : 'Send reset link'}</button>
        </div>
      )}
    </form>
  );
}

/** Shown after opening a "reset password" email link. */
export function NewPassword() {
  const [pw, setPw] = useState({ a: '', b: '' });
  const [error, setError] = useState(null);
  const save = async (e) => {
    e.preventDefault(); setError(null);
    const bad = passwordProblem(pw.a); if (bad) return setError(bad);
    if (pw.a !== pw.b) return setError("The passwords don't match.");
    try { await api.setNewPassword(pw.a); } catch (err) { setError(err); }
  };
  return (
    <div className="modal-bg"><form className="modal" role="dialog" onSubmit={save} aria-label="Set a new password">
      <h3>Set a new password</h3>
      <div style={{ display: 'grid', gap: 12 }}>
        <label className="field">New password<input type="password" value={pw.a} maxLength={72} onChange={(e) => setPw({ ...pw, a: e.target.value })} autoComplete="new-password" /><span className="hint">At least 10 characters with lower case, upper case and a number.</span></label>
        <label className="field">Repeat it<input type="password" value={pw.b} maxLength={72} onChange={(e) => setPw({ ...pw, b: e.target.value })} autoComplete="new-password" /></label>
        <ErrorBox error={error} />
        <button className="btn">Save password</button>
      </div>
    </form></div>
  );
}
