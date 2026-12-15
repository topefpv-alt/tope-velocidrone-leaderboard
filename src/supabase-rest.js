// Supabase REST helpers for the GitHub Actions jobs.

/** Accept the project URL however it was pasted: "https://x.supabase.co", ".../", ".../rest/v1/". */
export function projectUrl(url) {
  return String(url || '').trim().replace(/\/+$/, '').replace(/\/(rest|auth|storage)\/v1$/, '').replace(/\/+$/, '');
}

/**
 * New keys (sb_publishable_…, sb_secret_…) go only on the apikey header; Supabase
 * rejects them as a Bearer token because they are not JWTs. Legacy JWT keys go on both.
 */
export function restHeaders(key) {
  const k = String(key || '').trim();
  return k.startsWith('sb_') ? { apikey: k } : { apikey: k, Authorization: `Bearer ${k}` };
}
