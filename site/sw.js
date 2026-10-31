/* Irish Aid data viewer — offline support and caching.
   The page asks for each file with its version in the address (app.js?v=1a2b3c4d, written by build_app.py),
   so an address always means the same content. Those files come from the cache without asking the server
   again, and are kept across releases, so a new release only downloads the files that changed.
   The page itself (index.html) is still fetched fresh whenever online, and the cache is the offline fallback.
   Bump CACHE for every release (the masthead shows it). */
const CACHE = 'irish-aid-viewer-v35';
const ASSETS = 'irish-aid-viewer-files'; // versioned files, kept from one release to the next
// BEGIN FILES (written by build_app.py, do not edit)
const FILES = [
  './app.css?v=b18f8ea3',
  './gate.css?v=60f731dc',
  './vendor/firebase-app-compat.js?v=a959c475',
  './vendor/firebase-auth-compat.js?v=dccc813e',
  './auth-config.js?v=75574241',
  './gate.js?v=a33101e1',
  './vendor/d3.min.js?v=69faba9d',
  './data/data.js?v=54bb1687',
  './shim.js?v=a505eb0a',
  './relay.js?v=4a9d66c1',
  './news.js?v=05245467',
  './app.js?v=3b2f7dcb',
  './report.js?v=6f0666a3'
];
const LATER = [
  './data/data-grants.js?v=6f4dbe55',
  './data/grant_text_full.json?v=b4ab2141',
  './vendor/jspdf.umd.min.js?v=5224faf1',
  './vendor/jspdf.plugin.autotable.min.js?v=c4f75b17'
];
const OTHER = ['./icons/icon.svg?v=23', './icons/apple-touch-icon.png?v=23', './icons/icon-192.png?v=23', './icons/icon-512.png?v=23'];
// END FILES
const abs = (f) => new URL(f, self.location).href;
const PAGES = ['./', './index.html', './manifest.webmanifest'];
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const page = await caches.open(CACHE);
    await page.addAll(PAGES.map((f) => new Request(f, { cache: 'no-cache' })));
    // fetch only the versioned files not already kept from an earlier release (the browser's own cache usually has them too)
    const keep = await caches.open(ASSETS);
    await Promise.all(FILES.concat(OTHER).map(async (f) => { if (!(await keep.match(abs(f)))) await keep.add(f); }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE && k !== ASSETS).map((k) => caches.delete(k)));
    // drop versioned files this release no longer uses
    const want = new Set(FILES.concat(LATER, OTHER).map(abs));
    const keep = await caches.open(ASSETS);
    await Promise.all((await keep.keys()).filter((r) => !want.has(r.url)).map((r) => keep.delete(r)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  // news feeds and World Bank facts are relayed live; news.js keeps its own short-lived copy
  if (url.pathname.includes('/feeds/') || url.pathname.includes('/wb/')) return;
  if (url.searchParams.has('v')) {
    // versioned file: cache first, then network (and keep it)
    e.respondWith(caches.open(ASSETS).then((c) => c.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }))));
    return;
  }
  // everything else (the page, the manifest): network first, cache as the offline fallback
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
