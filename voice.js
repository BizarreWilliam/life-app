// Recorder. Sound is written to storage every second, so a crash, a call or a locked screen cannot lose what was already recorded.
'use strict';
const Voice = (() => {
  let mr = null, stream = null, ctx = null, an = null, lock = null, raf = 0, id = '', n = 0, peaks = [], secs = 0, t0 = 0, mime = '', cb = {}, writes = Promise.resolve(), stopping = null;
  const ext = m => /mp4|m4a|aac/.test(m) ? 'm4a' : /webm/.test(m) ? 'webm' : /mpeg|mp3/.test(m) ? 'mp3' : /wav/.test(m) ? 'wav' : /ogg/.test(m) ? 'ogg' : 'm4a';
  const elapsed = () => secs + (mr?.state === 'recording' ? (performance.now() - t0) / 1000 : 0);
  const wake = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch {} };
  const save = () => Store.set('rec', { id, n, mime, secs: elapsed(), peaks: [...peaks], cr: Store.kv('rec')?.cr || Date.now() });

  async function start(callbacks) {
    if (mr) return;
    if (!navigator.mediaDevices?.getUserMedia || !self.MediaRecorder) throw new Error('This browser cannot record sound here.');
    cb = callbacks;
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
    // AAC in mp4 plays on both iPhone and Windows, so it comes first.
    mime = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(m => MediaRecorder.isTypeSupported(m)) || '';
    mr = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 96000 });
    mime = (mr.mimeType || mime || 'audio/mp4').split(';')[0];
    id = 'v-' + Store.uid(); n = 0; peaks = []; secs = 0; writes = Promise.resolve(); Store.set('rec', null);
    mr.ondataavailable = e => {
      if (!e.data.size) return;
      const name = `part-${id}-${n++}`;
      writes = writes.then(() => Store.putBlob(name, e.data)).then(save).catch(err => { console.error(err); cb.warn?.('This device is out of space, so the end of the recording may be missing.'); });
    };
    mr.onerror = () => stop();
    stream.getAudioTracks()[0].onended = () => { if (mr) stop('The microphone was taken by another app. What you recorded is saved.'); };
    stream.getAudioTracks()[0].onmute = () => { if (mr?.state === 'recording') { pause(); cb.warn?.('Recording paused because the phone took the microphone. Tap Resume to go on.'); } };
    mr.start(1000); t0 = performance.now(); wake();
    try {
      ctx = new (self.AudioContext || self.webkitAudioContext)(); an = ctx.createAnalyser(); an.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(an); ctx.resume();
    } catch {}
    const buf = new Uint8Array(1024); let last = 0;
    const tick = now => {
      raf = requestAnimationFrame(tick);
      if (now - last < 80) return; last = now;
      if (mr?.state === 'recording' && an) { an.getByteTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v - 128)); peaks.push(Math.min(1, m / 90)); }
      cb.tick?.(elapsed(), peaks, mr?.state);
    };
    raf = requestAnimationFrame(tick);
  }
  function pause() { if (mr?.state === 'recording') { secs = elapsed(); mr.pause(); cb.state?.('paused'); } }
  function resume() { if (mr?.state === 'paused') { mr.resume(); t0 = performance.now(); ctx?.resume(); wake(); cb.state?.('recording'); } }
  function stop(why) {
    if (stopping) return stopping;
    if (!mr) return Promise.resolve(null);
    const m = mr; secs = elapsed();
    stopping = (async () => {
      if (m.state !== 'inactive') await new Promise(ok => { m.onstop = ok; m.stop(); setTimeout(ok, 3000); });
      mr = null; cancelAnimationFrame(raf); stream.getTracks().forEach(t => { t.onended = t.onmute = null; t.stop(); }); ctx?.close().catch(() => {}); lock?.release?.().catch(() => {}); ctx = an = lock = null;
      await writes;
      save();
      const rec = await assemble();
      stopping = null; cb.done?.(rec, why);
      return rec;
    })();
    return stopping;
  }
  const thin = (p, k = 140) => { if (p.length <= k) return p.map(v => +v.toFixed(2)); const o = [], w = p.length / k; for (let i = 0; i < k; i++) o.push(+Math.max(...p.slice(Math.floor(i * w), Math.max(Math.floor(i * w) + 1, Math.floor((i + 1) * w)))).toFixed(2)); return o; };

  // Joins the saved pieces into one memo. Also run at start-up to rescue an interrupted recording.
  async function assemble() {
    const s = Store.kv('rec'); if (!s) return null;
    const parts = [];
    for (let i = 0; i < s.n; i++) { const b = await Store.getBlob(`part-${s.id}-${i}`); if (b) parts.push(b); }
    let rec = null;
    if (parts.length) {
      const name = `${s.id}.${ext(s.mime)}`;
      await Sync.addMedia(name, new Blob(parts, { type: s.mime }));
      rec = Store.put({ id: s.id, t: 'voice', name: nextName(), blob: name, dur: s.secs, cr: s.cr, peaks: thin(s.peaks) });
    }
    Store.set('rec', null);
    for (let i = 0; i < s.n; i++) await Store.delBlob(`part-${s.id}-${i}`);
    return rec;
  }
  const nextName = () => { const used = new Set(Store.all('voice').map(v => v.name)); let i = 1; while (used.has(i > 1 ? 'New Recording ' + i : 'New Recording')) i++; return i > 1 ? 'New Recording ' + i : 'New Recording'; };

  // Phone recordings carry their real recording time and length inside the file (the "mvhd" box of mp4/m4a).
  async function mp4Info(file) {
    try {
      const view = async (a, n) => new DataView(await file.slice(a, a + n).arrayBuffer()), tag = (v, o) => String.fromCharCode(...[0, 1, 2, 3].map(i => v.getUint8(o + i)));
      for (let at = 0, guard = 0; at + 8 <= file.size && guard < 200; guard++) {
        const v = await view(at, 16); let size = v.getUint32(0), head = 8;
        if (size === 1) { size = Number(v.getBigUint64(8)); head = 16; }
        if (size === 0) size = file.size - at; if (size < head) return {};
        if (tag(v, 4) !== 'moov') { at += size; continue; }
        const m = await view(at + head, Math.min(size - head, 4096));
        for (let o = 0; o + 8 <= m.byteLength;) {
          const n = m.getUint32(o); if (n < 8) return {};
          if (tag(m, o + 4) === 'mvhd') {
            const b = o + 8, long = m.getUint8(b) === 1;
            const made = long ? Number(m.getBigUint64(b + 4)) : m.getUint32(b + 4), scale = m.getUint32(b + (long ? 20 : 12)), len = long ? Number(m.getBigUint64(b + 24)) : m.getUint32(b + 16);
            const t = (made - 2082844800) * 1000; // counted from 1904
            return { made: t > Date.UTC(2007, 0) && t < Date.now() + 864e5 ? t : 0, dur: scale ? len / scale : 0 };
          }
          o += n;
        }
        return {};
      }
    } catch {}
    return {};
  }
  const lengthOf = file => new Promise(ok => { const a = new Audio(), u = URL.createObjectURL(file), end = v => { clearTimeout(t); a.removeAttribute('src'); URL.revokeObjectURL(u); ok(v); }, t = setTimeout(() => end(0), 6000); a.preload = 'metadata'; a.onloadedmetadata = () => end(isFinite(a.duration) ? a.duration : 0); a.onerror = () => end(-1); a.src = u; });

  // Returns { rec, how }: 'new', 'had' (this same file is already in the list) or 'back' (it had been deleted here, so it is restored).
  let ictx = null;
  async function importFile(file) {
    if (file.size > 240e6) throw new Error(`${file.name} is over 240 MB, which is too big for the app.`);
    const base = file.name.replace(/\.[^.]+$/, ''), e = (file.name.match(/\.(\w+)$/) || [, ''])[1].toLowerCase();
    const type = /^audio\//.test(file.type) ? file.type : /m4a|mp4|aac|qta|mov/.test(e) ? 'audio/mp4' : e === 'mp3' ? 'audio/mpeg' : e === 'wav' ? 'audio/wav' : file.type;
    const info = await mp4Info(file); let dur = info.dur || 0, peaks = [];
    const known = async d => {
      // The file's own name counts too: a "copy" made in Voice Memos has the same size and length but is a separate entry there.
      const l = Store.all('voice').filter(v => v.src && v.src.size === file.size && Math.abs(v.dur - d) < .5 && (v.src.name ?? v.name) === base), v = l.find(v => !v.trash) || l[0];
      if (!v) return null;
      if (!await Store.getBlob(v.blob)) await Sync.addMedia(v.blob, new Blob([file], { type })); // the entry is here but its sound is not
      return v.trash ? { rec: Store.put({ id: v.id, trash: 0 }), how: 'back' } : { rec: v, how: 'had' };
    };
    const seen = dur && await known(dur); if (seen) return seen;
    // Drawing the wave needs the whole sound unpacked in memory, about 40 times its size, so long recordings skip it.
    if (file.size < 6e6) try {
      ictx ||= new (self.AudioContext || self.webkitAudioContext)();
      const a = await ictx.decodeAudioData(await file.arrayBuffer()), d = a.getChannelData(0), w = Math.floor(d.length / 140) || 1;
      dur = a.duration;
      for (let i = 0; i < 140; i++) { let m = 0; for (let j = i * w; j < (i + 1) * w; j += 40) m = Math.max(m, Math.abs(d[j] || 0)); peaks.push(+Math.min(1, m * 1.3).toFixed(2)); }
    } catch {}
    if (!peaks.length) { const l = await lengthOf(new Blob([file], { type })); if (l < 0) throw new Error(`${file.name} is not a sound file this browser can read.`); dur ||= l; }
    const again = await known(dur); if (again) return again;
    const id = 'v-' + Store.uid(), name = `${id}.${ext(type || e)}`;
    await Sync.addMedia(name, new Blob([file], { type }));
    return { rec: Store.put({ id, t: 'voice', name: base, blob: name, dur, cr: Math.min(info.made || Infinity, file.lastModified || Date.now()), peaks, src: { size: file.size, name: base } }), how: 'new' };
  }
  return { start, pause, resume, stop, assemble, importFile, active: () => !!mr, paused: () => mr?.state === 'paused' };
})();
