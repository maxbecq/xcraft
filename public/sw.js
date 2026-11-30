/*
 * Xcraft's service worker: keeps the game's files (models, textures, icons, scripts) on the player's disk.
 *
 * The build writes asset-manifest.json: every file of the site with a hash of its content, and a build id, which
 * it writes in each page too (vite.config.ts).
 * - Pages are always asked of the network (the copy kept only when offline), together with the manifest.
 * - Each tab is served from the manifest of its own page's build, never another's: two tabs across a deploy each
 *   keep their files, and a fresh page whose manifest cannot be had yet (a 503 during a deploy, a CDN still giving
 *   the previous one) takes its files from the network until it can (sw-lib.js navigationPlan). Which tab is on
 *   which build is kept on the disk: the browser stops and restarts this worker at will. A tab it knows nothing
 *   of (loaded before it took over) is served by the network until its page says its build (src/storage.ts).
 * - A file in the manifest is kept under its hash: the same hash comes from the disk, a new one from the network.
 *   So a new version fetches again only the files that changed.
 * - A file is kept only if its content matches the hash (a CDN still serving the old copy is not kept as the new
 *   one; nor the new build's file under the hash a tab still on the previous build expects: that tab gets the
 *   server's file, as it would without a worker).
 * - Files are dropped once no build still of use lists them: the build last loaded and those of the tabs still
 *   open. Pages are kept for the build last loaded only.
 *
 * Kill switch, for a bad worker already on players' devices: set "off": true in public/sw.json and push.
 * On the next page load the worker empties every xcraft-* cache, unregisters itself and lets the page come from
 * the network, whatever the other requests do; the page does the same itself (src/storage.ts) in case the worker is
 * broken. Set it back to false (and push) to turn the worker on again. sw.json is read from the network only.
 */
importScripts('sw-lib.js');
const { pageBuild, navigationPlan, liveBuilds, goneClients, staleAssets, stalePages, keepsPage } = self.XcraftSW;

const BASE = new URL(self.registration.scope).pathname; // '/xcraft/'
const ASSETS = 'xcraft-assets';
const PAGES = 'xcraft-pages';
/** Each build's manifest, and which tab is on which build. */
const META = 'xcraft-meta';
/** The optional HD pack (public/hd/), fetched only when the player ticks it, emptied when unticked. */
const HD = 'xcraft-hd';
const MANIFEST = BASE + 'asset-manifest.json';
const SWITCH = BASE + 'sw.json';
const INDEX = BASE + 'sw-clients.json';
const BUILD = 'x-xcraft-build';
/** A tab being loaded is not among the open ones yet: its build is kept that long without it. */
const GRACE = 60_000;
/** A manifest asked for and not had is not asked again at each file. */
const RETRY = 10_000;

const json = (res) => (res && res.ok ? res.json().catch(() => null) : null);

/** The kill switch was thrown: this worker only passes requests through until its pages close. */
let killed = false;
const NONE = { files: {} };
/** Build id → { p: its manifest being had, ok: had (false: not had), at: when asked }. */
const asked = new Map();

/** sw.json says "off": true. Unreachable or unreadable (offline, missing) counts as on. */
const switchedOff = () =>
  fetch(SWITCH, { cache: 'no-store' })
    .then(json, () => null)
    .then((j) => !!j && j.off === true);

/** A worker the browser starts again has forgotten the kill switch: read once, before anything is written. */
const checked = switchedOff().then((off) => (off ? kill() : undefined)).catch(() => {});

/** { current: the build last loaded, clients: { <tab's id>: { build, at } }, waiting: { <page's address>: build } },
 * as kept on the disk. `waiting`: the latest page of an address, kept aside until its build's manifest is had. */
const state = (async () => {
  try {
    const kept = await caches.match(INDEX, { cacheName: META });
    const s = kept && (await kept.json());
    if (s && s.clients && typeof s.clients === 'object') return { waiting: {}, ...s };
  } catch {
    // unreadable: every tab is unknown again, served by the network until its page says its build
  }
  return { current: '', clients: {}, waiting: {} };
})();

/** One write after another, each with the state as it is then. */
let saving = Promise.resolve();
const save = (s) =>
  (saving = saving.then(async () => {
    await checked;
    if (killed) return;
    try {
      await (await caches.open(META)).put(INDEX, new Response(JSON.stringify(s), { headers: { 'content-type': 'application/json' } }));
    } catch {
      // storage full: known until this worker stops
    }
  }));

/** The tab `id` is on `build` (none: unknown again). */
function assign(s, id, build) {
  if (!id) return;
  if (build) s.clients[id] = { build, at: Date.now() };
  else delete s.clients[id];
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// A page says which build it is: a tab this worker never saw load (first visit, a worker update, an id not given).
self.addEventListener('message', (e) => {
  const build = e.data && e.data.xcraftBuild;
  const id = e.source && e.source.id;
  if (killed || !id || typeof build !== 'string' || !/^[0-9a-f]{12}$/.test(build)) return;
  // Its manifest had now (and kept): the next visit may be offline.
  e.waitUntil(state.then((s) => (assign(s, id, build), Promise.all([save(s), manifestFor(build).then(() => promoting)]))));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (killed || req.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(BASE)) return;
  if (req.mode === 'navigate') return e.respondWith(page(req, e));
  // Media asking for a part of a file, files with a query: straight to the network.
  if (req.headers.has('range') || url.search) return;
  const path = url.pathname.slice(BASE.length);
  if (path === 'sw.js' || path === 'sw-lib.js' || path === 'sw.json' || path === 'asset-manifest.json') return;
  e.respondWith(asset(path, req, e));
});

/** A page: the network's (with the build's manifest), or the last one kept when offline. */
async function page(req, e) {
  // Each request on its own: the kill switch does not wait on the manifest, nor fail with it.
  const pageP = fetch(req.url, { cache: 'no-cache' }).catch(() => null);
  const manP = fetch(MANIFEST, { cache: 'no-store' }).then(json, () => null);
  const off = await switchedOff();
  if (off) await kill();
  const res = await pageP;
  if (off) return res ? (res.redirected ? Response.redirect(res.url, 302) : res) : fetch(req);
  const s = await state;
  const tab = e.resultingClientId;
  // A folder without its slash (/xcraft/editeur): the browser follows the redirect itself, and asks again.
  const html = res && res.status === 200 && !res.redirected && keepsPage(res.headers.get('content-type'));
  const build = html ? pageBuild(await res.clone().text()) : '';
  const m = await manP;
  const plan = navigationPlan({ off, page: res ? res.status : 'error', manifest: m, build });
  if (plan === 'offline') {
    const kept = await caches.match(url0(req.url), { cacheName: PAGES });
    if (!kept) return Response.error();
    assign(s, tab, kept.headers.get(BUILD));
    e.waitUntil(save(s));
    return kept;
  }
  const answer = res.redirected ? Response.redirect(res.url, 302) : res;
  if (plan === 'pass' || res.redirected) return answer;
  assign(s, tab, build);
  const key = url0(req.url);
  // This page is the latest of its address: one waiting for its manifest before it is dropped.
  const unwaited = unwait(s, key);
  e.waitUntil(unwaited);
  if (plan === 'adopt') {
    s.current = build;
    await learn(m);
    // The build last loaded now: pages waiting for another build's manifest would not be served with it (an older
    // one, after a rollback); those waiting for this one are served offline from now on.
    for (const url of Object.keys(s.waiting)) if (s.waiting[url] !== build) e.waitUntil(unwait(s, url));
    e.waitUntil(keepPage(key, res.clone(), build).then(() => promote(build)).then(prune));
  } else if (build && html) {
    // Its manifest not had yet (a CDN still giving the previous one): kept aside, the one for offline once it is.
    s.waiting[key] = build;
    // After the previous copy is dropped: the same build's, reloaded, would otherwise be dropped after this one.
    e.waitUntil(unwaited.then(() => keepPage(waitingKey(key, build), res.clone(), build)));
  }
  e.waitUntil(save(s));
  return answer;
}

async function kill() {
  killed = true;
  asked.clear();
  for (const k of await caches.keys()) if (k.startsWith('xcraft-')) await caches.delete(k).catch(() => {});
  await self.registration.unregister();
}

/** A page's address without its query (a match's settings): one copy per page. */
const url0 = (u) => u.split(/[?#]/)[0];

/** The latest promotion, which the request that brought the manifest keeps the worker alive for. */
let promoting = Promise.resolve();

/** Where a page waiting for its build's manifest is kept meanwhile. */
const waitingKey = (url, build) => `${url}?waiting=${build}`;

/** The page of `url` waiting for its manifest, if any, is no longer the latest of its address: dropped. */
async function unwait(s, url) {
  const build = s.waiting[url];
  if (!build) return;
  delete s.waiting[url];
  if (await caches.has(PAGES)) await (await caches.open(PAGES)).delete(waitingKey(url, build)).catch(() => {});
}

/** `build`'s manifest is had at last: the pages kept aside for it, still the latest of their address, become the
 * ones served offline, and it the build last loaded, unless a page has been loaded with its manifest meanwhile.
 * True when a page was promoted. */
async function promote(build) {
  const s = await state;
  if (!Object.values(s.waiting).includes(build)) return false;
  await checked;
  if (killed || !(await caches.has(PAGES))) return false;
  // Not without its files: a page served offline whose script is not on the disk shows only an error.
  if (!(await equip(build))) return false;
  const before = s.current;
  let promoted = false;
  try {
    const pages = await caches.open(PAGES);
    for (const url of Object.keys(s.waiting)) {
      if (s.waiting[url] !== build) continue;
      const kept = await pages.match(waitingKey(url, build));
      // Looked at again after each wait: a newer page of this address may have come meanwhile.
      if (s.waiting[url] !== build) continue;
      delete s.waiting[url];
      if (kept && !killed) {
        await pages.put(url, kept);
        promoted = true;
      }
      await pages.delete(waitingKey(url, build));
    }
  } catch {
    // storage full: the previous page stays the one for offline
  }
  if (promoted && s.current === before) s.current = build;
  await save(s);
  return promoted;
}

/**
 * Keeps the files a page of `build` needs offline and the device does not have in that build's version: its
 * scripts and styles (assets/), and the files kept in another version. A page loaded before its manifest was had
 * took them from the network, unkept; the files that did not change are kept already, under the same hash.
 * True when all of them are on the disk.
 */
async function equip(build) {
  const m = await manifestFor(build);
  if (m === NONE) return false;
  const have = new Map();
  if (await caches.has(ASSETS)) {
    for (const r of await (await caches.open(ASSETS)).keys()) {
      const u = new URL(r.url);
      const path = u.pathname.slice(BASE.length);
      have.set(path, [...(have.get(path) || []), u.searchParams.get('v')]);
    }
  }
  const missing = Object.keys(m.files).filter((p) => !p.startsWith('hd/') && (p.startsWith('assets/') || have.has(p)) && !(have.get(p) || []).includes(m.files[p]));
  for (const path of missing) {
    if (killed) return false;
    try {
      const res = await fetch(BASE + path, { cache: 'no-cache' });
      if (!res.ok || res.status !== 200) return false;
      await keep(path, m.files[path], res);
    } catch {
      return false; // offline again: promoted later, by the next page of that build
    }
    if (!(await caches.match(keyOf(path, m.files[path]), { cacheName: ASSETS }))) return false;
  }
  return true;
}

const manifestKey = (build) => `${MANIFEST}?build=${build}`;

/** A build's manifest, had from the server: in use, and kept for the worker's next start. */
async function learn(m) {
  asked.set(m.build, { p: Promise.resolve(m), ok: true, at: Date.now() });
  await checked;
  if (killed) return;
  try {
    await (await caches.open(META)).put(manifestKey(m.build), new Response(JSON.stringify(m), { headers: { 'content-type': 'application/json' } }));
  } catch {
    // storage full: known until this worker stops, asked again of the server after
  }
}

/** The manifest of `build`: known, kept, or the server's if it is that build's now. NONE when it cannot be had. */
function manifestFor(build) {
  if (!build) return Promise.resolve(NONE);
  const a = asked.get(build);
  if (a && (a.ok !== false || Date.now() - a.at < RETRY)) return a.p;
  const entry = { ok: undefined, at: Date.now() };
  entry.p = (async () => {
    try {
      const kept = await caches.match(manifestKey(build), { cacheName: META });
      const had = kept && (await kept.json());
      if (had && had.files) return had;
      // The one manifest the previous worker kept, if it is this build's: its files and page are on the disk.
      const old = await caches.match(MANIFEST, { cacheName: META });
      const was = old && (await old.json());
      if (was && was.files && was.build === build) {
        await learn(was);
        return was;
      }
      const m = await json(await fetch(MANIFEST, { cache: 'no-store' }));
      if (m && m.files && m.build === build) {
        await learn(m);
        promoting = promote(build)
          .then((done) => done && prune())
          .catch(() => {});
        return m;
      }
    } catch {
      // offline and nothing kept
    }
    return NONE;
  })().then((m) => ((entry.ok = m !== NONE), m));
  asked.set(build, entry);
  return entry.p;
}

async function keepPage(key, res, build) {
  try {
    const headers = new Headers(res.headers);
    headers.set(BUILD, build);
    const body = await res.arrayBuffer();
    await checked;
    if (killed) return;
    await (await caches.open(PAGES)).put(key, new Response(body, { status: res.status, statusText: res.statusText, headers }));
  } catch {
    // storage full: this page is not kept for offline
  }
}

/** The key a file is kept under: its address with its hash. */
const keyOf = (path, hash) => `${location.origin}${BASE}${path}?v=${hash}`;

async function asset(path, req, e) {
  const s = await state;
  // The manifest of the build this tab's page belongs to.
  const tab = s.clients[e.clientId];
  const hash = (await manifestFor(tab && tab.build)).files[path];
  e.waitUntil(promoting);
  // Not listed, or no manifest to trust: from the server (revalidated, never the browser's possibly older copy).
  if (!hash || killed) {
    const net = fetch(req.url, { cache: 'no-cache' });
    if (tab || killed) return net;
    // A tab not known yet (no id given at its navigation, its page has not said its build), and no network: the
    // file of the build last loaded, which is the page kept for offline.
    return net.catch(async (err) => {
      const last = (await manifestFor(s.current)).files[path];
      const kept = last && (await caches.match(keyOf(path, last), { cacheName: store(path) }));
      if (kept) return kept;
      throw err;
    });
  }
  // Looked up without opening the cache: nothing is created once the kill switch is thrown.
  const kept = await caches.match(keyOf(path, hash), { cacheName: store(path) });
  if (kept) return kept;
  // Asked again of the server (not the browser's own cache, which may hold the previous version).
  const res = await fetch(req.url, { cache: 'no-cache' });
  if (res.ok && res.status === 200) e.waitUntil(keep(path, hash, res.clone()));
  return res;
}

/** The cache a file is kept in. */
const store = (path) => (path.startsWith('hd/') ? HD : ASSETS);

async function keep(path, hash, res) {
  try {
    const body = await res.arrayBuffer();
    const same = (await sha(body)) === hash;
    await checked;
    if (!same || killed) return;
    await (await caches.open(store(path))).put(keyOf(path, hash), new Response(body, { headers: res.headers }));
  } catch {
    // storage full: served, not kept
  }
}

async function sha(buf) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
  return Array.from(d.slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Forgets the tabs closed, then drops what no build still of use lists: files, manifests, and the pages kept
 * from another build than the last loaded. */
async function prune() {
  await checked;
  if (killed) return;
  const s = await state;
  const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).map((c) => c.id);
  for (const id of goneClients(s.clients, open, Date.now(), GRACE)) delete s.clients[id];
  await save(s);
  const builds = liveBuilds(s);
  const lists = [];
  for (const b of builds) lists.push((await manifestFor(b)).files);
  for (const name of [ASSETS, HD]) {
    if (!(await caches.has(name)) || killed) continue;
    const cache = await caches.open(name);
    for (const k of staleAssets(lists, (await cache.keys()).map((r) => r.url), BASE)) await cache.delete(k);
  }
  if ((await caches.has(META)) && !killed) {
    const meta = await caches.open(META);
    const wanted = [INDEX, ...builds.map(manifestKey)].map((k) => location.origin + k);
    for (const r of await meta.keys()) if (!wanted.includes(r.url)) await meta.delete(r);
  }
  for (const b of asked.keys()) if (!builds.includes(b)) asked.delete(b);
  if (!(await caches.has(PAGES)) || killed) return;
  const pages = await caches.open(PAGES);
  const kept = [];
  for (const r of await pages.keys()) kept.push({ url: r.url, build: (await pages.match(r))?.headers.get(BUILD) });
  // The pages waiting for their manifest stay, while still the latest of their address.
  const waiting = Object.keys(s.waiting).map((u) => waitingKey(u, s.waiting[u]));
  for (const url of stalePages(s.current, kept)) if (!waiting.includes(url)) await pages.delete(url);
}
