// OneDrive sync, straight from the browser to Microsoft Graph. No server.
// Each device writes only its own data/<device>.json and reads everyone else's, so two devices can never overwrite each other's file.
'use strict';
const Sync = (() => {
  const AUTH = 'https://login.microsoftonline.com/consumers/oauth2/v2.0/';
  const ROOT = 'https://graph.microsoft.com/v1.0/me/drive/special/approot';
  const SCOPE = 'Files.ReadWrite.AppFolder offline_access';
  let state = 'off', msg = '', running = null, again = false, timer = 0, foldersOk = false, quietFailed = false;
  const born = Date.now();
  const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
  const clientId = () => LIFE_CONFIG.clientId || ls.get('life.client') || '';
  const redirect = () => location.origin + location.pathname.replace(/index\.html$/, '');
  const setState = (s, m = '') => { state = s; msg = m; Store.emit({ sync: true }); };
  const b64 = u8 => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const tokens = () => { try { return JSON.parse(ls.get('life.tok')); } catch { return null; } };

  async function connect(quiet) {
    if (!clientId()) return setState('off', 'OneDrive needs its one-time setup first.');
    const ver = b64(crypto.getRandomValues(new Uint8Array(48))), st = b64(crypto.getRandomValues(new Uint8Array(12)));
    ls.set('life.pkce', JSON.stringify({ ver, st, hash: quiet === true ? location.hash : '#more', quiet: quiet === true }));
    const ch = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ver))));
    location.href = AUTH + 'authorize?' + new URLSearchParams({ client_id: clientId(), response_type: 'code', redirect_uri: redirect(), scope: SCOPE, code_challenge: ch, code_challenge_method: 'S256', state: st, response_mode: 'query', ...(quiet === true ? { prompt: 'none' } : {}) });
  }
  async function tokenCall(body) {
    const r = await fetch(AUTH + 'token', { method: 'POST', body: new URLSearchParams({ client_id: clientId(), scope: SCOPE, ...body }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error_description || 'Sign-in failed'); e.auth = r.status < 500; throw e; }
    ls.set('life.tok', JSON.stringify({ a: j.access_token, r: j.refresh_token || tokens()?.r, x: Date.now() + (j.expires_in - 120) * 1000 }));
    return j.access_token;
  }
  async function finishLogin() {
    const q = new URLSearchParams(location.search);
    if (!q.has('code') && !q.has('error')) return;
    let p; try { p = JSON.parse(ls.get('life.pkce')); } catch {}
    history.replaceState(null, '', redirect() + (p?.hash || '#home'));
    ls.set('life.pkce', null);
    if (q.has('error')) {
      if (p?.quiet) { quietFailed = true; return; }
      return setState('error', 'Microsoft sign-in was cancelled or refused.');
    }
    if (!p || p.st !== q.get('state')) return setState('error', 'Sign-in did not match this device. Please try again.');
    try { await tokenCall({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: redirect(), code_verifier: p.ver }); }
    catch (e) { setState('error', e.message); }
  }
  async function token() {
    const t = tokens();
    if (!t) { const e = new Error('Not connected'); e.auth = true; throw e; }
    return t.x > Date.now() ? t.a : tokenCall({ grant_type: 'refresh_token', refresh_token: t.r });
  }
  async function api(path, opt = {}, retry = 0) {
    const r = await fetch(path.startsWith('https:') ? path : ROOT + path, { ...opt, headers: { ...opt.headers, Authorization: 'Bearer ' + await token() } });
    if ((r.status === 429 || r.status >= 500) && retry < 3) { await new Promise(k => setTimeout(k, 1000 * Math.min(30, +r.headers.get('Retry-After') || 2 ** retry))); return api(path, opt, retry + 1); }
    if (r.status === 401) { const e = new Error('Sign in again'); e.auth = true; throw e; }
    return r;
  }
  const must = async r => { if (!r.ok) throw new Error('OneDrive answered ' + r.status); return r; };
  async function list(dir) {
    let url = `:/${dir}:/children?$top=200`; const out = [];
    while (url) { const j = await (await must(await api(url))).json(); out.push(...j.value); url = j['@odata.nextLink']; }
    return out.filter(f => f.file);
  }
  async function readFile(f) {
    // The download link is pre-signed; sending the token along would break the cross-site request.
    return must(await fetch(f['@microsoft.graph.downloadUrl']));
  }
  async function folders() {
    if (foldersOk) return;
    await must(await api(''));
    for (const name of ['data', 'media', 'import']) {
      const r = await api('/children', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, folder: {}, '@microsoft.graph.conflictBehavior': 'fail' }) });
      if (!r.ok && r.status !== 409) throw new Error('OneDrive answered ' + r.status);
    }
    foldersOk = true;
  }

  async function pass() {
    await folders();
    const me = Store.kv('device') + '.json', seen = { ...Store.kv('seen') }, synced = { ...Store.kv('synced') };
    let changed = false;
    for (const f of await list('data')) {
      if (f.name === me || !f.name.endsWith('.json') || seen[f.name] === f.cTag) continue;
      const j = await (await readFile(f)).json();
      const { write, agreed } = mergeRecords(Store.recs, j.recs || [], synced);
      Store.write(write); Object.assign(synced, agreed); changed ||= write.length > 0;
      if (write.some(r => r.conflict)) Store.set('seq', (Store.kv('seq') || 0) + 1);
      seen[f.name] = f.cTag;
    }
    Store.set('seen', seen); Store.set('synced', synced);
    if (changed) Store.emit({ remote: true });

    const got = { ...Store.kv('imported') };
    for (const f of await list('import')) {
      if (!/\.(txt|md|html?)$/i.test(f.name) || got[f.name] === f.cTag) continue;
      const res = importNotes(parseNotesFile(f.name, await (await readFile(f)).text()));
      got[f.name] = f.cTag; Store.set('imported', got);
      Store.emit({ remote: true, imported: res });
    }

    // Media goes up before the records that point to it.
    for (const name of Store.kv('upq') || []) {
      const b = await Store.getBlob(name);
      if (b) await must(await api(`:/media/${name}:/content`, { method: 'PUT', headers: { 'Content-Type': b.type || 'application/octet-stream' }, body: b }));
      Store.set('upq', (Store.kv('upq') || []).filter(n => n !== name));
    }
    for (const name of Store.kv('delq') || []) {
      const r = await api(`:/media/${name}`, { method: 'DELETE' });
      if (!r.ok && r.status !== 404) throw new Error('OneDrive answered ' + r.status);
      Store.set('delq', (Store.kv('delq') || []).filter(n => n !== name));
    }

    const seq = Store.kv('seq') || 0;
    if (seq !== Store.kv('pushed')) {
      const recs = [...Store.recs.values()];
      await must(await api(`:/data/${me}:/content`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ v: 1, recs }) }));
      const s = { ...Store.kv('synced') }; recs.forEach(r => { s[r.id] = r.m; });
      Store.set('synced', s); Store.set('pushed', seq);
    }
  }
  async function now() {
    if (!tokens() || !clientId()) return;
    if (running) { again = true; return running; }
    if (navigator.onLine === false) return setState('offline');
    setState('busy');
    running = (async () => {
      try { do { again = false; await pass(); } while (again); Store.set('lastSync', Date.now()); setState('ok'); }
      catch (e) {
        console.warn('sync', e);
        // Microsoft ends browser sign-ins after 24 hours. Right after opening, renew without asking if it allows that.
        if (e.auth && !quietFailed && Date.now() - born < 8000 && !document.activeElement?.closest?.('input,textarea,[contenteditable]')) { quietFailed = true; return connect(true); }
        if (e.auth) setState('signin', 'Microsoft asks you to reconnect. Your changes are safe on this device.');
        else if (navigator.onLine === false || e instanceof TypeError) setState('offline');
        else setState('error', e.message);
      } finally { running = null; }
    })();
    return running;
  }
  const soon = () => { if (!tokens()) return; clearTimeout(timer); timer = setTimeout(now, 2500); };

  async function media(name) {
    const local = await Store.getBlob(name);
    if (local) return local;
    if (!tokens()) return null;
    const f = await (await must(await api(`:/media/${name}`))).json();
    const b = await (await readFile(f)).blob();
    const out = new Blob([b], { type: f.file?.mimeType || b.type });
    await Store.putBlob(name, out);
    return out;
  }
  async function addMedia(name, blob) { await Store.putBlob(name, blob); Store.set('upq', [...(Store.kv('upq') || []), name]); }
  async function dropMedia(name) { await Store.delBlob(name); Store.set('upq', (Store.kv('upq') || []).filter(n => n !== name)); Store.set('delq', [...(Store.kv('delq') || []), name]); }

  async function start() {
    await finishLogin();
    if (tokens()) { if (state === 'off') setState('busy'); now(); }
    Store.on(e => { if (e.local) soon(); });
    addEventListener('online', now);
    document.addEventListener('visibilitychange', () => { now(); });
    setInterval(() => { if (!document.hidden) now(); }, 60000);
  }
  function disconnect() { ls.set('life.tok', null); foldersOk = false;
    // Start clean, so connecting again (even to another account) uploads everything.
    for (const k of ['seen', 'synced', 'imported']) Store.set(k, {});
    Store.set('pushed', -1);
    const names = new Set(Store.kv('upq') || []);
    for (const r of Store.recs.values()) { if (r.del) continue; if (r.blob) names.add(r.blob); for (const m of (r.html || '').matchAll(/data-b="([\w.-]+)"/g)) names.add(m[1]); }
    Store.set('upq', [...names]); Store.set('delq', []);
    setState('off'); }
  return { start, now, connect, disconnect, media, addMedia, dropMedia, clientId, setClient: v => ls.set('life.client', v.trim() || null), connected: () => !!tokens(), status: () => ({ state, msg }) };
})();
