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

  async function importFile(file) {
    let dur = 0, pk = [];
    try {
      const c = new (self.AudioContext || self.webkitAudioContext)(), a = await c.decodeAudioData(await file.arrayBuffer()), d = a.getChannelData(0), w = Math.floor(d.length / 140) || 1;
      dur = a.duration;
      for (let i = 0; i < 140; i++) { let m = 0; for (let j = i * w; j < (i + 1) * w; j += 40) m = Math.max(m, Math.abs(d[j] || 0)); pk.push(+Math.min(1, m * 1.3).toFixed(2)); }
      c.close();
    } catch { throw new Error(`${file.name} is not a sound file this browser can read.`); }
    const id = 'v-' + Store.uid(), name = `${id}.${ext(file.type || file.name)}`;
    await Sync.addMedia(name, file);
    return Store.put({ id, t: 'voice', name: file.name.replace(/\.[^.]+$/, ''), blob: name, dur, cr: file.lastModified || Date.now(), peaks: pk });
  }
  return { start, pause, resume, stop, assemble, importFile, active: () => !!mr, paused: () => mr?.state === 'paused' };
})();
