/*
 * Xcraft's service worker: keeps the game's files (models, textures, icons, scripts) on the player's disk.
 *
 * The build writes asset-manifest.json: every file of the site with a hash of its content, and a build id
 * (vite.config.ts).
 * - Pages are always asked of the network (the copy kept only when offline), together with the manifest:
 *   a page and the files it loads then belong to the same build, never a stale one after a push. A fresh page
 *   whose manifest cannot be had (a 503 during a deploy) drops the manifest and pages kept: its files come from the
 *   network until a manifest is had again, never the previous build's (sw-lib.js navigationPlan).
 * - A file in the manifest is kept under its hash: the same hash comes from the disk, a new one from the network.
 *   So a new version fetches again only the files that changed.
 * - A file is kept only if its content matches the hash (a CDN still serving the old copy is not kept as the new one).
 * - Files the current manifest no longer lists are dropped, and so are pages kept from another build (the editor
 *   kept at version N while the game moved to N+1 would load N's scripts, gone).
 *
 * Kill switch, for a bad worker already on players' devices: set "off": true in public/sw.json and push.
 * On the next page load the worker empties every xcraft-* cache, unregisters itself and lets the page come from
 * the network, whatever the other requests do; the page does the same itself (src/storage.ts) in case the worker is
 * broken. Set it back to false (and push) to turn the worker on again. sw.json is read from the network only.
 */
importScripts('sw-lib.js');
const { navigationPlan, staleAssets, stalePages, keepsPage } = self.XcraftSW;

const BASE = new URL(self.registration.scope).pathname; // '/xcraft/'
const ASSETS = 'xcraft-assets';
const PAGES = 'xcraft-pages';
/** The manifest the kept pages and files belong to. */
const META = 'xcraft-meta';
/** The optional HD pack (public/hd/), fetched only when the player ticks it, emptied when unticked. */
const HD = 'xcraft-hd';
const MANIFEST = BASE + 'asset-manifest.json';
const SWITCH = BASE + 'sw.json';
const BUILD = 'x-xcraft-build';

/** { build, files: { 'models/x.glb': '<hash>' } } of the build last loaded, or null: none trusted. */
let manifest = null;
/** The kill switch was thrown: this worker only passes requests through until its pages close. */
let killed = false;
/** When a manifest was last asked for and not had: files go to the network meanwhile, without asking at each one. */
let missedAt = -Infinity;
const NONE = { files: {} };

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (killed || req.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(BASE)) return;
  if (req.mode === 'navigate') return e.respondWith(page(req, e));
  // Media asking for a part of a file, files with a query: straight to the network.
  if (req.headers.has('range') || url.search) return;
  const path = url.pathname.slice(BASE.length);
  if (path === 'sw.js' || path === 'sw-lib.js' || path === 'sw.json' || path === 'asset-manifest.json') return;
  e.respondWith(asset(req, path, e));
});

const json = (res) => (res && res.ok ? res.json().catch(() => null) : null);

/** A page: the network's (with the build's manifest), or the last one kept when offline. */
async function page(req, e) {
  // Each request on its own: the kill switch does not wait on the manifest, nor fail with it.
  const pageP = fetch(req.url, { cache: 'no-cache' });
  const manP = fetch(MANIFEST, { cache: 'no-store' }).then(json, () => null);
  const off = await switchedOff();
  const res = await pageP.catch(() => null);
  const m = await manP;
  const plan = navigationPlan({ off, page: res ? res.status : 'error', manifest: m });
  if (plan === 'kill') {
    await kill();
    return res ? (res.redirected ? Response.redirect(res.url, 302) : res) : fetch(req);
  }
  if (plan === 'offline') return (await caches.match(url0(req.url), { cacheName: PAGES })) ?? Response.error();
  // A folder without its slash (/xcraft/editeur): the browser must follow the redirect itself.
  const answer = res.redirected ? Response.redirect(res.url, 302) : res;
  if (plan === 'pass') return answer;
  if (plan === 'forget') {
    manifest = null;
    missedAt = Date.now();
    await forgetKept();
    return answer;
  }
  await adopt(m);
  if (!res.redirected && keepsPage(res.headers.get('content-type'))) e.waitUntil(keepPage(url0(req.url), res.clone(), m.build));
  return answer;
}

/** sw.json says "off": true. Unreachable or unreadable (offline, missing) counts as on. */
const switchedOff = () =>
  fetch(SWITCH, { cache: 'no-store' })
    .then(json, () => null)
    .then((j) => !!j && j.off === true);

async function kill() {
  killed = true;
  manifest = null;
  for (const k of await caches.keys()) if (k.startsWith('xcraft-')) await caches.delete(k).catch(() => {});
  await self.registration.unregister();
}

/** A page's address without its query (a match's settings): one copy per page. */
const url0 = (u) => u.split(/[?#]/)[0];

/** Nothing kept can be matched to a build any more: the manifest and the pages go (the files stay, under their hash). */
async function forgetKept() {
  await caches.delete(META).catch(() => {});
  await caches.delete(PAGES).catch(() => {});
}

/** The build's manifest, in use and kept; then the files and pages of other builds dropped. */
async function adopt(m) {
  manifest = m;
  missedAt = -Infinity;
  try {
    const meta = await caches.open(META);
    await meta.put(MANIFEST, new Response(JSON.stringify(m), { headers: { 'content-type': 'application/json' } }));
  } catch {
    // Storage full: the manifest kept would be the previous build's, which a restarted worker would trust.
    await forgetKept();
    return;
  }
  prune(m).catch(() => {});
}

async function keepPage(key, res, build) {
  try {
    const headers = new Headers(res.headers);
    headers.set(BUILD, build);
    const body = await res.arrayBuffer();
    await (await caches.open(PAGES)).put(key, new Response(body, { status: res.status, statusText: res.statusText, headers }));
  } catch {
    // storage full: this page is not kept for offline
  }
}

async function getManifest() {
  if (manifest) return manifest;
  try {
    const kept = await caches.match(MANIFEST, { cacheName: META });
    if (kept) return (manifest = await kept.json());
    if (Date.now() - missedAt < 10_000) return NONE;
    const m = await json(await fetch(MANIFEST, { cache: 'no-store' }));
    if (m && m.files) {
      await adopt(m);
      return m;
    }
  } catch {
    // offline and nothing kept
  }
  missedAt = Date.now();
  return NONE;
}

/** The key a file is kept under: its address with its hash. */
const keyOf = (path, hash) => `${location.origin}${BASE}${path}?v=${hash}`;

async function asset(req, path, e) {
  const hash = (await getManifest()).files[path];
  // Not listed, or no manifest to trust: from the server (revalidated, never the browser's possibly older copy).
  if (!hash) return fetch(req.url, { cache: 'no-cache' });
  const cache = await caches.open(path.startsWith('hd/') ? HD : ASSETS);
  const kept = await cache.match(keyOf(path, hash));
  if (kept) return kept;
  // Asked again of the server (not the browser's own cache, which may hold the previous version).
  const res = await fetch(req.url, { cache: 'no-cache' });
  if (res.ok && res.status === 200) e.waitUntil(keep(cache, path, hash, res.clone()));
  return res;
}

async function keep(cache, path, hash, res) {
  try {
    const body = await res.arrayBuffer();
    if ((await sha(body)) !== hash) return;
    await cache.put(keyOf(path, hash), new Response(body, { headers: res.headers }));
  } catch {
    // storage full: served, not kept
  }
}

async function sha(buf) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
  return Array.from(d.slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Drops the files the build no longer lists (or lists with another hash), and the pages kept from another build. */
async function prune(m) {
  for (const name of [ASSETS, HD]) {
    if (!(await caches.has(name))) continue;
    const cache = await caches.open(name);
    for (const k of staleAssets(m.files, (await cache.keys()).map((r) => r.url), BASE)) await cache.delete(k);
  }
  if (!(await caches.has(PAGES))) return;
  const pages = await caches.open(PAGES);
  const kept = [];
  for (const r of await pages.keys()) kept.push({ url: r.url, build: (await pages.match(r))?.headers.get(BUILD) });
  for (const url of stalePages(m.build, kept)) await pages.delete(url);
}
