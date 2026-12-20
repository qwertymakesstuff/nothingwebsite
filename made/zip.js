// Tiny .zip reader for the studio: turns an uploaded zip into [{ path, bytes }].
// Handles stored and deflated entries (what every normal zip tool writes) using the
// browser's built-in DecompressionStream, so no library is needed.
(function () {
  function u16(v, o) { return v.getUint16(o, true); }
  function u32(v, o) { return v.getUint32(o, true); }

  async function inflateRaw(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function readZip(file) {
    const buf = new Uint8Array(await file.arrayBuffer());
    const view = new DataView(buf.buffer);

    // find the end-of-central-directory record (it sits in the last 64 KB)
    let eocd = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) {
      if (u32(view, i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error(`${file.name} doesn't look like a zip file.`);

    const count = u16(view, eocd + 10);
    let ptr = u32(view, eocd + 16);
    const decoder = new TextDecoder();
    const out = [];

    for (let n = 0; n < count; n++) {
      if (u32(view, ptr) !== 0x02014b50) throw new Error('the zip file is damaged.');
      const flags = u16(view, ptr + 8);
      const method = u16(view, ptr + 10);
      const compSize = u32(view, ptr + 20);
      const nameLen = u16(view, ptr + 28);
      const extraLen = u16(view, ptr + 30);
      const commentLen = u16(view, ptr + 32);
      const localOffset = u32(view, ptr + 42);
      const name = decoder.decode(buf.subarray(ptr + 46, ptr + 46 + nameLen));
      ptr += 46 + nameLen + extraLen + commentLen;

      if (name.endsWith('/')) continue;                         // folder entry
      if (name.startsWith('__MACOSX/') || /(^|\/)\.DS_Store$/.test(name)) continue;
      if (flags & 1) throw new Error('password-protected zips are not supported.');

      const lNameLen = u16(view, localOffset + 26);
      const lExtraLen = u16(view, localOffset + 28);
      const start = localOffset + 30 + lNameLen + lExtraLen;
      const raw = buf.subarray(start, start + compSize);

      let bytes;
      if (method === 0) bytes = raw.slice();
      else if (method === 8) bytes = await inflateRaw(raw);
      else throw new Error(`${name} uses a zip compression this page can't read (method ${method}).`);
      out.push({ path: name, bytes });
    }
    return out;
  }

  window.MadeZip = { readZip };
})();
