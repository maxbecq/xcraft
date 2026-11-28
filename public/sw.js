/*
 * Xcraft's service worker: keeps the game's files (models, textures, icons, scripts) on the player's disk.
 *
 * The build writes asset-manifest.json: every file of the site with a hash of its content (vite.config.ts).
 * - Pages are always asked of the network (the cached copy only when offline), together with the manifest:
 *   a page and the files it loads then belong to the same build, never a stale one after a push.
 * - A file in the manifest is kept under its hash: the same hash comes from the disk, a new one from the network.
 *   So a new version fetches again only the files that changed.
 * - A file is kept only if its content matches the hash (a CDN still serving the old copy is not kept as the new one).
 * - Files the current manifest no longer lists are dropped.
 *
 * Kill switch, for a bad worker already on players' devices: set "off": true in public/sw.json and push.
 * On the next page load the worker empties every xcraft-* cache, unregisters itself and lets the page come from
 * the network; the page does the same itself (src/storage.ts) in case the worker is broken. Set it back to false
 * (and push) to turn the worker on again. sw.json is read from the network only, never kept.
 */
const BASE = new URL(self.registration.scope).pathname; // '/xcraft/'
const ASSETS = 'xcraft-assets';
const PAGES = 'xcraft-pages';
/** The optional HD pack (public/hd/), fetched only when the player ticks it, emptied when unticked. */
const HD = 'xcraft-hd';
const MANIFEST = BASE + 'asset-manifest.json';
const SWITCH = BASE + 'sw.json';

/** { files: { 'models/x.glb': '<hash>' } } of the build last loaded. */
let manifest = null;
/** The kill switch was thrown: this worker only passes requests through until its pages close. */
let killed = false;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (killed || req.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(BASE)) return;
  if (req.mode === 'navigate') return e.respondWith(page(req));
  // Media asking for a part of a file, files with a query: straight to the network.
  if (req.headers.has('range') || url.search) return;
  const path = url.pathname.slice(BASE.length);
  if (path === 'sw.js' || path === 'sw.json' || path === 'asset-manifest.json') return;
  e.respondWith(asset(req, path, e));
});

/** A page: the network's (with the build's manifest), or the last one kept when offline. */
async function page(req) {
  try {
    const [res, man, off] = await Promise.all([fetch(req.url, { cache: 'no-cache' }), fetch(MANIFEST, { cache: 'no-store' }), switchedOff()]);
    if (off) {
      await kill();
      return res.redirected ? Response.redirect(res.url, 302) : res;
    }
    if (man.ok) await setManifest(await man.json());
    // A folder without its slash (/xcraft/editeur): the browser must follow the redirect itself.
    if (res.redirected) return Response.redirect(res.url, 302);
    if (res.ok) caches.open(PAGES).then((c) => c.put(url0(req.url), res.clone())).catch(() => {});
    return res;
  } catch {
    const kept = await caches.match(url0(req.url), { cacheName: PAGES });
    return kept ?? fetch(req);
  }
}
/** sw.json says "off": true. Unreachable or unreadable (offline, missing) counts as on. */
const switchedOff = () =>
  fetch(SWITCH, { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : {}))
    .then((j) => j.off === true)
    .catch(() => false);

async function kill() {
  killed = true;
  manifest = null;
  for (const k of await caches.keys()) if (k.startsWith('xcraft-')) await caches.delete(k);
  await self.registration.unregister();
}

/** A page's address without its query (a match's settings): one copy per page. */
const url0 = (u) => u.split(/[?#]/)[0];

async function setManifest(m) {
  manifest = m;
  const meta = await caches.open(PAGES);
  await meta.put(MANIFEST, new Response(JSON.stringify(m), { headers: { 'content-type': 'application/json' } }));
  prune(m).catch(() => {});
}

async function getManifest() {
  if (manifest) return manifest;
  try {
    const kept = await caches.match(MANIFEST, { cacheName: PAGES });
    if (kept) return (manifest = await kept.json());
    const res = await fetch(MANIFEST, { cache: 'no-store' });
    if (res.ok) await setManifest(await res.json());
  } catch {
    // offline and nothing kept: every file goes to the network
  }
  return manifest ?? { files: {} };
}

/** The key a file is kept under: its address with its hash. */
const keyOf = (path, hash) => `${location.origin}${BASE}${path}?v=${hash}`;

async function asset(req, path, e) {
  const hash = (await getManifest()).files[path];
  if (!hash) return fetch(req);
  const cache = await caches.open(path.startsWith('hd/') ? HD : ASSETS);
  const kept = await cache.match(keyOf(path, hash));
  if (kept) return kept;
  // Asked again of the server (not the browser's own cache, which may hold the previous version).
  const res = await fetch(req.url, { cache: 'no-cache' });
  if (res.ok && res.status === 200) e.waitUntil(keep(cache, path, hash, res.clone()));
  return res;
}

async function keep(cache, path, hash, res) {
  const body = await res.arrayBuffer();
  if ((await sha(body)) !== hash) return;
  await cache.put(keyOf(path, hash), new Response(body, { headers: res.headers }));
}

async function sha(buf) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
  return Array.from(d.slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Drops the files the build no longer lists, or lists with another hash. */
async function prune(m) {
  for (const name of [ASSETS, HD]) {
    const cache = await caches.open(name);
    for (const req of await cache.keys()) {
      const u = new URL(req.url);
      if (m.files[u.pathname.slice(BASE.length)] !== u.searchParams.get('v')) await cache.delete(req);
    }
  }
}
