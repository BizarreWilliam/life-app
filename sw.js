// Lets the app open with no internet. Bump V when files change.
const V = 'life-4', FILES = ['./', 'index.html', 'app.css', 'config.js', 'store.js', 'merge.js', 'notes-import.js', 'sync.js', 'scenes.js', 'voice.js', 'app.js', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const cached = () => caches.match(e.request, { ignoreSearch: true });
  e.respondWith(Promise.race([
    // no-cache: ask the server for changes each time, so a normal refresh gets the newest version.
    fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok && !u.search) { const c = r.clone(); caches.open(V).then(k => k.put(e.request, c)); } return r; }),
    new Promise((_, no) => setTimeout(no, 3000))
  ]).catch(async () => (await cached()) || fetch(e.request)));
});
