// The game studio (/made/studio.html): write or upload a game and publish it to missing.website/<slug>/.
// Publishing makes one commit on main through the GitHub API (same token as the blog studio);
// GitHub Pages then serves it a minute or two later.
(function () {
  const OWNER = 'qwertymakesstuff';
  const REPO = 'nothingwebsite';
  const BRANCH = 'main';
  const GAMES_PATH = 'made/games.json';
  const API = `https://api.github.com/repos/${OWNER}/${REPO}`;
  const TOKEN_KEY = 'blogGithubToken';           // shared with the blog studio
  const MAX_FILE = 90 * 1024 * 1024;             // GitHub refuses files over 100 MB
  const WARN_FILE = 25 * 1024 * 1024;
  const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;
  const RESERVED = new Set(['made', 'assets', 'api', 'play', 'apps', 'music', 'tools', 'tests', 'worker', 'admin', 'index', 'static', 'cdn', 'www']);

  const $ = id => document.getElementById(id);
  // remembered on this device until "forget token" is pressed (shared with the blog studio)
  let token = localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || '';
  sessionStorage.removeItem(TOKEN_KEY);

  // Address of a published file, for showing it inside the studio. GitHub Pages tells browsers to keep a
  // "not found" for 4 hours, so the studio never asks for the exact address the public page uses: if it
  // looked before the site was updated, the page would keep showing missing pictures.
  const liveUrl = (slug, path, updated) => `/${slug}/${path}?v=${encodeURIComponent(updated || '')}&from=studio`;
  let localCoverUrl = '';     // the cover picked in this session, shown until the site has it

  // ---------- state ----------
  let games = [];             // contents of made/games.json
  let rootNames = new Set();  // top-level names in the repo (for address clashes)
  let editing = null;         // the games.json entry being edited, or null for a new game
  let mode = 'write';
  let extras = [];            // write mode: [{ name, file } | { name, existing: true }]
  let uploads = [];           // upload mode: [{ path, bytes }]
  let cover = null;           // { bytes, ext, url } for a newly picked cover
  let coverRemoved = false;
  let downloads = [];         // [{ platform, label, file } | { platform, label, path, size } | { platform, label, url }]
  let shots = [];             // [{ file, url } | { path }]
  let busy = false;
  let dirty = false;          // changed since it was opened or published (only then is a draft worth keeping)

  // ---------- small helpers ----------
  function setStatus(el, text, kind = '') { el.textContent = text; el.className = `editor-status ${kind}`.trim(); }
  const status = (t, k) => setStatus($('publishStatus'), t, k);
  const mb = n => `${(n / 1024 / 1024).toFixed(n < 1024 * 1024 ? 2 : 1)} MB`;

  function slugify(v) {
    return v.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, '');
  }
  function bytesToBase64(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function base64ToText(b64) { return new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, '')), c => c.charCodeAt(0))); }
  const fileBytes = async f => new Uint8Array(await f.arrayBuffer());
  function dataUrlToBytes(url) {
    const [head, b64] = url.split(',');
    return { bytes: Uint8Array.from(atob(b64), c => c.charCodeAt(0)), mime: head.slice(5).split(';')[0] };
  }
  function cleanPath(p) {
    const parts = p.replace(/\\/g, '/').split('/').filter(s => s && s !== '.');
    if (parts.some(s => s === '..')) throw new Error(`"${p}" points outside the game folder.`);
    return parts.join('/');
  }

  // ---------- GitHub ----------
  function headers(extra = {}) {
    return { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28', ...extra };
  }
  async function gh(path, options = {}) {
    const res = await fetch(path.startsWith('http') ? path : API + path, {
      ...options,
      headers: headers(options.body ? { 'Content-Type': 'application/json' } : {}),
      cache: 'no-store'
    });
    if (!res.ok) {
      let msg = '';
      try { msg = (await res.json()).message || ''; } catch (e) {}
      const err = new Error(msg || `GitHub request failed (${res.status}).`);
      err.status = res.status;
      throw err;
    }
    return res.status === 204 ? null : res.json();
  }

  async function verifyToken() {
    if (!token) throw new Error('Enter your GitHub token first.');
    const user = await gh('https://api.github.com/user').catch(e => {
      if (e.status) throw new Error('GitHub rejected that token.');
      const err = new Error("couldn't reach GitHub. check your connection and try again.");
      err.offline = true;   // keep the remembered token: it may be fine
      throw err;
    });
    if (user.login !== OWNER) throw new Error(`This studio only accepts the ${OWNER} GitHub account.`);
    const repo = await gh('').catch(() => { throw new Error('The token cannot read the website repository.'); });
    if (repo.permissions && !repo.permissions.push) throw new Error('The token can read the repository but not write to it.');
  }

  async function getHead() {
    const ref = await gh(`/git/ref/heads/${BRANCH}`);
    const commit = await gh(`/git/commits/${ref.object.sha}`);
    return { commitSha: ref.object.sha, treeSha: commit.tree.sha };
  }

  async function loadRoot(treeSha) {
    const tree = await gh(`/git/trees/${treeSha}`);
    rootNames = new Set(tree.tree.map(e => e.path.toLowerCase()));
    return tree.tree;
  }

  async function loadGames() {
    try {
      const data = await gh(`/contents/${GAMES_PATH}?ref=${BRANCH}`);
      const list = JSON.parse(base64ToText(data.content));
      games = Array.isArray(list) ? list : [];
    } catch (e) {
      if (e.status === 404) games = [];
      else throw e;
    }
    return games;
  }

  // every file currently published under <slug>/
  async function listSlugFiles(treeSha, slug) {
    const root = await gh(`/git/trees/${treeSha}`);
    const dir = root.tree.find(e => e.path === slug && e.type === 'tree');
    if (!dir) return [];
    const sub = await gh(`/git/trees/${dir.sha}?recursive=1`);
    if (sub.truncated) throw new Error('that game folder has too many files for GitHub to list at once.');
    return sub.tree.filter(e => e.type === 'blob').map(e => `${slug}/${e.path}`);
  }

  async function readRepoText(path) {
    const res = await fetch(`${API}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${BRANCH}`,
      { headers: headers({ Accept: 'application/vnd.github.raw' }), cache: 'no-store' });
    if (!res.ok) throw new Error(`couldn't read ${path} (${res.status}).`);
    return res.text();
  }

  // one commit: writes is Map(path -> Uint8Array | string), deletes is [path]
  async function commit(message, writes, deletes) {
    const entries = [...writes.entries()];
    const blobs = [];
    let done = 0;
    async function worker() {
      while (entries.length) {
        const [path, content] = entries.shift();
        const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
        const blob = await gh('/git/blobs', { method: 'POST', body: JSON.stringify({ content: bytesToBase64(bytes), encoding: 'base64' }) });
        blobs.push({ path, mode: '100644', type: 'blob', sha: blob.sha });
        status(`uploading files… ${++done} / ${writes.size}`);
      }
    }
    await Promise.all(Array.from({ length: 4 }, worker));
    const tree = [...blobs, ...deletes.map(path => ({ path, mode: '100644', type: 'blob', sha: null }))];

    for (let attempt = 0; attempt < 3; attempt++) {
      status('saving the commit…');
      const head = await getHead();
      const newTree = await gh('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: head.treeSha, tree }) });
      const newCommit = await gh('/git/commits', { method: 'POST', body: JSON.stringify({ message, tree: newTree.sha, parents: [head.commitSha] }) });
      try {
        await gh(`/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: JSON.stringify({ sha: newCommit.sha, force: false }) });
        return newCommit.sha;
      } catch (e) {
        if (e.status !== 422 || attempt === 2) throw e;   // someone else pushed in between: rebuild on the new head
      }
    }
  }

  // ---------- sign in ----------
  async function signIn() {
    token = $('githubToken').value.trim() || token;
    setStatus($('authStatus'), 'checking GitHub access…');
    $('verifyToken').disabled = true;
    try {
      await verifyToken();
      localStorage.setItem(TOKEN_KEY, token);
      $('githubToken').value = '';
      $('authPanel').hidden = true;
      $('gamesPanel').hidden = false;
      setStatus($('authStatus'), '');
      await refreshList();
    } catch (e) {
      if (!e.offline) {
        token = '';
        localStorage.removeItem(TOKEN_KEY);
      }
      $('authPanel').hidden = false;
      $('gamesPanel').hidden = true;
      setStatus($('authStatus'), e.message, 'error');
    } finally {
      $('verifyToken').disabled = false;
    }
  }
  $('verifyToken').addEventListener('click', signIn);
  $('githubToken').addEventListener('keydown', e => { if (e.key === 'Enter') signIn(); });
  $('logoutButton').addEventListener('click', () => {
    token = '';
    localStorage.removeItem(TOKEN_KEY);
    $('gamesPanel').hidden = true;
    $('editorPanel').hidden = true;
    $('authPanel').hidden = false;
    setStatus($('authStatus'), 'token forgotten on this device.');
  });

  // ---------- your games ----------
  async function refreshList() {
    setStatus($('gamesStatus'), 'loading…');
    try {
      const head = await getHead();
      await Promise.all([loadGames(), loadRoot(head.treeSha)]);
      renderList();
      setStatus($('gamesStatus'), '');
    } catch (e) {
      setStatus($('gamesStatus'), e.message, 'error');
    }
  }

  function renderList() {
    const list = $('gamesList');
    list.innerHTML = '';
    if (!games.length) {
      const p = document.createElement('p');
      p.className = 'hint-line';
      p.textContent = 'nothing published yet. press "+ new game" to make your first one.';
      list.append(p);
      return;
    }
    games.slice().sort((a, b) => String(b.updated).localeCompare(String(a.updated))).forEach(g => {
      const row = document.createElement('div');
      row.className = 'studio-row';
      const thumb = document.createElement('div');
      thumb.className = 'thumb';
      if (g.cover) thumb.style.backgroundImage = `url("${editing && editing.slug === g.slug && localCoverUrl ? localCoverUrl : liveUrl(g.slug, g.cover, g.updated)}")`;
      const info = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = g.title;
      const meta = document.createElement('small');
      meta.textContent = `missing.website/${g.slug}/ · ${g.listed === false ? 'unlisted' : 'on the shelf'} · updated ${String(g.updated || '').slice(0, 10)}`;
      info.append(name, meta);
      const acts = document.createElement('div');
      acts.className = 'acts';
      const view = document.createElement('a');
      view.className = 'stage-btn';
      view.href = `/${g.slug}/`;
      view.target = '_blank';
      view.textContent = 'view ↗';
      const edit = document.createElement('button');
      edit.className = 'stage-btn';
      edit.type = 'button';
      edit.textContent = 'edit';
      edit.addEventListener('click', () => openEditor(g));
      const del = document.createElement('button');
      del.className = 'stage-btn danger';
      del.type = 'button';
      del.textContent = 'unpublish';
      del.addEventListener('click', () => unpublish(g));
      acts.append(view, edit, del);
      row.append(thumb, info, acts);
      list.append(row);
    });
  }

  async function unpublish(g) {
    if (busy) return;
    const typed = prompt(`This deletes missing.website/${g.slug}/ and all its files (they stay in the git history).\n\nType "${g.slug}" to confirm.`);
    if (typed !== g.slug) return;
    busy = true;
    setStatus($('gamesStatus'), 'unpublishing…');
    try {
      await verifyToken();
      const head = await getHead();
      const files = await listSlugFiles(head.treeSha, g.slug);
      await loadGames();
      games = games.filter(x => x.slug !== g.slug);
      const writes = new Map([[GAMES_PATH, JSON.stringify(games, null, 2) + '\n']]);
      await commit(`Unpublish game: ${g.title}`, writes, files);
      localStorage.removeItem(draftKey(g.slug));
      if (editing && editing.slug === g.slug) closeEditor();
      await refreshList();
      setStatus($('gamesStatus'), `unpublished ${g.title}. the page disappears in a minute or two.`, 'success');
    } catch (e) {
      setStatus($('gamesStatus'), e.message, 'error');
    } finally {
      busy = false;
    }
  }

  // ---------- editor: open / close / drafts ----------
  const draftKey = slug => `madeStudioDraft:${slug || '(new)'}`;

  function collectDraft() {
    return {
      savedAt: new Date().toISOString(), mode, code: $('code').value,
      title: $('title').value, slug: $('slug').value, tagline: $('tagline').value,
      description: $('description').value, controls: $('controls').value, tags: $('tags').value,
      width: $('width').value, height: $('height').value, autoplay: $('autoplay').checked, listed: $('listed').checked,
      status: $('status').value, expected: $('expected').value, keyed: $('keyed').checked
    };
  }
  function applyDraft(d) {
    setMode(d.mode || 'write');
    $('code').value = d.code || '';
    ['title', 'slug', 'tagline', 'description', 'controls', 'tags', 'width', 'height', 'status', 'expected'].forEach(k => { if (d[k] != null) $(k).value = d[k]; });
    $('autoplay').checked = !!d.autoplay;
    $('listed').checked = d.listed !== false;
    $('keyed').checked = !!d.keyed;
  }
  function saveDraft(loud) {
    if ($('editorPanel').hidden || (!loud && !dirty)) return;
    try {
      localStorage.setItem(draftKey(editing && editing.slug), JSON.stringify(collectDraft()));
      if (loud) status('draft saved in this browser.', 'success');
    } catch (e) {
      if (loud) status("couldn't save the draft (browser storage is full).", 'error');
    }
  }
  let draftTimer;
  function queueDraft() { dirty = true; clearTimeout(draftTimer); draftTimer = setTimeout(() => saveDraft(false), 800); }

  function resetForm() {
    ['title', 'slug', 'tagline', 'description', 'controls', 'tags', 'expected'].forEach(k => { $(k).value = ''; });
    $('status').value = 'completed';
    $('keyed').checked = false;
    $('width').value = 960; $('height').value = 600;
    $('autoplay').checked = false; $('listed').checked = true;
    $('code').value = '';
    extras = []; uploads = []; cover = null; coverRemoved = false; localCoverUrl = '';
    downloads = []; shots = [];
    $('linkUrl').value = ''; $('linkLabel').value = '';
    renderDownloads(); renderShots();
    $('slug').dataset.touched = '';
    renderExtras(); renderUploads(); renderCover(); status('');
    dirty = false;
  }

  async function openEditor(g) {
    if (busy) return;
    saveDraft(false);
    resetForm();
    editing = g || null;
    $('editorPanel').hidden = false;
    $('editorEyebrow').textContent = g ? `editing missing.website/${g.slug}/` : 'new game';
    $('editorTitle').textContent = g ? g.title : 'make a game';
    $('slug').disabled = !!g;
    refreshKeys();

    if (!g) {
      const saved = JSON.parse(localStorage.getItem(draftKey(null)) || 'null');
      if (saved) { applyDraft(saved); status('picked up your unsaved draft.'); }
      else { setMode('write'); $('code').value = MadeTemplates[1].html; $('templateSelect').value = MadeTemplates[1].id; }
      updateSlugHint();
      run();
      $('editorPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    $('title').value = g.title || '';
    $('slug').value = g.slug;
    $('tagline').value = g.tagline || '';
    $('description').value = g.description || '';
    $('controls').value = g.controls || '';
    $('tags').value = (g.tags || []).join(', ');
    $('width').value = g.width || 960;
    $('height').value = g.height || 600;
    $('autoplay').checked = !!g.autoplay;
    $('listed').checked = g.listed !== false;
    $('status').value = g.status || 'completed';
    $('keyed').checked = !!g.keyed;
    $('expected').value = g.expected || '';
    setMode(['upload', 'download', 'none'].includes(g.source) ? g.source : 'write');
    downloads = (g.downloads || []).map(d => ({ ...d }));
    shots = (g.screenshots || []).map(path => ({ path }));
    renderDownloads(); renderShots();
    renderCover();
    updateSlugHint();
    $('editorPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });

    status('loading the published files…');
    try {
      const head = await getHead();
      const files = await listSlugFiles(head.treeSha, g.slug);
      const playFiles = files.filter(p => p.startsWith(`${g.slug}/play/`)).map(p => p.slice(g.slug.length + 6));
      if (g.source === 'download' || g.source === 'none') {
        // nothing to load: the downloads and screenshots are listed already
      } else if (g.source === 'upload') {
        renderUploads(playFiles);
      } else {
        $('code').value = await readRepoText(`${g.slug}/play/index.html`);
        extras = playFiles.filter(p => p !== 'index.html').map(name => ({ name, existing: true }));
        renderExtras();
      }
      const saved = JSON.parse(localStorage.getItem(draftKey(g.slug)) || 'null');
      if (saved && saved.savedAt > (g.updated || '') && confirm('You have unsaved changes to this game from earlier. Bring them back?')) {
        applyDraft(saved);
        status('brought back your unsaved changes.');
      } else {
        status('');
      }
      if (mode === 'write') run();
    } catch (e) {
      status(e.message, 'error');
    }
  }

  function closeEditor() {
    saveDraft(false);
    $('editorPanel').hidden = true;
    $('preview').srcdoc = '';
    editing = null;
  }

  $('newGameBtn').addEventListener('click', () => openEditor(null));
  $('closeEditor').addEventListener('click', closeEditor);
  $('saveDraft').addEventListener('click', () => saveDraft(true));
  ['title', 'slug', 'tagline', 'description', 'controls', 'tags', 'width', 'height', 'autoplay', 'listed', 'code', 'status', 'expected', 'keyed']
    .forEach(id => $(id).addEventListener('input', queueDraft));

  // ---------- tabs ----------
  function setMode(m) {
    mode = m;
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.mode === m));
    $('writePane').hidden = m !== 'write';
    $('uploadPane').hidden = m !== 'upload';
    $('downloadPane').hidden = m !== 'download';
    $('nonePane').hidden = m !== 'none';
    $('downloadsField').hidden = m === 'none';
    $('grabCover').hidden = m !== 'write';
    $('playOptions').hidden = m === 'download' || m === 'none';
    $('downloadsOptional').textContent = m === 'download' ? '(add at least one)' : '(optional: e.g. a desktop version of a browser game)';
  }
  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
    setMode(t.dataset.mode);
    // a game with nothing to play yet can't be finished
    if (t.dataset.mode === 'none' && $('status').value === 'completed') $('status').value = 'development';
    queueDraft();
  }));

  // ---------- write mode: templates, editor, preview ----------
  MadeTemplates.forEach(t => {
    const o = document.createElement('option');
    o.value = t.id;
    o.textContent = t.name;
    $('templateSelect').append(o);
  });
  $('loadTemplate').addEventListener('click', () => {
    const t = MadeTemplates.find(x => x.id === $('templateSelect').value);
    if (!t) return;
    if ($('code').value.trim() && !confirm('Replace the code in the editor with this starter?')) return;
    $('code').value = t.html;
    queueDraft();
    run();
  });

  const code = $('code');
  code.addEventListener('keydown', e => {
    if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const { selectionStart: s, selectionEnd: end, value } = code;
      if (e.shiftKey) {
        const lineStart = value.lastIndexOf('\n', s - 1) + 1;
        if (value.slice(lineStart, lineStart + 2) === '  ') {
          code.setRangeText('', lineStart, lineStart + 2, 'preserve');
          code.selectionStart = code.selectionEnd = Math.max(lineStart, s - 2);
        }
      } else {
        code.setRangeText('  ', s, end, 'end');
      }
      queueDraft();
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault(); run();
    } else if (e.key === 'Enter') {
      // keep the current line's indentation
      e.preventDefault();
      const s = code.selectionStart;
      const lineStart = code.value.lastIndexOf('\n', s - 1) + 1;
      const indent = code.value.slice(lineStart).match(/^[ \t]*/)[0];
      code.setRangeText('\n' + indent, s, code.selectionEnd, 'end');
      queueDraft();
    }
  });
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && !$('editorPanel').hidden) { e.preventDefault(); saveDraft(true); }
  });

  // The preview runs in a sandbox with no access to this page (so your token stays safe).
  // localStorage isn't allowed in there, so it gets a stand-in that forgets on reload.
  const PREVIEW_SHIM = `<script>(function(){try{window.localStorage.getItem('x')}catch(e){var m={},S={getItem:function(k){return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null},setItem:function(k,v){m[k]=String(v)},removeItem:function(k){delete m[k]},clear:function(){m={}},key:function(i){return Object.keys(m)[i]||null},get length(){return Object.keys(m).length}};['localStorage','sessionStorage'].forEach(function(n){try{Object.defineProperty(window,n,{value:S,configurable:true})}catch(_){}})}addEventListener('message',function(e){if(e.data==='made:capture'){var c=document.querySelector('canvas'),u=null;try{u=c&&c.toDataURL('image/png')}catch(_){}parent.postMessage({made:'capture',url:u},'*')}})})();<\/script>`;

  const extraUrls = new Map();   // name -> data: url, for files picked in this session
  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function previewDoc() {
    let html = code.value;
    for (const x of extras) {
      const url = x.existing ? `${location.origin}/${editing.slug}/play/${x.name}` : extraUrls.get(x.name);
      if (!url) continue;
      html = html.replace(new RegExp(`(["'(])(?:\\./)?${escapeRe(x.name)}(?=["')?#])`, 'g'), `$1${url}`);
    }
    return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, m => m + PREVIEW_SHIM) : PREVIEW_SHIM + html;
  }
  function run() {
    const f = $('preview');
    f.style.setProperty('--w', $('width').value || 960);
    f.style.setProperty('--h', $('height').value || 600);
    f.srcdoc = previewDoc();
    f.addEventListener('load', () => { try { f.focus(); } catch (e) {} }, { once: true });
  }
  $('runBtn').addEventListener('click', run);
  let runTimer;
  code.addEventListener('input', () => {
    if (!$('autoRun').checked) return;
    clearTimeout(runTimer);
    runTimer = setTimeout(run, 900);
  });
  ['width', 'height'].forEach(id => $(id).addEventListener('change', () => { if (mode === 'write') run(); }));

  $('grabCover').addEventListener('click', () => {
    let answered = false;
    function onMsg(e) {
      if (e.source !== $('preview').contentWindow || !e.data || e.data.made !== 'capture') return;
      answered = true;
      removeEventListener('message', onMsg);
      if (!e.data.url) { status("the preview has no canvas to take a picture of. choose a cover picture instead.", 'error'); return; }
      const { bytes } = dataUrlToBytes(e.data.url);
      cover = { bytes, ext: 'png', url: e.data.url };
      coverRemoved = false;
      renderCover();
      status('cover taken from the preview.', 'success');
    }
    addEventListener('message', onMsg);
    $('preview').contentWindow.postMessage('made:capture', '*');
    setTimeout(() => { if (!answered) { removeEventListener('message', onMsg); status("the preview didn't answer. press run, then try again.", 'error'); } }, 1500);
  });

  $('extraFiles').addEventListener('change', async e => {
    for (const f of e.target.files) {
      const name = cleanPath(f.name);
      if (name === 'index.html') { status('index.html is your code itself; rename that file.', 'error'); continue; }
      extras = extras.filter(x => x.name !== name);
      extras.push({ name, file: f });
      extraUrls.set(name, await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(f); }));
    }
    e.target.value = '';
    renderExtras();
    run();
  });
  function renderExtras() {
    const list = $('extraList');
    list.innerHTML = '';
    extras.forEach(x => {
      const item = document.createElement('div');
      item.className = 'file-item';
      const label = document.createElement('span');
      label.textContent = `${x.name}${x.file ? ` · ${mb(x.file.size)} · new` : ' · published'}`;
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.textContent = 'remove';
      rm.addEventListener('click', () => { extras = extras.filter(y => y !== x); renderExtras(); });
      item.append(label, rm);
      list.append(item);
    });
  }

  // ---------- upload mode ----------
  async function takeFiles(list) {
    status('reading files…');
    try {
      let out = [];
      for (const { path, file } of list) {
        if (/\.zip$/i.test(file.name) && list.length === 1) {
          out = out.concat(await MadeZip.readZip(file));
        } else {
          out.push({ path, bytes: await fileBytes(file) });
        }
      }
      out = out.map(f => ({ path: cleanPath(f.path), bytes: f.bytes }))
        .filter(f => f.path && !/(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)$/i.test(f.path) && !f.path.startsWith('__MACOSX/'));
      // if everything sits inside one folder, drop that folder
      while (out.length && out.every(f => f.path.includes('/')) && new Set(out.map(f => f.path.split('/')[0])).size === 1) {
        out = out.map(f => ({ ...f, path: f.path.split('/').slice(1).join('/') }));
      }
      if (!out.some(f => /\.html?$/i.test(f.path))) throw new Error('there is no .html file in there, so nothing would start the game.');
      const tooBig = out.find(f => f.bytes.length > MAX_FILE);
      if (tooBig) throw new Error(`${tooBig.path} is ${mb(tooBig.bytes.length)}. GitHub only takes files under 100 MB.`);
      uploads = out;
      renderUploads();
      const big = out.filter(f => f.bytes.length > WARN_FILE);
      status(big.length ? `ready. heads up: ${big.map(f => f.path).join(', ')} ${big.length > 1 ? 'are' : 'is'} big and will take a while to upload.` : 'ready.', big.length ? '' : 'success');
    } catch (e) {
      status(e.message, 'error');
    }
  }

  function renderUploads(publishedPaths) {
    const entry = $('entrySelect');
    const list = $('uploadList');
    entry.innerHTML = '';
    list.innerHTML = '';
    const paths = uploads.length ? uploads.map(f => f.path) : (publishedPaths || []);
    const htmls = paths.filter(p => /\.html?$/i.test(p)).sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
    htmls.forEach(p => { const o = document.createElement('option'); o.value = p; o.textContent = p; entry.append(o); });
    const want = editing && !uploads.length ? String(editing.entry || '').replace(/^play\//, '') : '';
    entry.value = htmls.includes(want) ? want : (htmls.find(p => p.toLowerCase() === 'index.html') || htmls[0] || '');
    $('uploadSummary').innerHTML = '';
    const p = document.createElement('p');
    p.className = 'hint-line';
    if (uploads.length) {
      const total = uploads.reduce((n, f) => n + f.bytes.length, 0);
      p.textContent = `${uploads.length} files · ${mb(total)}${editing ? ' · these replace the published files' : ''}`;
    } else if (publishedPaths && publishedPaths.length) {
      p.textContent = `${publishedPaths.length} files are published. drop new ones above to replace them all, or leave it to keep them.`;
    } else {
      p.textContent = 'no files yet.';
    }
    $('uploadSummary').append(p);
    paths.slice(0, 300).forEach(path => {
      const item = document.createElement('div');
      item.className = 'file-item';
      const f = uploads.find(u => u.path === path);
      item.textContent = f ? `${path} · ${mb(f.bytes.length)}` : path;
      list.append(item);
    });
    if (paths.length > 300) { const more = document.createElement('div'); more.className = 'file-item'; more.textContent = `…and ${paths.length - 300} more`; list.append(more); }
  }

  $('uploadFiles').addEventListener('change', e => { takeFiles([...e.target.files].map(file => ({ path: file.name, file }))); e.target.value = ''; });
  $('uploadFolder').addEventListener('change', e => { takeFiles([...e.target.files].map(file => ({ path: file.webkitRelativePath || file.name, file }))); e.target.value = ''; });

  const drop = $('dropZone');
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', async e => {
    e.preventDefault();
    drop.classList.remove('over');
    const items = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
    const found = [];
    async function walk(entry, prefix) {
      if (entry.isFile) {
        const file = await new Promise((res, rej) => entry.file(res, rej));
        found.push({ path: prefix + entry.name, file });
      } else if (entry.isDirectory) {
        const reader = entry.createReader();
        let batch;
        do {
          batch = await new Promise((res, rej) => reader.readEntries(res, rej));
          for (const child of batch) await walk(child, `${prefix}${entry.name}/`);
        } while (batch.length);
      }
    }
    if (items.length) { for (const it of items) await walk(it, ''); }
    else [...e.dataTransfer.files].forEach(file => found.push({ path: file.name, file }));
    takeFiles(found);
  });

  // ---------- cover ----------
  function renderCover() {
    const box = $('coverPreview');
    if (cover) box.style.backgroundImage = `url("${cover.url}")`;
    else if (editing && editing.cover && !coverRemoved) box.style.backgroundImage = `url("${localCoverUrl || liveUrl(editing.slug, editing.cover, editing.updated)}")`;
    else box.style.backgroundImage = '';
  }
  $('coverFile').addEventListener('change', async e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) return status('pick a cover picture under 5 MB.', 'error');
    const ext = (f.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '').replace('jpeg', 'jpg') || 'png';
    cover = { bytes: await fileBytes(f), ext, url: URL.createObjectURL(f) };
    coverRemoved = false;
    renderCover();
  });
  $('removeCover').addEventListener('click', () => { cover = null; coverRemoved = true; renderCover(); });

  // ---------- downloads ----------
  const PLATFORMS = [['windows', 'Windows'], ['mac', 'macOS'], ['linux', 'Linux'], ['android', 'Android'], ['other', 'other']];
  function guessPlatform(name) {
    const n = name.toLowerCase();
    if (/\.(exe|msi)$/.test(n) || /win(dows|32|64)?[^a-z]/.test(n)) return 'windows';
    if (/\.(dmg|pkg)$/.test(n) || /(mac|osx|macos)/.test(n)) return 'mac';
    if (/\.apk$/.test(n) || /android/.test(n)) return 'android';
    if (/\.(appimage|deb|rpm|x86_64)$/.test(n) || /linux/.test(n)) return 'linux';
    return 'other';
  }
  const platformName = id => (PLATFORMS.find(p => p[0] === id) || PLATFORMS[4])[1];

  $('downloadFiles').addEventListener('change', e => {
    for (const f of e.target.files) {
      if (f.size > MAX_FILE) { status(`${f.name} is ${mb(f.size)}. GitHub only takes files under 100 MB, so upload it somewhere else and add a link instead.`, 'error'); continue; }
      const platform = guessPlatform(f.name);
      downloads.push({ platform, label: platform === 'other' ? f.name : platformName(platform), file: f });
    }
    e.target.value = '';
    dirty = true;
    renderDownloads();
  });
  $('addLink').addEventListener('click', () => {
    let url;
    try { url = new URL($('linkUrl').value.trim()); } catch (e) { return status('that link is not a full web address (it should start with https://).', 'error'); }
    if (!/^https?:$/.test(url.protocol)) return status('links have to start with https://', 'error');
    downloads.push({ platform: guessPlatform(url.pathname), label: $('linkLabel').value.trim() || url.hostname, url: url.href });
    $('linkUrl').value = ''; $('linkLabel').value = '';
    dirty = true;
    renderDownloads();
  });
  function renderDownloads() {
    const list = $('downloadList');
    list.innerHTML = '';
    downloads.forEach(d => {
      const row = document.createElement('div');
      row.className = 'download-edit-row';
      const plat = document.createElement('select');
      PLATFORMS.forEach(([id, name]) => { const o = document.createElement('option'); o.value = id; o.textContent = name; plat.append(o); });
      plat.value = d.platform || 'other';
      plat.addEventListener('change', () => { d.platform = plat.value; dirty = true; });
      const label = document.createElement('input');
      label.className = 'editor-input';
      label.maxLength = 60;
      label.value = d.label || '';
      label.placeholder = 'button label';
      label.addEventListener('input', () => { d.label = label.value; dirty = true; });
      const what = document.createElement('span');
      what.className = 'what';
      what.textContent = d.file ? `${d.file.name} · ${mb(d.file.size)} · new` : d.via === 'release' ? `GitHub release · ${d.name} · ${mb(d.size || 0)}` : d.url ? `link: ${d.url}` : `${d.path.split('/').pop()} · ${mb(d.size || 0)} · published`;
      what.title = what.textContent;
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.textContent = 'remove';
      rm.addEventListener('click', () => { downloads = downloads.filter(x => x !== d); dirty = true; renderDownloads(); });
      row.append(plat, label, what, rm);
      list.append(row);
    });
  }

  // ---------- screenshots ----------
  $('shotFiles').addEventListener('change', e => {
    for (const f of e.target.files) {
      if (shots.length >= 8) { status('8 screenshots is the most a page shows.', 'error'); break; }
      if (f.size > 5 * 1024 * 1024) { status(`${f.name} is over 5 MB.`, 'error'); continue; }
      shots.push({ file: f, url: URL.createObjectURL(f) });
    }
    e.target.value = '';
    dirty = true;
    renderShots();
  });
  function renderShots() {
    const list = $('shotList');
    list.innerHTML = '';
    shots.forEach(sh => {
      const t = document.createElement('div');
      t.className = 'shot-thumb';
      t.style.backgroundImage = `url("${sh.url || liveUrl(editing.slug, sh.path, editing.updated)}")`;
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.textContent = '✕';
      rm.title = 'remove';
      rm.addEventListener('click', () => { shots = shots.filter(x => x !== sh); dirty = true; renderShots(); });
      t.append(rm);
      list.append(t);
    });
  }

  // a safe file name that isn't already used in that folder
  function uniqueName(name, taken) {
    const dot = name.lastIndexOf('.');
    let ext = dot > 0 ? name.slice(dot).toLowerCase().replace(/[^a-z0-9.]/g, '') : '';
    let stem = (dot > 0 ? name.slice(0, dot) : name).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+|-+$/g, '').slice(0, 80) || 'file';
    if (/\.tar$/i.test(stem)) { ext = '.tar' + ext; stem = stem.slice(0, -4); }
    let out = stem + ext, n = 2;
    while (taken.has(out.toLowerCase())) out = `${stem}-${n++}${ext}`;
    taken.add(out.toLowerCase());
    return out;
  }

  // ---------- address ----------
  $('title').addEventListener('input', () => {
    if (!editing && !$('slug').dataset.touched) { $('slug').value = slugify($('title').value); updateSlugHint(); }
  });
  $('slug').addEventListener('input', () => {
    $('slug').dataset.touched = $('slug').value ? '1' : '';
    const v = slugify($('slug').value);
    if ($('slug').value !== v && !/-$/.test($('slug').value)) $('slug').value = v;
    updateSlugHint();
  });
  function slugProblem(slug) {
    if (!slug) return 'pick an address.';
    if (!SLUG_RE.test(slug)) return 'use lowercase letters, numbers and dashes (not at the start or end).';
    if (editing) return '';
    if (RESERVED.has(slug)) return `missing.website/${slug} is kept for the site itself.`;
    if (games.some(g => g.slug === slug)) return `you already have a game at missing.website/${slug}/. edit that one instead.`;
    if (rootNames.has(slug) || rootNames.has(`${slug}.html`)) return `missing.website/${slug} is already a page on the site.`;
    return '';
  }
  function updateSlugHint() {
    const slug = $('slug').value.replace(/-+$/, '');
    const problem = slugProblem(slug);
    const hint = $('slugHint');
    if (editing) { hint.textContent = `published at missing.website/${slug}/ (the address can't change).`; hint.className = 'hint-line'; }
    else if (problem) { hint.textContent = problem; hint.className = 'hint-line bad'; }
    else { hint.textContent = `✓ it'll live at missing.website/${slug}/`; hint.className = 'hint-line good'; }
  }

  // ---------- publish ----------
  $('publishBtn').addEventListener('click', publish);
  async function publish() {
    if (busy) return;
    const slug = $('slug').value.replace(/-+$/, '');
    const title = $('title').value.trim();
    if (!title) return status('give the game a title first.', 'error');
    if (mode === 'write' && !code.value.trim()) return status('the code editor is empty.', 'error');
    if (mode === 'upload' && !uploads.length && !(editing && editing.source === 'upload')) return status('add the game files first.', 'error');
    if (mode === 'upload' && !$('entrySelect').value) return status('pick the page that starts the game.', 'error');
    if (mode === 'download' && !downloads.length) return status('add at least one download (a file or a link).', 'error');

    busy = true;
    $('publishBtn').disabled = true;
    try {
      status('checking access…');
      await verifyToken();
      const head = await getHead();
      await Promise.all([loadGames(), loadRoot(head.treeSha)]);
      const problem = slugProblem(slug);
      if (problem) throw new Error(problem);
      const existing = editing ? await listSlugFiles(head.treeSha, slug) : [];

      const writes = new Map();
      const keep = new Set();
      const play = p => `${slug}/play/${p}`;
      let entry;
      let source = mode;

      if (mode === 'write') {
        writes.set(play('index.html'), code.value);
        for (const x of extras) {
          if (x.file) writes.set(play(x.name), await fileBytes(x.file));
          else keep.add(play(x.name));
        }
        entry = 'play/index.html';
      } else if (mode === 'download' || mode === 'none') {
        entry = null;              // no web version: anything left in play/ gets removed
      } else if (uploads.length) {
        uploads.forEach(f => writes.set(play(f.path), f.bytes));
        entry = `play/${$('entrySelect').value}`;
      } else {
        existing.filter(p => p.startsWith(`${slug}/play/`)).forEach(p => keep.add(p));
        entry = `play/${$('entrySelect').value}`;
      }

      let coverName = null;
      if (cover) {
        coverName = `cover.${cover.ext}`;
        writes.set(`${slug}/${coverName}`, cover.bytes);
      } else if (editing && editing.cover && !coverRemoved) {
        coverName = editing.cover;
        keep.add(`${slug}/${coverName}`);
      }

      // downloads: new files go in <slug>/downloads/, links are stored as they are
      const takenDl = new Set(downloads.filter(d => d.path).map(d => d.path.split('/').pop().toLowerCase()));
      const dlMeta = [];
      for (const d of mode === 'none' ? [] : downloads) {
        const label = (d.label || '').trim() || platformName(d.platform);
        if (d.via === 'release') dlMeta.push({ label, platform: d.platform, url: d.url, via: 'release', name: d.name, size: d.size });
        else if (d.url) dlMeta.push({ label, platform: d.platform, url: d.url });
        else if (d.path) { keep.add(`${slug}/${d.path}`); dlMeta.push({ label, platform: d.platform, path: d.path, size: d.size }); }
        else {
          const path = `downloads/${uniqueName(d.file.name, takenDl)}`;
          writes.set(`${slug}/${path}`, await fileBytes(d.file));
          dlMeta.push({ label, platform: d.platform, path, size: d.file.size });
        }
      }
      const takenShots = new Set(shots.filter(x => x.path).map(x => x.path.split('/').pop().toLowerCase()));
      const shotPaths = [];
      for (const sh of shots) {
        if (sh.path) { keep.add(`${slug}/${sh.path}`); shotPaths.push(sh.path); continue; }
        const path = `shots/${uniqueName(sh.file.name, takenShots)}`;
        writes.set(`${slug}/${path}`, await fileBytes(sh.file));
        shotPaths.push(path);
      }

      const now = new Date().toISOString();
      const meta = {
        slug, title,
        tagline: $('tagline').value.trim(),
        description: $('description').value.trim(),
        controls: $('controls').value.trim(),
        tags: [...new Set($('tags').value.split(',').map(t => t.trim().toLowerCase()).filter(Boolean))].slice(0, 12),
        cover: coverName,
        width: Math.round(Math.min(3840, Math.max(160, Number($('width').value) || 960))),
        height: Math.round(Math.min(2160, Math.max(120, Number($('height').value) || 600))),
        autoplay: $('autoplay').checked,
        listed: $('listed').checked,
        kind: mode === 'download' ? 'download' : mode === 'none' ? 'none' : 'web',
        status: $('status').value,
        keyed: $('keyed').checked,
        expected: $('status').value === 'completed' ? '' : $('expected').value.trim(),
        entry, source,
        downloads: dlMeta,
        screenshots: shotPaths,
        published: (editing && games.find(g => g.slug === slug) || {}).published || now,
        updated: now
      };
      writes.set(`${slug}/index.html`, MadePage.buildGamePage(meta));
      games = [meta, ...games.filter(g => g.slug !== slug)];
      writes.set(GAMES_PATH, JSON.stringify(games, null, 2) + '\n');

      const hadFreeRelease = !!(editing && (editing.downloads || []).some(d => d.via === 'release'));
      const deletes = existing.filter(p => !writes.has(p) && !keep.has(p));
      await commit(`${editing ? 'Update' : 'Publish'} game: ${title}`, writes, deletes);

      clearTimeout(draftTimer);
      dirty = false;
      localStorage.removeItem(draftKey(editing && editing.slug));
      localStorage.removeItem(draftKey(slug));
      editing = meta;
      uploads = [];
      if (cover) localCoverUrl = cover.url;
      else if (!coverName) localCoverUrl = '';
      cover = null; coverRemoved = false;
      downloads = dlMeta.map(d => ({ ...d }));
      const shotUrls = shots.map(sh => sh.url);   // keep showing the local copies of new screenshots
      shots = shotPaths.map((path, i) => ({ path, url: shotUrls[i] }));
      renderDownloads(); renderShots();
      if (mode === 'write') extras = extras.map(x => ({ name: x.name, existing: true }));
      renderExtras();
      if (mode === 'upload') renderUploads([...writes.keys(), ...keep].filter(p => p.startsWith(`${slug}/play/`)).map(p => p.slice(slug.length + 6)));
      $('slug').disabled = true;
      $('editorEyebrow').textContent = `editing missing.website/${slug}/`;
      $('editorTitle').textContent = title;
      updateSlugHint();
      renderCover();
      renderList();
      if (!keysLoadedFor || keysLoadedFor !== slug) refreshKeys();
      if (hadFreeRelease && !dlMeta.some(d => d.via === 'release')) {
        // the parts were taken off the page, so stop the key server handing them out for free too
        MadeKeys.call(`/admin/release?slug=${slug}`, { token }).then(r => {
          if (r.release && r.release.access === 'everyone') return MadeKeys.call(`/admin/release?slug=${slug}`, { method: 'DELETE', token });
        }).then(() => refreshKeys()).catch(() => {});
      }
      setStatus($('publishStatus'), 'published! waiting for GitHub Pages to put it live (usually a minute or two). the link shows up here when it is.', 'success');
      waitUntilLive(slug, now);
    } catch (e) {
      status(e.message, 'error');
    } finally {
      busy = false;
      $('publishBtn').disabled = false;
    }
  }

  // ---------- keys & locked builds (straight to the key server, separate from publishing) ----------
  let keysLoadedFor = '';
  const keysStatus = (t, k) => setStatus($('keysStatus'), t, k);
  const PLATFORM_LABELS = { windows: 'Windows', mac: 'macOS', linux: 'Linux', android: 'Android', other: 'other' };

  async function refreshKeys() {
    keysLoadedFor = '';
    $('newKeysBox').hidden = true;
    $('keysOffline').hidden = true;
    keysStatus('');
    if (!editing) {
      $('keysBody').hidden = true;
      keysStatus('publish the page first, then keys and locked builds can be added here.');
      return;
    }
    const slug = editing.slug;
    keysStatus('checking the key server…');
    try {
      const [files, keys, rel] = await Promise.all([
        MadeKeys.call(`/admin/files?slug=${slug}`, { token }),
        MadeKeys.call(`/admin/keys?slug=${slug}`, { token }),
        MadeKeys.call(`/admin/release?slug=${slug}`, { token }).catch(e => ({ release: null, error: e.message }))
      ]);
      if (!editing || editing.slug !== slug) return;
      keysLoadedFor = slug;
      $('keysBody').hidden = false;
      renderLocked(files.files.filter(f => f.source !== 'release'));
      renderKeyList(keys.keys);
      renderRelease(rel.release);
      keysStatus(rel.error ? `releases: ${rel.error}` : '');
    } catch (e) {
      $('keysBody').hidden = true;
      $('keysOffline').hidden = false;
      $('keysOffline').textContent = e.offline
        ? "the key server isn't reachable. if it hasn't been set up yet, see keys-worker/README.md in the website repository."
        : e.message;
      keysStatus('');
    }
  }

  function renderLocked(files) {
    const list = $('lockedList');
    list.innerHTML = '';
    if (!files.length) { const p = document.createElement('p'); p.className = 'hint-line'; p.textContent = 'no locked builds yet.'; list.append(p); return; }
    files.forEach(f => {
      const row = document.createElement('div');
      row.className = 'download-edit-row';
      const plat = document.createElement('span');
      plat.textContent = PLATFORM_LABELS[f.platform] || f.platform;
      const label = document.createElement('span');
      label.textContent = f.label || '(no label)';
      const what = document.createElement('span');
      what.className = 'what';
      what.textContent = `${f.name} · ${mb(f.size)} · ${String(f.uploaded).slice(0, 10)}`;
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.textContent = 'delete';
      rm.addEventListener('click', async () => {
        if (!confirm(`Delete ${f.name}? People who own the game won't be able to download it any more.`)) return;
        try {
          await MadeKeys.call(`/admin/files?slug=${editing.slug}&name=${encodeURIComponent(f.name)}`, { method: 'DELETE', token });
          keysStatus(`deleted ${f.name}.`, 'success');
          refreshKeys();
        } catch (e) { keysStatus(e.message, 'error'); }
      });
      row.append(plat, label, what, rm);
      list.append(row);
    });
  }

  $('lockedFile').addEventListener('change', async e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f || !editing) return;
    try {
      await MadeKeys.uploadLocked(token, editing.slug, f, {
        label: $('lockedLabel').value.trim(),
        platform: $('lockedPlatform').value,
        onProgress: (p, note) => keysStatus(`uploading ${f.name}… ${Math.round(p * 100)}%${note ? ` · ${note}` : ''}`)
      });
      $('lockedLabel').value = '';
      keysStatus(`uploaded ${f.name}. everyone who owns the game can download it now.`, 'success');
      if (!$('keyed').checked) keysStatus(`uploaded ${f.name}. tick "show a 'have a key? redeem it' button" above and publish, so people can find where to redeem.`, 'success');
      const files = await MadeKeys.call(`/admin/files?slug=${editing.slug}`, { token });
      renderLocked(files.files.filter(f => f.source !== 'release'));
    } catch (err) {
      keysStatus(err.message, 'error');
    }
  });

  function renderKeyList(keys) {
    const list = $('keyList');
    list.innerHTML = '';
    if (!keys.length) { const p = document.createElement('p'); p.className = 'hint-line'; p.textContent = 'no keys yet.'; list.append(p); return; }
    const used = keys.filter(k => k.claimedBy && !k.revoked).length;
    const head = document.createElement('p');
    head.className = 'hint-line';
    head.textContent = `${keys.length} keys · ${used} redeemed · ${keys.filter(k => !k.claimedBy && !k.revoked).length} unused`;
    list.append(head);
    keys.forEach(k => {
      const row = document.createElement('div');
      row.className = 'key-row';
      const code = document.createElement('code');
      code.textContent = `${k.prefix}-•••••`;
      code.title = 'only the start of a key is kept, so it can be told apart';
      const st = document.createElement('span');
      if (k.revoked) { st.className = 'revoked'; st.textContent = 'revoked'; }
      else if (k.claimedBy) { st.className = 'used'; st.textContent = `redeemed by ${k.claimedBy}`; }
      else st.textContent = 'not redeemed yet';
      const note = document.createElement('span');
      note.textContent = `${k.note || ''}${k.note ? ' · ' : ''}made ${String(k.created).slice(0, 10)}`;
      const rv = document.createElement('button');
      rv.type = 'button';
      rv.textContent = k.revoked ? '' : 'revoke';
      rv.disabled = k.revoked;
      if (!k.revoked) rv.addEventListener('click', async () => {
        const msg = k.claimedBy ? `Revoke ${k.prefix}-…? It also takes the game out of ${k.claimedBy}'s library.` : `Revoke ${k.prefix}-…? It will stop working.`;
        if (!confirm(msg)) return;
        try {
          await MadeKeys.call('/admin/keys/revoke', { method: 'POST', token, body: { slug: editing.slug, id: k.id } });
          const res = await MadeKeys.call(`/admin/keys?slug=${editing.slug}`, { token });
          renderKeyList(res.keys);
          keysStatus('key revoked.', 'success');
        } catch (e) { keysStatus(e.message, 'error'); }
      });
      row.append(code, st, note, rv);
      list.append(row);
    });
  }

  $('makeKeys').addEventListener('click', async () => {
    if (!editing) return;
    const count = Math.floor(Number($('keyCount').value));
    if (!(count >= 1 && count <= 200)) return keysStatus('make between 1 and 200 keys at a time.', 'error');
    $('makeKeys').disabled = true;
    keysStatus('making keys…');
    try {
      const res = await MadeKeys.call('/admin/keys', { method: 'POST', token, body: { slug: editing.slug, count, note: $('keyNote').value.trim() } });
      $('newKeys').value = res.keys.join('\n');
      $('newKeysBox').hidden = false;
      $('keyNote').value = '';
      keysStatus(`made ${res.keys.length} key${res.keys.length > 1 ? 's' : ''}.`, 'success');
      const list = await MadeKeys.call(`/admin/keys?slug=${editing.slug}`, { token });
      renderKeyList(list.keys);
      if (!$('keyed').checked) keysStatus(`made ${res.keys.length} keys. tick "show a 'have a key? redeem it' button" above and publish, so people know where to redeem.`, 'success');
    } catch (e) {
      keysStatus(e.message, 'error');
    } finally {
      $('makeKeys').disabled = false;
    }
  });
  $('copyKeys').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('newKeys').value); keysStatus('copied.', 'success'); }
    catch (e) { $('newKeys').select(); keysStatus('press ctrl/⌘+c to copy the selected keys.'); }
  });
  $('saveKeys').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([$('newKeys').value + '\n'], { type: 'text/plain' }));
    a.download = `${editing ? editing.slug : 'game'}-keys-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
  });

  // ---------- big builds from GitHub releases ----------
  // Parts of a split archive (game.7z.001, game.part1.rar, game.zip.002...) get "part 1 of 8" labels.
  function partLabels(assets) {
    const parts = assets.filter(a => /\.(\d{3})$|\.part\d+\.rar$|\.z\d{2}$/i.test(a.name));
    return assets.map(a => {
      const i = parts.indexOf(a);
      return i >= 0 && parts.length > 1 ? `Part ${i + 1} of ${parts.length}` : '';
    });
  }

  async function openReleasePicker(box, access) {
    const slug = editing ? editing.slug : $('slug').value.replace(/-+$/, '');
    if (!SLUG_RE.test(slug)) return status('pick the game\'s address first.', 'error');
    if (!box.hidden) { box.hidden = true; return; }
    box.hidden = false;
    box.textContent = 'loading releases from your builds repository…';
    let data;
    try { data = await MadeKeys.call('/admin/releases', { token }); }
    catch (e) { box.textContent = e.offline ? "the key server isn't reachable, so releases can't be listed." : e.message; return; }
    box.innerHTML = '';
    const intro = document.createElement('p');
    intro.className = 'hint-line';
    intro.style.margin = '0';
    intro.textContent = data.releases.length
      ? `releases in ${data.repo}. ${access === 'everyone' ? 'every file in the one you pick becomes a free download button on the page.' : 'only people who own the game (with a key) can download its files.'}`
      : `${data.repo} has no releases yet. make one on GitHub, drag the game's parts into it, then come back.`;
    box.append(intro);
    if (!data.releases.length) return;
    const pick = document.createElement('select');
    data.releases.forEach(r => {
      const o = document.createElement('option');
      o.value = r.tag;
      o.textContent = `${r.name}${r.name !== r.tag ? ` (${r.tag})` : ''} · ${r.assets} file${r.assets === 1 ? '' : 's'} · ${mb(r.size)}${r.draft ? ' · draft' : ''}`;
      pick.append(o);
    });
    const plat = document.createElement('select');
    Object.entries(PLATFORM_LABELS).forEach(([id, name]) => { const o = document.createElement('option'); o.value = id; o.textContent = name; plat.append(o); });
    const label = document.createElement('input');
    label.className = 'editor-input';
    label.placeholder = 'label (optional), e.g. Windows · full game';
    label.maxLength = 60;
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'editor-button';
    go.textContent = access === 'everyone' ? 'add its files as free downloads' : 'use it as the locked build';
    go.addEventListener('click', async () => {
      go.disabled = true;
      try {
        const res = await MadeKeys.call('/admin/release', { method: 'POST', token, body: { slug, tag: pick.value, access, platform: plat.value, label: label.value.trim() } });
        box.hidden = true;
        if (access === 'everyone') {
          const labels = partLabels(res.release.assets);
          downloads = downloads.filter(d => d.via !== 'release');
          res.release.assets.forEach((a, i) => downloads.push({
            platform: plat.value,
            label: [label.value.trim(), labels[i]].filter(Boolean).join(' · ') || a.name,
            url: MadeKeys.downloadUrl(slug, a.name), via: 'release', name: a.name, size: a.size
          }));
          dirty = true;
          renderDownloads();
          status(`added ${res.release.assets.length} file${res.release.assets.length === 1 ? '' : 's'} from ${pick.value}. publish to put the download buttons on the page.`, 'success');
        } else {
          keysStatus(`${pick.value} is now the locked build. people who own the game see its files in their library.`, 'success');
        }
        refreshKeys();
      } catch (e) {
        (access === 'everyone' ? status : keysStatus)(e.message, 'error');
      } finally {
        go.disabled = false;
      }
    });
    box.append(pick, plat, label, go);
  }
  $('relPickFree').addEventListener('click', () => openReleasePicker($('relPickerFree'), 'everyone'));
  $('relPickKeys').addEventListener('click', () => openReleasePicker($('relPickerKeys'), 'keys'));

  function renderRelease(rel) {
    const box = $('relCurrent');
    box.innerHTML = '';
    if (!rel) return;
    const div = document.createElement('div');
    div.className = 'rel-now';
    const head = document.createElement('div');
    head.innerHTML = `<strong></strong> · ${rel.access === 'everyone' ? 'free for everyone (download buttons on the page)' : 'keys only (in owners\' libraries)'}`;
    head.querySelector('strong').textContent = `release ${rel.tag}`;
    div.append(head);
    if (!rel.found) {
      const warn = document.createElement('div');
      warn.style.color = '#d08e8e';
      warn.textContent = "that release isn't in the builds repository any more, so nothing can be downloaded from it.";
      div.append(warn);
    }
    (rel.assets || []).forEach(a => { const line = document.createElement('div'); line.textContent = `${a.name} · ${mb(a.size)}`; div.append(line); });
    const stop = document.createElement('button');
    stop.type = 'button';
    stop.className = 'text-button';
    stop.textContent = 'stop using this release';
    stop.addEventListener('click', async () => {
      if (!confirm(rel.access === 'everyone' ? 'Stop the free downloads from this release? Remove its download buttons and publish too.' : 'Stop using this release? Owners will no longer see its files in their library.')) return;
      try {
        await MadeKeys.call(`/admin/release?slug=${editing.slug}`, { method: 'DELETE', token });
        if (rel.access === 'everyone') { downloads = downloads.filter(d => d.via !== 'release'); renderDownloads(); dirty = true; }
        keysStatus('stopped using that release.' + (rel.access === 'everyone' ? ' publish to take the download buttons off the page.' : ''), 'success');
        refreshKeys();
      } catch (e) { keysStatus(e.message, 'error'); }
    });
    div.append(stop);
    box.append(div);
  }

  // Checks the page every few seconds until GitHub Pages serves this exact version, then gives the link.
  // Opening the page sooner would show "not found", and the browser would remember that for hours.
  let liveCheck = 0;
  async function waitUntilLive(slug, updated) {
    const mine = ++liveCheck;
    const started = Date.now();
    while (mine === liveCheck && Date.now() - started < 10 * 60 * 1000) {
      await new Promise(r => setTimeout(r, 6000));
      if (mine !== liveCheck) return;
      try {
        const res = await fetch(`/${slug}/index.html?live-check=${Date.now()}`, { cache: 'no-store' });
        if (res.ok && (await res.text()).includes(`content="${updated}"`)) {
          if (!editing || editing.slug !== slug) return;
          const st = $('publishStatus');
          setStatus(st, "it's live: ", 'success');
          const a = document.createElement('a');
          a.href = `/${slug}/`;
          a.target = '_blank';
          a.textContent = `missing.website/${slug}/ ↗`;
          st.append(a);
          return;
        }
      } catch (e) { /* offline for a moment: keep trying */ }
    }
    if (mine === liveCheck && editing && editing.slug === slug) {
      status("published, but GitHub Pages hasn't put it live after 10 minutes. it usually catches up; check the repository's Actions tab if it doesn't.");
    }
  }

  addEventListener('beforeunload', () => saveDraft(false));

  // ---------- start ----------
  if (token) {
    $('authPanel').hidden = true;
    signIn();
  }
})();
