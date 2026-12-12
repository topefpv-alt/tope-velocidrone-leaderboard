// Post queued results (new PBs, records, first times) to a Discord channel webhook.
import { countryFlag, formatDelta, formatTime, loadDotEnv } from './util.js';
import { createStore } from './store.js';

/** Pilot names come from VelociDrone: show them literally, never as Discord formatting or mentions. */
export const md = (s) => String(s ?? '').replace(/[\\*_~`|>#\[\]()@<:-]/g, '\\$&');

const MAX_PER_RUN = 25; // more than this in one run gets summarised
const COLORS = { record: 0xf5b301, pb: 0x2ecc71, new: 0x3498db };

export function eventToEmbed(e, siteUrl) {
  const flag = countryFlag(e.country);
  const pilot = `${flag ? flag + ' ' : ''}**${md(e.pilot)}**`;
  let title, description;
  if (e.record) {
    title = `🏆 New track record on ${md(e.trackName)}`;
    description = e.prevRecord
      ? `${pilot} took the record with **${formatTime(e.time)}**, ${formatDelta(e.time - e.prevRecord.time)}s on ${md(e.prevRecord.pilot)}'s ${formatTime(e.prevRecord.time)}.`
      : `${pilot} set the record with **${formatTime(e.time)}**.`;
  } else if (e.type === 'pb') {
    title = `⚡ New PB on ${md(e.trackName)}`;
    description = `${pilot} ran **${formatTime(e.time)}** (${formatDelta(e.time - e.prevTime)}s), ${e.prevRank === e.rank ? `holding #${e.rank}` : `climbing from #${e.prevRank} to #${e.rank}`}.`;
  } else {
    title = `🛫 First time on ${md(e.trackName)}`;
    description = `${pilot} posted **${formatTime(e.time)}**, good for #${e.rank}.`;
  }
  const embed = {
    title,
    description,
    color: e.record ? COLORS.record : COLORS[e.type],
    timestamp: e.at,
    fields: e.model ? [{ name: 'Quad', value: md(e.model), inline: true }] : [],
    footer: { text: e.scenery ? `${e.scenery} · ${e.trackName}` : e.trackName },
  };
  if (siteUrl) embed.url = `${siteUrl.replace(/\/+$/, '')}/#/tracks/${e.trackId}`;
  return embed;
}

async function postWebhook(url, payload, fetchImpl) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetchImpl(`${url}${url.includes('?') ? '&' : '?'}wait=true`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.status === 429) {
      const body = await res.json().catch(() => ({}));
      await new Promise((r) => setTimeout(r, Math.ceil((body.retry_after ?? 1) * 1000)));
      continue;
    }
    if (!res.ok) throw new Error(`Discord webhook: HTTP ${res.status} ${await res.text().catch(() => '')}`);
    return;
  }
  throw new Error('Discord webhook: rate limited too many times');
}

export async function runNotify({ env = process.env, store = createStore(env), fetchImpl = fetch, log = console.log } = {}) {
  const queue = (await store.get('notify-queue', [])) || [];
  if (!queue.length) { log('Nothing new to post.'); return 0; }
  const url = env.DISCORD_WEBHOOK_URL;
  if (!url) { log(`${queue.length} results queued; set DISCORD_WEBHOOK_URL to post them.`); return 0; }

  const siteUrl = env.SITE_URL || '';
  const important = [...queue].sort((a, b) => Number(b.record) - Number(a.record) || String(a.seenAt).localeCompare(String(b.seenAt)));
  const toPost = important.slice(0, MAX_PER_RUN);
  const embeds = toPost.map((e) => eventToEmbed(e, siteUrl));
  const username = env.DISCORD_USERNAME || 'VelociDrone Leaderboard';

  for (let i = 0; i < embeds.length; i += 10) {
    await postWebhook(url, { username, embeds: embeds.slice(i, i + 10), allowed_mentions: { parse: [] } }, fetchImpl);
  }
  const skipped = queue.length - toPost.length;
  if (skipped > 0) {
    await postWebhook(url, { username, content: `…and ${skipped} more new results. ${siteUrl ? `See ${siteUrl}` : ''}`.trim(), allowed_mentions: { parse: [] } }, fetchImpl);
  }
  await store.setMany({ 'notify-queue': [] });
  log(`Posted ${toPost.length} results to Discord${skipped > 0 ? ` (${skipped} summarised)` : ''}.`);
  return toPost.length;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  loadDotEnv();
  runNotify().catch((e) => { console.error(e.message); process.exit(1); });
}
