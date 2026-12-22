// /made/library.html: log in or sign up, redeem keys, download owned games.
(function () {
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const wanted = params.get('game') || '';            // came from a game page's "redeem a key" button
  let signingUp = false;
  let state = { username: null, library: [] };
  let games = [];                                     // /made/games.json, for titles and covers
  let justAdded = '';

  const PLATFORMS = { windows: '⊞ Windows', mac: '⌘ macOS', linux: '🐧 Linux', android: '◉ Android', other: '↓' };
  const size = n => n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : n < 1024 ** 3 ? `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB` : `${(n / 1024 ** 3).toFixed(2)} GB`;
  function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function say(id, text, kind) { const n = $(id); n.textContent = text; n.className = `lib-status ${kind || ''}`.trim(); }
  const gameInfo = slug => games.find(g => g.slug === slug) || { slug, title: slug };

  function render() {
    const inside = !!state.username;
    $('authBox').hidden = inside;
    $('redeemBox').hidden = !inside;
    $('gamesBox').hidden = !inside;
    $('whoami').innerHTML = '';
    if (inside) {
      $('whoami').append(el('span', 'gp-muted', `${state.username} · `));
      const out = el('button', 'lib-link', 'log out');
      out.type = 'button';
      out.addEventListener('click', logout);
      $('whoami').append(out);
    }
    if (wanted) {
      const t = gameInfo(wanted).title;
      $('redeemTitle').textContent = `Redeem a key for ${t}`;
      $('authNote').textContent = `log in, or make an account, to redeem your key for ${t}. it goes in your library for good.`;
    }
    renderGames();
  }

  function renderGames() {
    const list = $('gamesList');
    list.innerHTML = '';
    if (!state.library.length) {
      list.append(el('p', 'gp-muted', 'nothing here yet. redeem a key above and the game shows up here.'));
      return;
    }
    const sorted = state.library.slice().sort((a, b) => (b.slug === justAdded) - (a.slug === justAdded) || String(b.added).localeCompare(String(a.added)));
    sorted.forEach(entry => {
      const g = gameInfo(entry.slug);
      const card = el('article', 'lib-game' + (entry.slug === justAdded ? ' lib-new' : ''));
      const cover = el('a', 'lib-cover');
      cover.href = `/${entry.slug}/`;
      if (g.cover) cover.style.backgroundImage = `url("/${entry.slug}/${g.cover}?v=${encodeURIComponent(g.updated || '')}")`;
      else cover.textContent = (g.title || '?').slice(0, 1).toUpperCase();
      const body = el('div', 'lib-body');
      const title = el('a', 'lib-title', g.title);
      title.href = `/${entry.slug}/`;
      body.append(title);
      if (entry.slug === justAdded) body.append(el('span', 'gp-status status-completed', 'just added'));
      if (!entry.files.length) {
        body.append(el('p', 'gp-muted', g.status === 'completed' || !g.status ? 'no files to download yet.' : "it's yours. there's nothing to download yet: check back when the game has a build."));
      }
      const parts = entry.files.filter(f => /\.(\d{3})$|\.part\d+\.rar$|\.z\d{2}$/i.test(f.name));
      if (parts.length > 1) {
        const note = el('p', 'gp-parts-note');
        note.append(`this game comes in ${parts.length} parts. download all of them into the same folder, then open the first one (ending in .001) with `);
        const link = el('a', '', '7-Zip');
        link.href = 'https://www.7-zip.org/';
        link.target = '_blank';
        link.rel = 'noopener';
        note.append(link, ' (free) and extract it. it joins the parts by itself.');
        body.append(note);
      }
      entry.files.forEach(f => {
        const row = el('div', 'gp-dl');
        const a = el('a', 'gp-btn', 'Download');
        a.href = MadeKeys.downloadUrl(entry.slug, f.name);
        const info = el('div');
        info.append(el('strong', '', f.label || PLATFORMS[f.platform] || f.name));
        info.append(el('small', '', `${f.label ? `${PLATFORMS[f.platform] || ''} · ` : ''}${f.name} · ${size(f.size)}`.replace(/^ · /, '')));
        row.append(a, info);
        body.append(row);
      });
      card.append(cover, body);
      list.append(card);
    });
  }

  // ---------- account ----------
  $('authSwap').addEventListener('click', () => {
    signingUp = !signingUp;
    $('authTitle').textContent = signingUp ? 'Make an account' : 'Log in';
    $('authSubmit').textContent = signingUp ? 'Make account' : 'Log in';
    $('authSwap').textContent = signingUp ? 'have an account? log in' : 'new here? make an account';
    $('password').autocomplete = signingUp ? 'new-password' : 'current-password';
    say('authStatus', signingUp ? 'pick a username (3 to 24 letters, numbers, - or _) and a password of 8 or more characters. there is no email, so keep your password somewhere safe.' : '');
  });

  $('authForm').addEventListener('submit', async e => {
    e.preventDefault();
    $('authSubmit').disabled = true;
    say('authStatus', signingUp ? 'making your account…' : 'logging in…');
    try {
      state = await MadeKeys.call(signingUp ? '/signup' : '/login', { method: 'POST', body: { username: $('username').value, password: $('password').value } });
      $('password').value = '';
      say('authStatus', '');
      render();
      $('keyInput').focus();
    } catch (err) {
      say('authStatus', err.message, 'bad');
    } finally {
      $('authSubmit').disabled = false;
    }
  });

  async function logout() {
    try { await MadeKeys.call('/logout', { method: 'POST' }); } catch (e) {}
    state = { username: null, library: [] };
    render();
  }

  // ---------- redeem ----------
  $('keyInput').addEventListener('input', () => {
    // tidy as they type: capitals and a dash every five
    const raw = $('keyInput').value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
    $('keyInput').value = raw.match(/.{1,5}/g) ? raw.match(/.{1,5}/g).join('-') : '';
  });
  $('redeemForm').addEventListener('submit', async e => {
    e.preventDefault();
    $('redeemBtn').disabled = true;
    say('redeemStatus', 'checking the key…');
    try {
      const res = await MadeKeys.call('/redeem', { method: 'POST', body: { key: $('keyInput').value } });
      state.library = res.library;
      justAdded = res.slug;
      $('keyInput').value = '';
      say('redeemStatus', `${gameInfo(res.slug).title} is in your library.${res.files.length ? ' download it below.' : ''}`, 'good');
      render();
    } catch (err) {
      say('redeemStatus', err.message, 'bad');
    } finally {
      $('redeemBtn').disabled = false;
    }
  });

  // ---------- start ----------
  Promise.all([
    fetch('/made/games.json', { cache: 'no-cache' }).then(r => r.json()).catch(() => []),
    MadeKeys.call('/me').catch(err => { say('authStatus', err.message, 'bad'); return { username: null, library: [] }; })
  ]).then(([list, me]) => {
    games = Array.isArray(list) ? list : [];
    state = me;
    render();
    if (state.username) $('keyInput').focus(); else $('username').focus();
  });
})();
