/* Service worker: lets the installed game start without internet.
   tools/build.mjs stamps the cache name with the build id and fills FILES with every file of that build (the page,
   the icons, and the fingerprinted game files in assets/ – including chunks loaded only later, like the physics
   engine). Installing stores them all, so the whole game works offline from the first visit.
   Updates: each build has its own cache. The one before it is kept too, so a page that was left open (an iPad app
   can sleep for days) still finds its own lazily loaded files after an update; older caches are removed.
   An update downloads only the files that changed: a game file's name is a fingerprint of its content, so one an
   older build already stored (the physics engine, the fonts – usually most of the bytes) is copied from there.
   Saved robots are NOT here: they live in localStorage. The tray's part pictures have their own cache
   ('…-pictures', src/workshop/pictures.js), which this file leaves alone.
   The live game and the preview can share a device (both are on the same site): each copy's caches carry its own
   name ('robotami-…' or 'robotami-preview-…'), so one never removes the other's. */
const CACHE = 'robotami-preview-theatre-f461e7f7d4';
const FILES = ["./","index.html","manifest.webmanifest","licences.json","icon-192.png","icon-512.png","icon-maskable-512.png","apple-touch-icon.png","assets/early-XBB4RAVW.js","assets/game-GONWF5LN.js","assets/chunk-4VK5E2V7.js","assets/chunk-KSJAD7YK.js","assets/chunk-E33AQO23.js","assets/oxanium-latin-700-normal-JQROCSFN.woff2","assets/nunito-latin-800-normal-ZLC45ULI.woff2","assets/andika-latin-700-normal-D2RPVM4Y.woff2","assets/atkinson-hyperlegible-latin-700-normal-FHYJOTYL.woff2","assets/lexend-latin-700-normal-NRQL6SY6.woff2","assets/app-UZTLYVVW.css","assets/rapier-4e9890fd2d.wasm"];
const GAME_CACHE = new RegExp(`^${CACHE.slice(0, -10)}[0-9a-f]{10}$`);   // this copy's caches of game builds (not the pictures)

/**
 * Store one file of this build: from an older build's cache if it is a fingerprinted game file stored there already,
 * otherwise downloaded ('reload' skips the browser's own HTTP cache, so a fresh deploy never stores yesterday's page).
 */
async function store(cache, file) {
  const kept = file.startsWith('assets/') && await caches.match(file);
  if (kept) return cache.put(file, kept);
  const res = await fetch(new Request(file, { cache: 'reload' }));
  if (!res.ok) throw new Error(`${file}: ${res.status}`);
  return cache.put(file, res);
}

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(cache => Promise.all(FILES.map(f => store(cache, f)))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => {
      const older = keys.filter(k => GAME_CACHE.test(k) && k !== CACHE);          // oldest first
      return Promise.all(older.slice(0, -1).map(k => caches.delete(k)));           // keep the newest older one
    })
    .then(() => self.clients.claim()));
});

/** This build's own copy of the page (it matches this build's game files). */
const storedPage = () => caches.open(CACHE).then(c => c.match('index.html'));

self.addEventListener('fetch', e => {
  const req = e.request;
  // only this site's GET requests: anything else (the report home's POST to the owner's sheet) goes past, never stored
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // The page: network first (so updates arrive), this build's stored page when offline or the server fails.
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(res => (res.ok ? res : storedPage())).catch(storedPage));
    return;
  }
  // Everything else: the stored copy first (game files never change under the same name), the network otherwise.
  e.respondWith(caches.match(req).then(hit => hit || fetch(req)));
});
