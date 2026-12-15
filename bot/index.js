// Interactive Discord bot: /leaderboard, /pilot, /recent, /records.
// It reads the public leaderboard data from Supabase, so it never calls VelociDrone itself.
// Env: DISCORD_BOT_TOKEN, DISCORD_CLIENT_ID, SUPABASE_URL, SUPABASE_ANON_KEY, SITE_URL,
// optional DISCORD_GUILD_ID (instant command updates, and the bot answers only in that server
// and leaves any other server it is added to).
// Safety: the bot only reads public data with the public key, needs no privileged intents,
// works only inside servers (no DMs, no user installs), never pings anyone, and rate-limits each user.
import {
  ApplicationIntegrationType, Client, EmbedBuilder, Events, GatewayIntentBits, InteractionContextType, MessageFlags, REST, Routes, SlashCommandBuilder,
} from 'discord.js';

const { DISCORD_BOT_TOKEN, DISCORD_CLIENT_ID, DISCORD_GUILD_ID, SUPABASE_URL, SUPABASE_ANON_KEY } = process.env;
const SITE_URL = (process.env.SITE_URL || '').replace(/\/+$/, '');
for (const [k, v] of Object.entries({ DISCORD_BOT_TOKEN, DISCORD_CLIENT_ID, SUPABASE_URL, SUPABASE_ANON_KEY, SITE_URL })) {
  if (!v) { console.error(`Missing ${k}. See README.md, "Discord bot".`); process.exit(1); }
}

// ---------- data, cached for two minutes ----------
const cache = new Map();
// Keys in the site_data table: meta, history, pilots, track:<id>
async function getJson(key) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 120_000) return hit.value;
  const base = SUPABASE_URL.trim().replace(/\/+$/, '').replace(/\/(rest|auth|storage)\/v1$/, '');
  const url = `${base}/rest/v1/site_data?key=eq.${encodeURIComponent(key)}&select=value`;
  const k = SUPABASE_ANON_KEY.trim();
  // New publishable keys (sb_...) go on the apikey header only; legacy JWT keys on both.
  const res = await fetch(url, { headers: k.startsWith('sb_') ? { apikey: k } : { apikey: k, Authorization: `Bearer ${k}` } });
  if (!res.ok) throw new Error(`Couldn't load ${key} (HTTP ${res.status})`);
  const rows = await res.json();
  if (!rows.length) throw new Error(`No ${key} data yet`);
  cache.set(key, { at: Date.now(), value: rows[0].value });
  return rows[0].value;
}

const fmt = (s) => (s < 60 ? s.toFixed(3) : `${Math.floor(s / 60)}:${(s % 60).toFixed(3).padStart(6, '0')}`);
const delta = (s) => (s >= 0 ? '+' : '−') + Math.abs(s).toFixed(3);
const flag = (c) => (c && /^[A-Za-z]{2}$/.test(c) ? String.fromCodePoint(...c.toUpperCase().split('').map((x) => 0x1f1e6 + x.charCodeAt(0) - 65)) + ' ' : '');
const ts = (iso) => (iso ? `<t:${Math.floor(Date.parse(iso) / 1000)}:R>` : '');
const GOLD = 0xf5b301;
const BRAND = { name: 'Failsafe Racing League' };
// Names come from VelociDrone and members: show them literally, never as Discord formatting or mentions.
const md = (s) => String(s ?? '').replace(/[\\*_~`|>#\[\]()@<:-]/g, '\\$&');
// Discord rejects embed descriptions over 4096 characters.
const clip = (s, n = 4000) => (s.length > n ? s.slice(0, n) + '\n…' : s);

// ---------- per-user rate limit: at most 5 commands in 30 seconds ----------
const LIMIT = 5;
const WINDOW_MS = 30_000;
const recent = new Map();
function rateLimited(userId) {
  const now = Date.now();
  const hits = (recent.get(userId) || []).filter((t) => now - t < WINDOW_MS);
  if (hits.length >= LIMIT) { recent.set(userId, hits); return true; }
  hits.push(now);
  recent.set(userId, hits);
  return false;
}
setInterval(() => {
  const now = Date.now();
  for (const [id, hits] of recent) if (hits.every((t) => now - t >= WINDOW_MS)) recent.delete(id);
}, 60_000).unref();

function findTrack(meta, q) {
  const s = String(q).toLowerCase();
  return meta.tracks.find((t) => String(t.id) === s) || meta.tracks.find((t) => t.name.toLowerCase() === s) || meta.tracks.find((t) => t.name.toLowerCase().includes(s));
}

// ---------- commands ----------
const commands = [
  new SlashCommandBuilder().setName('leaderboard').setDescription('Top times on a track')
    .addStringOption((o) => o.setName('track').setDescription('Track name').setRequired(true).setAutocomplete(true))
    .addIntegerOption((o) => o.setName('count').setDescription('How many rows (default 10)').setMinValue(3).setMaxValue(25)),
  new SlashCommandBuilder().setName('pilot').setDescription("A pilot's ranks across all tracks")
    .addStringOption((o) => o.setName('name').setDescription('Pilot name').setRequired(true).setAutocomplete(true)),
  new SlashCommandBuilder().setName('recent').setDescription('Latest personal bests and records'),
  new SlashCommandBuilder().setName('records').setDescription('Current record on every track'),
].map((c) => c
  // Server installs only, usable only inside servers: no DMs, no group chats.
  .setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
  .setContexts(InteractionContextType.Guild)
  .toJSON());

const handlers = {
  async leaderboard(i) {
    const meta = await getJson('meta');
    const track = findTrack(meta, i.options.getString('track', true));
    if (!track) return i.editReply('No track by that name. Start typing and pick one from the list.');
    const { rows } = await getJson(`track:${track.id}`);
    const n = i.options.getInteger('count') ?? 10;
    const lines = rows.slice(0, n).map((r) => `\`${String(r.rank).padStart(2)}\` ${flag(r.country)}**${md(r.pilot)}** \`${fmt(r.time)}\`${r.rank > 1 ? ` ${delta(r.time - rows[0].time)}` : ''}`);
    return i.editReply({ embeds: [new EmbedBuilder().setColor(GOLD).setAuthor(BRAND).setTitle(track.name).setURL(`${SITE_URL}/#/tracks/${track.id}`)
      .setDescription(clip(lines.join('\n')) || 'No times yet.').setFooter({ text: `${rows.length} pilots${track.scenery ? ' · ' + track.scenery : ''}` })] });
  },
  async pilot(i) {
    const q = i.options.getString('name', true).toLowerCase().slice(0, 100);
    const pilots = await getJson('pilots');
    const p = pilots.find((x) => x.name.toLowerCase() === q) || pilots.find((x) => x.name.toLowerCase().includes(q));
    if (!p) return i.editReply('No pilot by that name on the tracked leaderboards.');
    const lines = p.tracks.sort((a, b) => a.rank - b.rank).map((t) => `**#${t.rank}**/${t.entries} ${md(t.trackName)} \`${fmt(t.time)}\``);
    return i.editReply({ embeds: [new EmbedBuilder().setColor(GOLD).setAuthor(BRAND).setTitle(`${flag(p.country)}${p.name}`.slice(0, 256)).setURL(`${SITE_URL}/#/pilots/${p.slug}`)
      .setDescription(clip(lines.join('\n')) || 'No ranked tracks.').addFields(
        { name: 'Overall', value: `#${p.overallRank}`, inline: true },
        { name: 'Score', value: String(p.score), inline: true },
        { name: 'Records', value: String(p.wins), inline: true })] });
  },
  async recent(i) {
    const history = await getJson('history');
    const lines = history.slice(0, 10).map((e) => {
      const tag = e.record ? '🏆' : e.type === 'pb' ? '⚡' : '🛫';
      const extra = e.type === 'pb' ? ` (${delta(e.time - e.prevTime)}, #${e.rank})` : ` (#${e.rank})`;
      return `${tag} ${flag(e.country)}**${md(e.pilot)}** ${md(e.trackName)} \`${fmt(e.time)}\`${extra} ${ts(e.seenAt)}`;
    });
    return i.editReply({ embeds: [new EmbedBuilder().setColor(GOLD).setAuthor(BRAND).setTitle('Latest results').setURL(`${SITE_URL}/#/history`).setDescription(clip(lines.join('\n')) || 'Nothing new yet.')] });
  },
  async records(i) {
    const meta = await getJson('meta');
    const lines = meta.tracks.map((t) => (t.record ? `**${md(t.name)}** \`${fmt(t.record.time)}\` ${flag(t.record.country)}${md(t.record.pilot)}` : `**${md(t.name)}** no times yet`));
    return i.editReply({ embeds: [new EmbedBuilder().setColor(GOLD).setAuthor(BRAND).setTitle('Track records').setURL(SITE_URL).setDescription(clip(lines.join('\n')) || 'No tracks yet.')] });
  },
};

async function autocomplete(i) {
  const focused = i.options.getFocused(true);
  const q = String(focused.value).toLowerCase().slice(0, 100);
  let names = [];
  if (focused.name === 'track') names = (await getJson('meta')).tracks.map((t) => ({ name: t.name, value: String(t.id) }));
  if (focused.name === 'name') names = (await getJson('pilots')).map((p) => ({ name: p.name, value: p.name }));
  await i.respond(names.filter((n) => n.name.toLowerCase().includes(q)).slice(0, 25).map((n) => ({ ...n, name: n.name.slice(0, 100) })));
}

// ---------- start ----------
const rest = new REST().setToken(DISCORD_BOT_TOKEN);
await rest.put(DISCORD_GUILD_ID ? Routes.applicationGuildCommands(DISCORD_CLIENT_ID, DISCORD_GUILD_ID) : Routes.applicationCommands(DISCORD_CLIENT_ID), { body: commands });
console.log(`Registered ${commands.length} slash commands${DISCORD_GUILD_ID ? ' in one server' : ' globally'}.`);

// allowedMentions: never ping anyone, whatever a name contains.
const client = new Client({ intents: [GatewayIntentBits.Guilds], allowedMentions: { parse: [] } });
// With DISCORD_GUILD_ID set, the bot belongs to the league server only.
const allowedGuild = (id) => !DISCORD_GUILD_ID || id === DISCORD_GUILD_ID;
client.on(Events.GuildCreate, (g) => {
  if (!allowedGuild(g.id)) { console.log(`Leaving server ${g.id}: not the league server.`); g.leave().catch(() => {}); }
});
client.on(Events.InteractionCreate, async (i) => {
  try {
    if (!i.inGuild() || !allowedGuild(i.guildId)) return;
    if (i.isAutocomplete()) return await autocomplete(i);
    if (!i.isChatInputCommand() || !handlers[i.commandName]) return;
    if (rateLimited(i.user.id)) {
      return await i.reply({ content: 'Slow down a little: try again in half a minute.', flags: MessageFlags.Ephemeral });
    }
    await i.deferReply();
    await handlers[i.commandName](i);
  } catch (err) {
    console.error(err);
    const msg = 'Something went wrong loading the leaderboard. Try again in a minute.';
    if (i.deferred || i.replied) await i.editReply(msg).catch(() => {});
  }
});
client.once(Events.ClientReady, (c) => {
  console.log(`Logged in as ${c.user.tag}`);
  for (const g of c.guilds.cache.values()) if (!allowedGuild(g.id)) g.leave().catch(() => {});
  c.user.setActivity('Failsafe Racing League');
});
client.login(DISCORD_BOT_TOKEN);
