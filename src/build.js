// Build the static site from data/ into dist/.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, DIST_DIR, ROOT, countryFlag, escapeHtml as h, formatDelta, formatTime, loadConfig, loadDotEnv, readJson, slugify, writeJson } from './util.js';
import { pilotKey } from './leaderboard.js';

export function runBuild({ config = loadConfig(), dataDir = DATA_DIR, distDir = DIST_DIR, log = console.log } = {}) {
  const meta = readJson(path.join(dataDir, 'meta.json'), null);
  if (!meta) throw new Error('No data yet. Run "npm run update" first.');
  const history = readJson(path.join(dataDir, 'history.json'), []);
  const boards = meta.tracks.map((t) => ({ track: t, rows: readJson(path.join(dataDir, 'leaderboards', `${t.id}.json`), { rows: [] }).rows }));

  // ----- pilots -----
  const pilots = new Map();
  for (const { track, rows } of boards) {
    const record = rows[0]?.time;
    for (const r of rows) {
      const k = pilotKey(r);
      if (!pilots.has(k)) pilots.set(k, { key: k, name: r.pilot, country: r.country, userId: r.userId, results: [], score: 0, wins: 0 });
      const p = pilots.get(k);
      p.name = r.pilot;
      p.country = r.country || p.country;
      p.results.push({ track, rank: r.rank, time: r.time, gap: r.time - record, entries: rows.length, model: r.model, setAt: r.setAt });
      p.score += Math.round((1000 * record) / r.time);
      if (r.rank === 1) p.wins++;
    }
  }
  const usedSlugs = new Set();
  const pilotList = [...pilots.values()].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  pilotList.forEach((p, i) => {
    let slug = slugify(p.name);
    if (usedSlugs.has(slug)) slug = `${slug}-${p.userId ?? i}`;
    usedSlugs.add(slug);
    p.slug = slug;
    p.overallRank = i + 1;
  });
  const slugFor = (e) => pilots.get(pilotKey(e))?.slug;

  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(distDir, 'tracks'), { recursive: true });
  fs.mkdirSync(path.join(distDir, 'pilots'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'src', 'site', 'style.css'), path.join(distDir, 'style.css'));
  fs.copyFileSync(path.join(ROOT, 'src', 'site', 'app.js'), path.join(distDir, 'app.js'));
  fs.writeFileSync(path.join(distDir, '.nojekyll'), '');

  const ctx = { config, meta, slugFor };
  const write = (rel, html) => fs.writeFileSync(path.join(distDir, rel), html);

  write('index.html', page(ctx, '', 'home', config.siteTitle, homeBody(ctx, boards, pilotList, history)));
  write('pilots.html', page(ctx, '', 'pilots', 'Pilot rankings', pilotsBody(ctx, pilotList)));
  write('activity.html', page(ctx, '', 'activity', 'Race history', activityBody(ctx, history.slice(0, 500), '')));
  for (const b of boards) {
    const events = history.filter((e) => e.trackId === b.track.id);
    write(`tracks/${b.track.id}.html`, page(ctx, '../', 'tracks', b.track.name, trackBody(ctx, b, events)));
  }
  for (const p of pilotList) {
    const events = history.filter((e) => pilotKey(e) === p.key);
    write(`pilots/${p.slug}.html`, page(ctx, '../', 'pilots', p.name, pilotBody(ctx, p, events)));
  }

  // JSON for the Discord bot and anyone else who wants it.
  writeJson(path.join(distDir, 'data', 'meta.json'), meta);
  writeJson(path.join(distDir, 'data', 'history.json'), history.slice(0, 500));
  writeJson(path.join(distDir, 'data', 'pilots.json'), pilotList.map(({ results, key, ...p }) => ({ ...p, tracks: results.map((r) => ({ trackId: r.track.id, trackName: r.track.name, rank: r.rank, time: r.time, entries: r.entries })) })));
  for (const b of boards) writeJson(path.join(distDir, 'data', 'tracks', `${b.track.id}.json`), { track: b.track, rows: b.rows });

  log(`Built ${boards.length} track pages and ${pilotList.length} pilot pages into ${path.relative(process.cwd(), distDir) || distDir}.`);
  return { tracks: boards.length, pilots: pilotList.length };
}

// ---------- layout ----------

function page({ config, meta }, base, active, title, body) {
  const nav = [['home', 'index.html', 'Tracks'], ['pilots', 'pilots.html', 'Pilots'], ['activity', 'activity.html', 'History']]
    .map(([k, href, label]) => `<a href="${base}${href}"${k === active ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  const demo = meta.source === 'mock'
    ? `<div class="demo">Demo data. Real VelociDrone times appear here once the API token is set up.</div>` : '';
  const fullTitle = title === config.siteTitle ? title : `${title} · ${config.siteTitle}`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${h(fullTitle)}</title>
<meta name="description" content="${h(config.siteDescription || '')}">
<link rel="stylesheet" href="${base}style.css">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Ccircle cx='16' cy='16' r='14' fill='%23f5b301'/%3E%3C/svg%3E">
</head>
<body>
${demo}
<header class="top"><div class="wrap">
  <a class="brand" href="${base}index.html"><span class="dot"></span><span class="brand-text">${h(config.siteTitle)}</span></a>
  <nav>${nav}</nav>
</div></header>
<main class="wrap">
${body}
</main>
<footer class="wrap foot">
  <span>${h(config.raceModeLabel || '')} · sim ${h(config.simVersion || '')}</span>
  <span>Updated <time data-rel datetime="${h(meta.updatedAt)}">${h(meta.updatedAt)}</time></span>
  <span>Not affiliated with VelociDrone or Bat Cave Games.</span>
</footer>
<script src="${base}app.js" defer></script>
</body>
</html>
`;
}

const flag = (c) => (countryFlag(c) ? `<span class="flag" title="${h(c)}">${countryFlag(c)}</span>` : '');
const when = (iso) => (iso ? `<time data-rel datetime="${h(iso)}">${h(iso.slice(0, 10))}</time>` : '');
const pilotLink = (ctx, base, e, name = e.pilot) => {
  const slug = ctx.slugFor(e);
  return slug ? `<a href="${base}pilots/${slug}.html">${h(name)}</a>` : h(name);
};

function eventItem(ctx, base, e, showTrack = true) {
  const kind = e.record ? 'record' : e.type;
  const badge = { record: 'Record', pb: 'PB', new: 'First run' }[kind];
  const where = showTrack ? ` on <a href="${base}tracks/${e.trackId}.html">${h(e.trackName)}</a>` : '';
  let detail;
  if (e.record && e.prevRecord) detail = `${formatDelta(e.time - e.prevRecord.time)} on ${h(e.prevRecord.pilot)}`;
  else if (e.type === 'pb') detail = `${formatDelta(e.time - e.prevTime)}, ${e.prevRank === e.rank ? `held #${e.rank}` : `#${e.prevRank} → #${e.rank}`}`;
  else detail = `#${e.rank}`;
  return `<li class="ev ev-${kind}"><span class="badge">${badge}</span>
  <span class="ev-main">${flag(e.country)} ${pilotLink(ctx, base, e)}${where}: <strong class="mono">${formatTime(e.time)}</strong> <span class="muted">${detail}</span></span>
  <span class="ev-when">${when(e.seenAt || e.at)}</span></li>`;
}

// ---------- pages ----------

function homeBody(ctx, boards, pilotList, history) {
  const results = boards.reduce((n, b) => n + b.rows.length, 0);
  const records = history.filter((e) => e.record).length;
  const cards = boards.map(({ track, rows }) => {
    const rec = rows[0];
    return `<a class="card track-card" href="tracks/${track.id}.html">
  <div class="card-kicker">${h(track.scenery || '')}</div>
  <div class="card-title">${h(track.name)}</div>
  ${rec ? `<div class="rec"><span class="mono big">${formatTime(rec.time)}</span><span>${flag(rec.country)} ${h(rec.pilot)}</span></div>` : '<div class="muted">No times yet</div>'}
  <div class="card-foot"><span>${rows.length} pilots</span>${track.lastChange ? `<span>Active ${when(track.lastChange)}</span>` : ''}</div>
</a>`;
  }).join('\n');
  const top = pilotList.slice(0, 10).map((p) => `<li><span class="rank">${p.overallRank}</span>${flag(p.country)} <a href="pilots/${p.slug}.html">${h(p.name)}</a><span class="mono muted right">${p.score}</span></li>`).join('');
  return `
<section class="hero">
  <h1>${h(ctx.config.siteTitle)}</h1>
  <p class="lead">${h(ctx.config.siteDescription || '')}</p>
  <div class="stats">
    <div class="stat"><div class="stat-v">${boards.length}</div><div class="stat-l">Tracks</div></div>
    <div class="stat"><div class="stat-v">${pilotList.length}</div><div class="stat-l">Pilots</div></div>
    <div class="stat"><div class="stat-v">${results}</div><div class="stat-l">Lap times</div></div>
    <div class="stat"><div class="stat-v">${records}</div><div class="stat-l">Records broken</div></div>
  </div>
</section>
<section><h2>Tracks</h2><div class="grid">${cards}</div></section>
<div class="cols">
  <section><h2>Latest results <a class="more" href="activity.html">All history</a></h2>
    ${history.length ? `<ul class="feed">${history.slice(0, 15).map((e) => eventItem(ctx, '', e)).join('')}</ul>` : '<p class="muted">No new results since tracking started. New PBs show up here after the next update.</p>'}
  </section>
  <section><h2>Top pilots <a class="more" href="pilots.html">All pilots</a></h2>
    <ol class="toplist">${top}</ol>
    <p class="muted small">Score adds up 1000 × record ÷ your time on every track.</p>
  </section>
</div>`;
}

function trackBody(ctx, { track, rows }, events) {
  const record = rows[0]?.time;
  const body = rows.map((r) => `<tr>
  <td class="rank">${r.rank}</td>
  <td>${flag(r.country)} ${pilotLink(ctx, '../', r)}</td>
  <td class="mono">${formatTime(r.time)}</td>
  <td class="mono muted">${r.rank === 1 ? '' : formatDelta(r.time - record)}</td>
  <td class="hide-sm">${h(r.model || '')}</td>
  <td class="hide-sm muted">${when(r.setAt)}</td>
</tr>`).join('\n');
  const progression = events.filter((e) => e.record).slice(0, 30);
  return `
<p class="crumbs"><a href="../index.html">Tracks</a> / ${h(track.scenery || '')}</p>
<h1>${h(track.name)}</h1>
<p class="muted">${rows.length} pilots · ${h(ctx.config.raceModeLabel || '')}${track.lastChange ? ` · last new time ${when(track.lastChange)}` : ''}</p>
<div class="cols wide-left">
  <section>
    <input class="filter" type="search" placeholder="Find a pilot" data-filter="#board" aria-label="Find a pilot">
    <div class="table-wrap"><table id="board">
      <thead><tr><th>#</th><th>Pilot</th><th>Time</th><th>Gap</th><th class="hide-sm">Quad</th><th class="hide-sm">Set</th></tr></thead>
      <tbody>${body}</tbody>
    </table></div>
  </section>
  <aside>
    <h2>Record progression</h2>
    ${progression.length ? `<ul class="feed">${progression.map((e) => eventItem(ctx, '../', e, false)).join('')}</ul>` : '<p class="muted">The record hasn\'t changed since tracking started.</p>'}
    <h2>Recent results</h2>
    ${events.length ? `<ul class="feed">${events.slice(0, 20).map((e) => eventItem(ctx, '../', e, false)).join('')}</ul>` : '<p class="muted">No new results yet.</p>'}
  </aside>
</div>`;
}

function pilotsBody(ctx, pilotList) {
  const rows = pilotList.map((p) => `<tr><td class="rank">${p.overallRank}</td><td>${flag(p.country)} <a href="pilots/${p.slug}.html">${h(p.name)}</a></td><td class="mono">${p.score}</td><td>${p.results.length}</td><td>${p.wins || ''}</td></tr>`).join('\n');
  return `<h1>Pilot rankings</h1>
<p class="muted">Score adds up 1000 × record ÷ your time on every track, so flying more tracks and flying them faster both count.</p>
<input class="filter" type="search" placeholder="Find a pilot" data-filter="#pilots" aria-label="Find a pilot">
<div class="table-wrap"><table id="pilots"><thead><tr><th>#</th><th>Pilot</th><th>Score</th><th>Tracks</th><th>Records</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function pilotBody(ctx, p, events) {
  const rows = p.results.sort((a, b) => a.rank - b.rank).map((r) => `<tr>
  <td><a href="../tracks/${r.track.id}.html">${h(r.track.name)}</a></td>
  <td class="rank">${r.rank}<span class="muted"> / ${r.entries}</span></td>
  <td class="mono">${formatTime(r.time)}</td>
  <td class="mono muted">${r.rank === 1 ? '' : formatDelta(r.gap)}</td>
  <td class="hide-sm">${h(r.model || '')}</td>
  <td class="hide-sm muted">${when(r.setAt)}</td></tr>`).join('\n');
  return `<p class="crumbs"><a href="../pilots.html">Pilots</a></p>
<h1>${flag(p.country)} ${h(p.name)}</h1>
<div class="stats">
  <div class="stat"><div class="stat-v">#${p.overallRank}</div><div class="stat-l">Overall</div></div>
  <div class="stat"><div class="stat-v">${p.score}</div><div class="stat-l">Score</div></div>
  <div class="stat"><div class="stat-v">${p.results.length}</div><div class="stat-l">Tracks</div></div>
  <div class="stat"><div class="stat-v">${p.wins}</div><div class="stat-l">Records held</div></div>
</div>
<div class="cols wide-left">
  <section><h2>Tracks</h2><div class="table-wrap"><table>
    <thead><tr><th>Track</th><th>Rank</th><th>Time</th><th>Gap</th><th class="hide-sm">Quad</th><th class="hide-sm">Set</th></tr></thead>
    <tbody>${rows}</tbody></table></div></section>
  <aside><h2>History</h2>${events.length ? `<ul class="feed">${events.slice(0, 50).map((e) => eventItem(ctx, '../', e)).join('')}</ul>` : '<p class="muted">No new results since tracking started.</p>'}</aside>
</div>`;
}

function activityBody(ctx, events) {
  return `<h1>Race history</h1>
<p class="muted">Every new personal best, first run and track record since tracking started, newest first.</p>
${events.length ? `<ul class="feed">${events.map((e) => eventItem(ctx, '', e)).join('')}</ul>` : '<p class="muted">Nothing yet. New results appear after the next update.</p>'}`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  loadDotEnv();
  try { runBuild(); } catch (e) { console.error(e.message); process.exit(1); }
}
