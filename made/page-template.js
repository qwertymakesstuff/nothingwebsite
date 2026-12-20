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

  function statusBadge(g) {
    const st = statusOf(g);
    return `<span class="status-badge status-${st}">● ${esc(STATUSES[st].name)}</span>`;
  }

  // the box shown where the game would be, for a page with no build yet
  function comingSection(g, cover) {
    const st = statusOf(g);
    const head = st === 'canceled' ? 'never released' : st === 'hiatus' ? 'not out yet, and on hold' : 'not out yet';
    const lines = [STATUSES[st].note || 'check back soon.'];
    if (g.expected && st !== 'completed' && st !== 'canceled') lines.push(`expected: ${g.expected}`);
    return `<div class="download-cover"${cover ? ` style="background-image:url('${esc(cover)}')"` : ''}>${cover ? '' : esc((g.title || '?').slice(0, 1).toUpperCase())}</div>
  <section class="panel coming-panel status-${st}"><p class="eyebrow">${esc(STATUSES[st].name)}</p><h2>${esc(head)}</h2>${lines.map(l => `<p>${esc(l)}</p>`).join('')}</section>`;
  }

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

  function downloadSection(g, heading) {
    const items = (g.downloads || []).map(d => {
      const plat = PLATFORM_NAMES[d.platform] ? d.platform : 'other';
      const href = d.url ? d.url : `/${g.slug}/${d.path}`;
      const fileName = d.path ? d.path.split('/').pop() : '';
      const parts = [];
      if ((d.label || '') !== PLATFORM_NAMES[plat] && plat !== 'other') parts.push(PLATFORM_NAMES[plat]);
      if (d.url) parts.push('external link');
      else { parts.push(fileName); if (d.size) parts.push(fmtSize(d.size)); }
      const sub = parts.join(' · ');
      const attrs = d.url ? ' target="_blank" rel="noopener"' : ` download="${esc(fileName)}"`;
      return `<div class="download-item"><div><strong>${esc(PLATFORM_ICONS[plat])} ${esc(d.label || PLATFORM_NAMES[plat])}</strong><small>${esc(sub)}</small></div><a class="download-btn" href="${esc(href)}"${attrs}>${d.url ? 'get it ↗' : 'download ↓'}</a></div>`;
    }).join('');
    return items ? `<section class="panel download-panel" id="download"><h2>${heading}</h2><div class="download-list">${items}</div></section>` : '';
  }

  function shotsSection(g) {
    const shots = (g.screenshots || []).map((p, i) => `<a href="/${esc(g.slug)}/${esc(p)}" target="_blank" rel="noopener"><img src="/${esc(g.slug)}/${esc(p)}" alt="${esc(g.title)} screenshot ${i + 1}" loading="lazy" /></a>`).join('');
    return shots ? `<section class="panel download-panel"><h2>screenshots</h2><div class="shots-grid">${shots}</div></section>` : '';
  }

  function buildGamePage(g) {
    const w = Math.max(160, Number(g.width) || 960);
    const h = Math.max(120, Number(g.height) || 600);
    const v = encodeURIComponent(g.updated || '');
    const cover = g.cover ? `/${g.slug}/${g.cover}?v=${v}` : '';
    const entry = `/${g.slug}/${g.entry || 'play/index.html'}`;
    const tags = (g.tags || []).map(t => `<a class="tag-chip" href="/made/?tag=${encodeURIComponent(t)}">${esc(t)}</a>`).join('');
    const updated = g.updated && fmtDate(g.updated) !== fmtDate(g.published) ? `<div><dt>updated</dt><dd>${esc(fmtDate(g.updated))}</dd></div>` : '';
    const robots = g.listed === false ? '\n  <meta name="robots" content="noindex" />' : '';

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="theme-color" content="#090909" />${robots}
  <!-- made with the missing.website studio (/made/studio.html); republish from there instead of editing by hand -->
  <title>${esc(g.title)} — missing.website</title>
  <meta name="description" content="${esc(g.tagline || g.title)}" />
  <meta property="og:title" content="${esc(g.title)}" />
  <meta property="og:description" content="${esc(g.tagline || '')}" />${cover ? `\n  <meta property="og:image" content="https://missing.website${esc(cover)}" />` : ''}
  <link rel="icon" type="image/png" href="/assets/favicon.png?v=4" />
  <link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Special+Elite&family=VT323&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/style.css?v=13" /><link rel="stylesheet" href="/blog-extra.css?v=1" /><link rel="stylesheet" href="/made/made.css?v=3" />
</head>
<body><div class="noise" aria-hidden="true"></div>
<header class="topbar simple-topbar"><a class="wordmark" href="/">stalkr</a><nav aria-label="Primary navigation"><a href="/#about">about</a><a href="/made/">made</a><a href="/play/public/">play</a><a href="/apps/public/">apps</a><a href="/pages.html">all pages</a><a href="/blog.html">blog</a><a href="/#links">links</a></nav><a class="top-link" href="/made/">← all games</a></header>
<main class="made-shell">
  <section class="panel game-hero">
    <div><p class="eyebrow">a game by stalkr</p><h1>${esc(g.title)}</h1>${g.tagline ? `<p>${esc(g.tagline)}</p>` : ''}</div>
    ${statusBadge(g)}
  </section>
  ${g.kind === 'none' ? comingSection(g, cover) : g.kind === 'download' ? `<div class="download-cover"${cover ? ` style="background-image:url('${esc(cover)}')"` : ''}>${cover ? '' : esc((g.title || '?').slice(0, 1).toUpperCase())}</div>
  ${downloadSection(g, 'download')}` : `<div class="game-stage-wrap" style="--w:${w};--h:${h}">
    <div class="game-stage" id="stage" data-src="${esc(entry)}" data-autoplay="${g.autoplay ? 'true' : 'false'}">
      <button class="stage-launch" id="launch" type="button"${cover ? ` style="--cover:url('${esc(cover)}')"` : ''}><span>▶ run game</span></button>
    </div>
    <div class="stage-bar">
      <div class="left"><button class="stage-btn" id="fullscreenBtn" type="button">⛶ fullscreen</button><button class="stage-btn" id="reloadBtn" type="button">↻ restart</button></div>
      <div class="right">${(g.downloads || []).length ? '<a class="stage-btn" href="#download">↓ downloads</a>' : ''}<a class="stage-btn" href="${esc(entry)}" target="_blank" rel="noopener">open in its own tab ↗</a></div>
    </div>
  </div>
  ${downloadSection(g, 'also available to download')}`}
  ${shotsSection(g)}
  <section class="panel game-info">
    <div>${g.description ? `<h2>about</h2><div class="game-desc">${esc(g.description)}</div>` : '<div class="game-desc">no description yet.</div>'}</div>
    <dl class="game-meta">
      ${g.controls ? `<div><dt>controls</dt><dd>${esc(g.controls)}</dd></div>` : ''}
      <div><dt>status</dt><dd>${esc(STATUSES[statusOf(g)].name)}${g.expected && statusOf(g) !== 'completed' && statusOf(g) !== 'canceled' ? ` · expected ${esc(g.expected)}` : ''}</dd></div>
      ${g.kind === 'none' ? '' : `<div><dt>runs on</dt><dd>${esc(platformsOf(g).join(', ') || 'download')}</dd></div>`}
      <div><dt>published</dt><dd>${esc(fmtDate(g.published))}</dd></div>
      ${updated}
      ${tags ? `<div><dt>tags</dt><dd class="tag-row">${tags}</dd></div>` : ''}
      <div><dt>made by</dt><dd><a href="/">stalkr</a></dd></div>
    </dl>
  </section>
  <footer><span>missing.website/${esc(g.slug)}</span><span><a href="/made/">more games</a></span></footer>
</main>
${g.kind === 'download' || g.kind === 'none' ? '' : '<script src="/made/game-page.js?v=1"></script>'}
</body>
</html>
`;
  }

  window.MadePage = { buildGamePage, esc, platformsOf };
})();
