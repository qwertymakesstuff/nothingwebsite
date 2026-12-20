// The /made/ shelf: lists every listed game from /made/games.json.
(function () {
  const grid = document.getElementById('grid');
  const search = document.getElementById('search');
  const tagRow = document.getElementById('tags');
  let games = [];
  let activeTag = new URLSearchParams(location.search).get('tag') || '';
  const STATUS_NAMES = { completed: 'completed', development: 'in development', hiatus: 'on hiatus', canceled: 'canceled' };
  const statusSel = document.getElementById('statusFilter');

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function card(g) {
    const a = el('a', 'made-card');
    a.href = `/${g.slug}/`;
    const cover = el('div', 'made-cover');
    if (g.cover) cover.style.backgroundImage = `url("/${g.slug}/${g.cover}?v=${encodeURIComponent(g.updated || '')}")`;
    else cover.textContent = (g.title || '?').slice(0, 1).toUpperCase();
    const st = STATUS_NAMES[g.status] ? g.status : 'completed';
    if (st !== 'completed' || g.kind === 'none') {
      const badge = el('span', `status-badge status-${st}`, g.kind === 'none' && st === 'development' ? '● coming soon' : `● ${STATUS_NAMES[st]}`);
      cover.append(badge);
    }
    const body = el('div', 'made-card-body');
    body.append(el('strong', '', g.title || g.slug));
    const names = { windows: 'Windows', mac: 'macOS', linux: 'Linux', android: 'Android' };
    const plats = [...new Set([...(g.kind === 'download' || g.kind === 'none' ? [] : ['▶ browser']), ...(g.downloads || []).map(d => names[d.platform]).filter(Boolean).map(n => '↓ ' + n)])];
    if (plats.length) body.append(el('span', 'made-card-plat', plats.join(' · ')));
    else if (g.kind === 'download') body.append(el('span', 'made-card-plat', '↓ download'));
    else if (g.kind === 'none') body.append(el('span', 'made-card-plat', g.expected && st !== 'canceled' ? `not out yet · expected ${g.expected}` : 'not out yet'));
    if (g.tagline) body.append(el('small', '', g.tagline));
    if (g.tags && g.tags.length) {
      const t = el('div', 'made-card-tags');
      g.tags.slice(0, 4).forEach(tag => t.append(el('span', '', tag)));
      body.append(t);
    }
    a.append(cover, body);
    return a;
  }

  function render() {
    const q = search.value.trim().toLowerCase();
    const shown = games.filter(g =>
      (!activeTag || (g.tags || []).includes(activeTag)) &&
      (!statusSel.value || (statusSel.value === 'soon' ? g.kind === 'none' : (STATUS_NAMES[g.status] ? g.status : 'completed') === statusSel.value)) &&
      (!q || [g.title, g.tagline, g.description, STATUS_NAMES[g.status] || '', ...(g.tags || [])].join(' ').toLowerCase().includes(q)));
    grid.innerHTML = '';
    if (!games.length) {
      const e = el('div', 'panel made-empty');
      e.append(el('h2', '', 'nothing here yet'), el('p', '', 'the first game is still being made.'));
      grid.append(e);
      return;
    }
    if (!shown.length) {
      grid.append(el('div', 'panel made-empty', 'no games match that.'));
      return;
    }
    shown.forEach(g => grid.append(card(g)));
  }

  function renderTags() {
    const tags = [...new Set(games.flatMap(g => g.tags || []))].sort();
    tagRow.hidden = !tags.length;
    tagRow.innerHTML = '';
    ['', ...tags].forEach(tag => {
      const b = el('button', 'tag-chip' + (tag === activeTag ? ' active' : ''), tag || 'all');
      b.type = 'button';
      b.addEventListener('click', () => { activeTag = tag; renderTags(); render(); });
      tagRow.append(b);
    });
  }

  search.addEventListener('input', render);
  statusSel.addEventListener('change', render);
  fetch('/made/games.json', { cache: 'no-cache' })
    .then(r => r.json())
    .then(list => {
      games = (Array.isArray(list) ? list : []).filter(g => g.listed !== false)
        .sort((a, b) => String(b.published).localeCompare(String(a.published)));
      renderTags();
      render();
    })
    .catch(() => { grid.innerHTML = ''; grid.append(el('div', 'panel made-empty', "couldn't load the games list.")); });
})();
