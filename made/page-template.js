// Builds the static page published at missing.website/<slug>/index.html for a game.
(function () {
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function fmtDate(iso) {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
  }

  const PLATFORM_NAMES = { windows: 'Windows', mac: 'macOS', linux: 'Linux', android: 'Android', other: 'other' };
  const PLATFORM_ICONS = { windows: '⊞', mac: '⌘', linux: '🐧', android: '◉', other: '↓' };

  const STATUSES = {
    completed: { name: 'completed', note: '' },
    development: { name: 'in development', note: "it's being made right now." },
    hiatus: { name: 'on hiatus', note: 'work on it is paused for now.' },
    canceled: { name: 'canceled', note: "it won't be finished." }
  };
  const statusOf = g => STATUSES[g.status] ? g.status : 'completed';

  // the box shown where the game would be, for a page with no build yet
  function comingBox(g, cover) {
    const st = statusOf(g);
    const head = st === 'canceled' ? 'Never released' : st === 'hiatus' ? 'Not out yet, and on hold' : 'Not out yet';
    const lines = [STATUSES[st].note || 'check back soon.'];
    if (g.expected && st !== 'completed' && st !== 'canceled') lines.push(`expected: ${g.expected}`);
    return `<div class="gp-coming"${cover ? ` style="--cover:url('${esc(cover)}')"` : ''}><div class="gp-coming-box"><span class="gp-status status-${st}">${esc(STATUSES[st].name)}</span><h2>${esc(head)}</h2>${lines.map(l => `<p>${esc(l)}</p>`).join('')}</div></div>`;
  }

  // a piece of a split archive: game.7z.001, game.zip.002, game.part1.rar, game.z01
  const isPart = name => /\.(\d{3})$|\.part\d+\.rar$|\.z\d{2}$/i.test(String(name));

  function fmtSize(n) {
    if (!n) return '';
    return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  }

  // which platforms a game runs on, for the page and the shelf
  function platformsOf(g) {
    const list = g.kind === 'download' || g.kind === 'none' ? [] : ['browser'];
    (g.downloads || []).forEach(d => { const p = PLATFORM_NAMES[d.platform] ? d.platform : 'other'; if (p !== 'other' && !list.includes(p)) list.push(p); });
    return list.map(p => p === 'browser' ? 'browser' : PLATFORM_NAMES[p]);
  }

  // the "?v=" on every file link means a republish never shows an old (or missing) copy
  function downloadSection(g, heading, v) {
    const items = (g.downloads || []).map(d => {
      const plat = PLATFORM_NAMES[d.platform] ? d.platform : 'other';
      const href = d.url ? d.url : `/${g.slug}/${d.path}?v=${v}`;
      const fileName = d.path ? d.path.split('/').pop() : '';
      const parts = [];
      if ((d.label || '') !== PLATFORM_NAMES[plat] && plat !== 'other') parts.push(PLATFORM_NAMES[plat]);
      const viaServer = d.via === 'release';      // big builds: served by the key server, free for everyone
      if (viaServer) parts.push(d.name, fmtSize(d.size));
      else if (d.url) parts.push('external link');
      else if (d.size) parts.push(fmtSize(d.size));
      const attrs = viaServer ? '' : d.url ? ' target="_blank" rel="noopener"' : ` download="${esc(fileName)}"`;
      return `<div class="gp-dl"><a class="gp-btn" href="${esc(href)}"${attrs}>${d.url && !viaServer ? 'Get it ↗' : 'Download'}</a><div><strong>${esc(PLATFORM_ICONS[plat])} ${esc(d.label || PLATFORM_NAMES[plat])}</strong>${parts.length ? `<small>${esc(parts.join(' · '))}</small>` : ''}</div></div>`;
    }).join('');
    const split = (g.downloads || []).filter(d => isPart(d.name || (d.path || '').split('/').pop() || ''));
    const howTo = split.length > 1 ? `<p class="gp-parts-note">This game comes in ${split.length} parts. Download all of them into the same folder, then open the first one (ending in <code>.001</code>) with <a href="https://www.7-zip.org/" target="_blank" rel="noopener">7-Zip</a> (free) and extract it. 7-Zip joins the parts by itself.</p>` : '';
    return items ? `<section class="gp-section" id="download"><h2>${heading}</h2>${howTo}${items}</section>` : '';
  }

  function shotsColumn(g, v) {
    return (g.screenshots || []).map((p, i) => {
      const src = `/${esc(g.slug)}/${esc(p)}?v=${v}`;
      return `<a href="${src}" target="_blank" rel="noopener"><img src="${src}" alt="${esc(g.title)} screenshot ${i + 1}" loading="lazy" /></a>`;
    }).join('');
  }

  function infoRow(name, value) { return value ? `<tr><td>${esc(name)}</td><td>${value}</td></tr>` : ''; }

  function buildGamePage(g) {
    const w = Math.max(160, Number(g.width) || 960);
    const h = Math.max(120, Number(g.height) || 600);
    const v = encodeURIComponent(g.updated || '');
    const cover = g.cover ? `/${g.slug}/${g.cover}?v=${v}` : '';
    const entry = `/${g.slug}/${g.entry || 'play/index.html'}`;
    const st = statusOf(g);
    const tags = (g.tags || []).map(t => `<a href="/made/?tag=${encodeURIComponent(t)}">${esc(t)}</a>`).join(', ');
    const robots = g.listed === false ? '\n  <meta name="robots" content="noindex" />' : '';
    const shots = shotsColumn(g, v);
    const isWeb = g.kind !== 'download' && g.kind !== 'none';
    const hasDl = (g.downloads || []).length > 0;

    let embed;
    if (g.kind === 'none') embed = comingBox(g, cover);
    else if (g.kind === 'download') embed = `<div class="gp-cover-hero"${cover ? ` style="background-image:url('${esc(cover)}')"` : ''}>${cover ? '' : `<span>${esc((g.title || '?').slice(0, 1).toUpperCase())}</span>`}</div>`;
    else embed = `<div class="gp-stage-wrap" style="--w:${w};--h:${h}">
      <div class="gp-stage" id="stage" data-src="${esc(entry)}" data-autoplay="${g.autoplay ? 'true' : 'false'}">
        <button class="gp-launch" id="launch" type="button"${cover ? ` style="--cover:url('${esc(cover)}')"` : ''}><span>▶ Run game</span></button>
      </div>
      <div class="gp-stage-bar">
        ${hasDl ? '<a href="#download">↓ downloads</a>' : ''}
        <a href="${esc(entry)}" target="_blank" rel="noopener">open in new tab ↗</a>
        <button id="reloadBtn" type="button">↻ restart</button>
        <button id="fullscreenBtn" type="button" title="fullscreen">⛶ fullscreen</button>
      </div>
    </div>`;

    const statusText = esc(STATUSES[st].name) + (g.expected && st !== 'completed' && st !== 'canceled' ? ` (expected ${esc(g.expected)})` : '');
    const info = [
      infoRow('Status', statusText),
      infoRow('Platforms', esc(g.kind === 'none' ? 'not out yet' : platformsOf(g).join(', ') || 'download')),
      infoRow('Published', esc(fmtDate(g.published))),
      g.updated && fmtDate(g.updated) !== fmtDate(g.published) ? infoRow('Updated', esc(fmtDate(g.updated))) : '',
      infoRow('Author', '<a href="/">stalkr</a>'),
      infoRow('Tags', tags),
      infoRow('Controls', g.controls ? `<span class="gp-pre">${esc(g.controls)}</span>` : '')
    ].join('');

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="theme-color" content="#151515" />${robots}
  <!-- made with the missing.website studio (/made/studio.html); republish from there instead of editing by hand -->
  <meta name="made-updated" content="${esc(g.updated || '')}" />
  <title>${esc(g.title)} by stalkr — missing.website</title>
  <meta name="description" content="${esc(g.tagline || g.title)}" />
  <meta property="og:title" content="${esc(g.title)}" />
  <meta property="og:description" content="${esc(g.tagline || '')}" />${cover ? `\n  <meta property="og:image" content="https://missing.website${esc(cover)}" />` : ''}
  <link rel="icon" type="image/png" href="/assets/favicon.png?v=4" />
  <link rel="stylesheet" href="/made/game.css?v=3" />
</head>
<body class="gp${shots ? '' : ' gp-no-shots'}">
<div class="gp-backdrop"${cover ? ` style="--cover:url('${esc(cover)}')"` : ''} aria-hidden="true"></div>
<nav class="gp-bar"><a class="gp-home" href="/">missing.website</a><span class="gp-crumb">/ <a href="/made/">made here</a></span><span class="gp-sp"></span><a href="/made/">browse games</a></nav>
<div class="gp-outer">
  <main class="gp-page" style="--w:${w}">
    <header class="gp-header">
      <h1>${esc(g.title)}</h1>
      ${g.tagline ? `<p class="gp-tagline">${esc(g.tagline)}</p>` : ''}
      <p class="gp-byline">by <a href="/">stalkr</a>${st !== 'completed' ? ` · <span class="gp-status status-${st}">${esc(STATUSES[st].name)}</span>` : ''}</p>
      ${g.keyed ? `<a class="gp-redeem" href="/made/library.html?game=${esc(g.slug)}">🔑 Have a key? Redeem it</a>` : ''}
    </header>
    <div class="gp-embed">${embed}</div>
    <div class="gp-columns">
      <div class="gp-left">
        <div class="gp-desc">${g.description ? esc(g.description) : '<span class="gp-muted">No description yet.</span>'}</div>
        <details class="gp-info"><summary>More information</summary><table>${info}</table></details>
        ${downloadSection(g, isWeb ? 'Also available to download' : 'Download', v)}
      </div>
      ${shots ? `<aside class="gp-right">${shots}</aside>` : ''}
    </div>
  </main>
  <footer class="gp-foot"><a href="/made/">more games by stalkr</a><span>missing.website/${esc(g.slug)}</span></footer>
</div>
${isWeb ? '<script src="/made/game-page.js?v=1"></script>' : ''}
</body>
</html>
`;
  }

  window.MadePage = { buildGamePage, esc, platformsOf, isPart };
})();
