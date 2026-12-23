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
  const st = (name, mode = 'readwrite') => db.transaction(name, mode).objectStore(name);
  function fail(e) { console.error('storage', e); emit({ error: 'This device could not save the last change. Its storage may be full.' }); }
  const emit = e => subs.forEach(f => f(e));

  async function init() {
    try {
      db = await openDb();
      for (const r of await wrap(st('recs', 'readonly').getAll())) recs.set(r.id, r);
      const s = db.transaction('kv').objectStore('kv');
      const [ks, vs] = await Promise.all([wrap(s.getAllKeys()), wrap(s.getAll())]);
      ks.forEach((k, i) => kv.set(k, vs[i]));
    } catch (e) { db = null; console.warn('No local database, keeping data in memory only', e); }
    try {
      const j = JSON.parse(localStorage.getItem('life.journal') || '[]').filter(r => r.m > (recs.get(r.id)?.m || 0));
      if (j.length) { write(j); set('seq', (kv.get('seq') || 0) + 1); }
      localStorage.removeItem('life.journal');
    } catch {}
    if (!kv.get('device')) set('device', uid());
    if (chan) chan.onmessage = ({ data }) => {
      if (data.recs) { data.recs.forEach(r => recs.set(r.id, r)); emit({ remote: true }); }
      if (data.kv) kv.set(data.kv[0], data.kv[1]);
    };
  }
  const uid = () => Date.now().toString(36) + '-' + Array.from(crypto.getRandomValues(new Uint8Array(5)), b => (b % 36).toString(36)).join('');

  // Writes records exactly as given (used by put and by sync merges).
  function write(list) {
    if (!list.length) return;
    if (closing) try { localStorage.setItem('life.journal', JSON.stringify([...JSON.parse(localStorage.getItem('life.journal') || '[]'), ...list])); } catch {}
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

  async function putBlob(name, blob) {
    // Stored as bytes: some iOS versions lose Blob objects kept in IndexedDB.
    const v = { type: blob.type, buf: await blob.arrayBuffer() };
    if (db) await wrap(st('blobs').put(v, name)); else memBlobs.set(name, v);
  }
  async function getBlob(name) {
    const v = db ? await wrap(st('blobs', 'readonly').get(name)) : memBlobs.get(name);
    return v ? new Blob([v.buf], { type: v.type }) : null;
  }
  async function delBlob(name) { if (db) await wrap(st('blobs').delete(name)); else memBlobs.delete(name); }

  return { init, whileClosing, uid, put, del, write, all, get, recs, set, kv: k => kv.get(k), putBlob, getBlob, delBlob, emit, on: f => subs.add(f), persistent: () => !!db };
})();
