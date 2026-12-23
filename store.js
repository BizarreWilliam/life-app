// Local-first storage. Every change is written to IndexedDB at once; OneDrive sync runs on top.
// All content is "records": {id, t: type, m: modified-ms, del?: 1, ...fields}
'use strict';
const Store = (() => {
  const recs = new Map(), kv = new Map(), memBlobs = new Map(), subs = new Set();
  let db = null;
  // Database writes started while the page is being closed can be thrown away by the browser.
  // Those also go to a small synchronous journal, replayed at the next start.
  let closing = false;
  const whileClosing = f => { closing = true; try { f(); } finally { closing = false; } };
  const chan = 'BroadcastChannel' in self ? new BroadcastChannel('life') : null;

  const wrap = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  function openDb() {
    return new Promise((ok, no) => {
      const r = indexedDB.open('life', 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('recs', { keyPath: 'id' });
        r.result.createObjectStore('blobs');
        r.result.createObjectStore('kv');
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
  }
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const st = (name, mode = 'readwrite') => { if (!db) throw new DOMException('Storage is closed', 'InvalidStateError'); return db.transaction(name, mode).objectStore(name); };
  const emit = e => subs.forEach(f => f(e));
  // Small synchronous storage: second home for text when the database is unavailable.
  const local = (() => { try { localStorage.setItem('life.test', '1'); localStorage.removeItem('life.test'); return true; } catch { return false; } })();
  let why = '', loaded = false, attaching = null;

  // iPhones sometimes fail to open the database at launch, never answer, or drop it while the app is in the
  // background. So opening is retried, and a lost connection is reopened with everything held in memory written back.
  async function openRetry(tries) {
    for (let i = 0; i < tries; i++) {
      let late = false;
      try {
        return await Promise.race([
          openDb().then(d => { if (late) d.close(); return d; }),
          pause(3000).then(() => { late = true; throw new DOMException('No answer from storage', 'TimeoutError'); })
        ]);
      } catch (e) { why = `${e?.name || 'Error'}: ${e?.message || e}`; console.warn('storage open', why); await pause(250 * (i + 1)); }
    }
    return null;
  }
  function attach(tries) {
    return attaching ||= (async () => {
      try {
        const d = await openRetry(tries); if (!d) return false;
        const old = await wrap(d.transaction('recs').objectStore('recs').getAll());
        const s = d.transaction('kv').objectStore('kv'), [ks, vs] = await Promise.all([wrap(s.getAllKeys()), wrap(s.getAll())]);
        db = d; why = '';
        d.onclose = () => lost(d); d.onversionchange = () => { d.close(); lost(d); };
        const stored = new Map(old.map(r => [r.id, r]));
        const newer = [...recs.values()].filter(r => r.m > (stored.get(r.id)?.m || 0));
        for (const r of old) if (r.m > (recs.get(r.id)?.m || 0)) recs.set(r.id, r);
        const mine = new Map(kv); ks.forEach((k, i) => { if (!loaded || !mine.has(k)) kv.set(k, vs[i]); });
        if (!loaded && mine.size) for (const q of ['upq', 'delq']) if (mine.get(q)) kv.set(q, [...new Set([...(kv.get(q) || []), ...mine.get(q)])]);
        loaded = true;
        if (newer.length) { const w = st('recs'); newer.forEach(r => w.put(r)); kv.set('seq', (kv.get('seq') || 0) + 1); }
        const w = st('kv'); kv.forEach((v, k) => w.put(v, k));
        for (const [n, v] of [...memBlobs]) { await wrap(st('blobs').put(v, n)); memBlobs.delete(n); }
        return true;
      } catch (e) { why = `${e?.name || 'Error'}: ${e?.message || e}`; db = null; return false; }
      finally { attaching = null; }
    })();
  }
  async function lost(d) {
    if (d && db !== d) return;
    db = null;
    if (await attach(4)) emit({ remote: true, storage: true }); else emit({ storage: true });
  }
  function fail(e) {
    if (e?.name === 'QuotaExceededError') { emit({ error: 'This device is out of space for the app, so the last change was not saved here.' }); return; }
    console.warn('storage write', e); lost(db);
  }
  function journal(list) {
    if (!local) return;
    try {
      const j = new Map(JSON.parse(localStorage.getItem('life.journal') || '[]').map(r => [r.id, r]));
      list.forEach(r => j.set(r.id, r)); localStorage.setItem('life.journal', JSON.stringify([...j.values()]));
    } catch (e) { emit({ error: 'This device could not save the last change. Its storage may be full.' }); }
  }

  async function init() {
    if (local && !localStorage.getItem('life.device')) localStorage.setItem('life.device', uid());
    await attach(3);
    if (local) try {
      const j = JSON.parse(localStorage.getItem('life.journal') || '[]').filter(r => r.m > (recs.get(r.id)?.m || 0));
      if (j.length) { j.forEach(r => recs.set(r.id, r)); if (db) await wrap(j.map(r => st('recs').put(r)).pop()); set('seq', (kv.get('seq') || 0) + 1); }
      if (db) localStorage.removeItem('life.journal');
    } catch (e) { console.warn('journal', e); }
    if (!kv.get('device')) set('device', (local && localStorage.getItem('life.device')) || uid());
    if (chan) chan.onmessage = ({ data }) => {
      if (data.recs) { data.recs.forEach(r => recs.set(r.id, r)); emit({ remote: true }); }
      if (data.kv) kv.set(data.kv[0], data.kv[1]);
    };
    const again = async () => { if (!db && !document.hidden && await attach(2)) { if (local) localStorage.removeItem('life.journal'); emit({ remote: true, storage: true }); } };
    setInterval(again, 15000); document.addEventListener('visibilitychange', again);
  }
  const uid = () => Date.now().toString(36) + '-' + Array.from(crypto.getRandomValues(new Uint8Array(5)), b => (b % 36).toString(36)).join('');

  // Writes records exactly as given (used by put and by sync merges).
  function write(list) {
    if (!list.length) return;
    if (closing || !db) journal(list);
    list.forEach(r => recs.set(r.id, r));
    if (db) try { const s = st('recs'); list.forEach(r => { s.put(r).onerror = e => fail(e.target.error); }); } catch (e) { fail(e); }
    chan?.postMessage({ recs: list });
  }
  function put(rec) {
    const old = recs.get(rec.id);
    const r = { ...old, ...rec, m: Math.max(Date.now(), (old?.m || 0) + 1) };
    if (!rec.del) delete r.del;
    write([r]);
    set('seq', (kv.get('seq') || 0) + 1);
    emit({ local: true });
    return r;
  }
  const del = id => { const o = recs.get(id); if (!o) return; recs.delete(id); recs.set(id, { id, t: o.t, m: o.m }); put({ id, del: 1 }); };
  function set(k, v) {
    kv.set(k, v);
    if (db) try { st('kv').put(v, k).onerror = e => fail(e.target.error); } catch (e) { fail(e); }
    chan?.postMessage({ kv: [k, v] });
  }
  const all = t => [...recs.values()].filter(r => r.t === t && !r.del);
  const get = id => { const r = recs.get(id); return r && !r.del ? r : undefined; };

  // Runs a photo or sound operation, once more if the connection was lost meanwhile.
  async function blobOp(f, fallback) {
    for (let i = 0; i < 2; i++) {
      if (!db) await attach(2);
      if (!db) return fallback();
      try { return await wrap(f()); } catch (e) { if (e?.name === 'QuotaExceededError' || i) throw e; db = null; }
    }
  }
  async function putBlob(name, blob) {
    // Stored as bytes: some iOS versions lose Blob objects kept in IndexedDB.
    const v = { type: blob.type, buf: await blob.arrayBuffer() };
    await blobOp(() => st('blobs').put(v, name), () => { memBlobs.set(name, v); });
  }
  async function getBlob(name) {
    const v = memBlobs.get(name) || await blobOp(() => st('blobs', 'readonly').get(name), () => null);
    return v ? new Blob([v.buf], { type: v.type }) : null;
  }
  async function delBlob(name) { memBlobs.delete(name); await blobOp(() => st('blobs').delete(name), () => {}); }
  // 'full': everything is kept. 'text': only text is kept. 'none': nothing survives closing the app.
  const mode = () => db || attaching ? 'full' : local ? 'text' : 'none';

  return { init, whileClosing, uid, put, del, write, all, get, recs, set, kv: k => kv.get(k), putBlob, getBlob, delBlob, emit, on: f => subs.add(f), mode, why: () => why };
})();
