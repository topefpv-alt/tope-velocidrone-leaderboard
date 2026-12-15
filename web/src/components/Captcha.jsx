import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

// Cloudflare Turnstile: the human check Supabase verifies on every email sign-up,
// login and password reset (Supabase → Authentication → Attack Protection).
export const CAPTCHA_SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY || '').trim();
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading = null;
function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = SCRIPT; s.async = true; s.defer = true;
      s.onload = () => resolve(window.turnstile);
      s.onerror = () => { loading = null; reject(new Error('The human check could not load. Check your connection or ad blocker.')); };
      document.head.appendChild(s);
    });
  }
  return loading;
}

/** Renders the check; calls onToken(token | null). Tokens are single-use: call reset() after each attempt. */
export const Captcha = forwardRef(function Captcha({ onToken, onError }, ref) {
  const box = useRef(null);
  const widget = useRef(null);
  useImperativeHandle(ref, () => ({ reset() { onToken(null); if (widget.current != null) window.turnstile?.reset(widget.current); } }));
  useEffect(() => {
    let gone = false;
    loadTurnstile().then((ts) => {
      if (gone || !box.current) return;
      widget.current = ts.render(box.current, {
        sitekey: CAPTCHA_SITE_KEY,
        theme: 'dark',
        callback: (t) => onToken(t),
        'expired-callback': () => onToken(null),
        'error-callback': () => { onToken(null); onError?.('The human check failed. Please try again.'); },
      });
    }, (e) => onError?.(e.message));
    return () => { gone = true; if (widget.current != null) window.turnstile?.remove(widget.current); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={box} className="captcha" />;
});
