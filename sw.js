// Service worker: keeps SnowScout opening when there's no signal, while making sure
// updates show up the first time testers open the app after an upload.
//
// App files are "network first": with a connection, the newest version is always loaded
// (and saved). With no connection, or a signal too slow to answer within a few seconds,
// the saved copy is used instead. Snow data, forecasts and map tiles always come
// straight from the network and are not handled here, except the BC and Alberta snow
// files (data/bc-*.json, data/ab-*.json), which live on this site and so are treated like
// app files.
//
// Bump VERSION whenever you publish changed files, so old saved copies get cleaned up.

// StashFinder X lives at x.stashfinder.app (its own site since v1.3). Cache names still start
// with CACHE_PREFIX, so the cleanup below only ever touches this app's own caches.
const CACHE_PREFIX = 'stashfinderx-';
const VERSION = `${CACHE_PREFIX}v1.5.4-pro-test`; // X v1.5.4: avalanche forecast links are only opened if they are ordinary web addresses (S5). X v1.5.3: depths that USDA estimates because the sensor is broken are labelled (Q3). X v1.5.2: when only the depth sensor stops (temperature still in), the 48-hour chart still draws the temperature line and says the depth sensor isn't working; new-snow totals are hidden once the last depth reading is older than 24h / 72h. X v1.5.1: main-site data from stashfinder.app, falling back to the old github.io address. X v1.5-pro-test: Pro limits for testing (P1, test switch, no payments). X v1.4: jumpy snow-depth sensors aren't scored (Q1). X v1.3.1: fix ACIS readings (map colors, station pages) and the home banner. X v1.3: moved to x.stashfinder.app (Cloudflare Pages). X v1.2: ACIS adds MT, ND, SD, NE (per-station time zones). X v1.1: SNOTEL map colors from the main site. X v1: copy of web V9.9 + ACIS stations (R1). Main app history: v9.9 forgiving station search (spaces, punctuation, word order), v9.8 name written StashFinder (capital F), v9.7.1 map legend shows when the colors were updated, v9.7 map dots colored by snow score (shared SNOTEL file), v9.6 contact address support@stashfinder.app, v9.5 25-site limit, fewer downloads, remove from site page, fresh-snow score fix, v9.4 support page, v9.3 renamed to StashFinder (cache name kept), v9.2 phone app beta invitation, v9.1 wording for all backcountry users (snow score), v9 Alberta stations, v8 avalanche forecasts (v8.1 BC region edges, v8.2 wording), v2 hourly, v3 noindex, v4 network-first, v5 saved readings + retries, v6 silent stations, v7 BC stations, v7.3 visit counts, v7.4 readable count names
const NETWORK_TIMEOUT_MS = 4000;
const SHELL = [
  './',
  'index.html',
  'css/app.css',
  'js/app.js',
  'js/api.js',
  'js/scorer.js',
  'js/store.js',
  'js/readings.js',
  'js/bc.js',
  'js/ab.js',
  'js/snotel.js',
  'js/acis.js',
  'js/search.js',
  'js/avalanche.js',
  'vendor/leaflet/leaflet.js',
  'vendor/leaflet/leaflet.css',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'no-cache' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return; // data, forecasts, tiles: network
  // The main app's shared data files (/Snowscout/data/...) are on this site too: leave them alone.
  if (!url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  event.respondWith(networkFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(VERSION);
  // 'no-cache' makes the browser check with GitHub instead of trusting its own
  // 10-minute HTTP cache, so a fresh upload is picked up right away.
  const network = fetch(req, { cache: 'no-cache' }).then((res) => {
    if (res.ok) cache.put(req, res.clone());
    return res;
  });
  network.catch(() => {}); // a failure is handled below; don't report it as unhandled

  const timedOut = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT_MS, 'timeout'));
  try {
    const first = await Promise.race([network, timedOut]);
    if (first !== 'timeout') return first;
    // Slow signal: use the saved copy if there is one, otherwise keep waiting.
    return (await cache.match(req, { ignoreSearch: true })) || network;
  } catch {
    // Offline: use the saved copy.
    const saved = await cache.match(req, { ignoreSearch: true });
    return saved || Response.error();
  }
}
