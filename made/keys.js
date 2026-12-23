// Talks to the key server (keys.missing.website, the keys-worker folder): accounts, libraries,
// redeeming keys and downloads. Used by /made/library.html and the studio.
(function () {
  // localStorage "madeKeysApi" points this at a test copy of the key server
  const API = (function () { try { return localStorage.getItem('madeKeysApi') || 'https://keys.missing.website'; } catch (e) { return 'https://keys.missing.website'; } })();

  async function call(path, { method = 'GET', body, token, raw } = {}) {
    let res;
    try {
      res = await fetch(API + path, {
        method,
        credentials: 'include',
        headers: { ...(body && !raw ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: raw ? body : body ? JSON.stringify(body) : undefined
      });
    } catch (e) {
      const err = new Error("couldn't reach the key server. it may not be set up yet, or you're offline.");
      err.offline = true;
      throw err;
    }
    let data = {};
    try { data = await res.json(); } catch (e) {}
    if (!res.ok || data.ok === false) {
      const err = new Error(data.message || `the key server answered ${res.status}.`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  const downloadUrl = (slug, name) => `${API}/download?slug=${encodeURIComponent(slug)}&name=${encodeURIComponent(name)}`;

  // Owner uploads go in 20 MB pieces (up to 200 GB a file). A piece that fails is tried again a few
  // times before the upload gives up, so a short drop in the connection doesn't lose the whole thing.
  async function uploadLocked(token, slug, file, { label, platform, onProgress } = {}) {
    const CHUNK = 20 * 1024 * 1024;
    const start = await call('/admin/upload/start', { method: 'POST', token, body: { slug, name: file.name, label, platform, type: file.type } });
    const parts = [];
    try {
      const total = Math.max(1, Math.ceil(file.size / CHUNK));
      for (let i = 0; i < total; i++) {
        const piece = file.slice(i * CHUNK, Math.min(file.size, (i + 1) * CHUNK));
        const q = `?key=${encodeURIComponent(start.key)}&uploadId=${encodeURIComponent(start.uploadId)}&part=${i + 1}`;
        let done;
        for (let attempt = 1; ; attempt++) {
          try {
            done = await call('/admin/upload/part' + q, { method: 'PUT', token, body: piece, raw: true });
            break;
          } catch (e) {
            if (attempt >= 4 || (e.status && e.status < 500)) {
              e.message = `piece ${i + 1} of ${total} wouldn't upload: ${e.offline ? 'the connection to the key server dropped or it refused the piece' : e.message}. nothing was saved; try again.`;
              throw e;
            }
            if (onProgress) onProgress(i / total, `piece ${i + 1} failed, trying again (${attempt} of 3)…`);
            await new Promise(r => setTimeout(r, 2000 * attempt));
          }
        }
        parts.push({ partNumber: done.partNumber, etag: done.etag });
        if (onProgress) onProgress((i + 1) / total);
      }
      await call('/admin/upload/finish', { method: 'POST', token, body: { key: start.key, uploadId: start.uploadId, parts } });
    } catch (e) {
      call('/admin/upload/abort', { method: 'POST', token, body: { key: start.key, uploadId: start.uploadId } }).catch(() => {});
      throw e;
    }
  }

  window.MadeKeys = { API, call, downloadUrl, uploadLocked };
})();
