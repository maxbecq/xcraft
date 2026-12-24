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
/** Build id → { p: its manifest being had, ok: had (false: not had), other: the server's is another build's, at: when asked }. */
const asked = new Map();

/** sw.json says "off": true. Unreachable or unreadable (offline, missing) counts as on. */
const switchedOff = () =>
  fetch(SWITCH, { cache: 'no-store' })
    .then(json, () => null)
    .then((j) => !!j && j.off === true);

/** A worker the browser starts again has forgotten the kill switch: read once, before anything is written. */
const checked = switchedOff().then((off) => (off ? kill() : undefined)).catch(() => {});

/** { current: the build last loaded, clients: { <tab's id>: { build, at } }, waiting: { <page's address>: build },
 * early: { <build>: [path] } }, as kept on the disk. `waiting`: the latest page of an address, kept aside until its
 * build's manifest is had. `early`: the files a tab of such a build asked for meanwhile (fonts, models), kept with it. */
const state = (async () => {
  try {
    const kept = await caches.match(INDEX, { cacheName: META });
    const s = kept && (await kept.json());
    if (s && s.clients && typeof s.clients === 'object') return { waiting: {}, early: {}, ...s };
  } catch {
    // unreadable: every tab is unknown again, served by the network until its page says its build
  }
  return { current: '', clients: {}, waiting: {}, early: {} };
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
  // A page kept aside for it, not promoted yet (a file missing then, a worker stopped since): tried again.
  e.waitUntil(state.then((s) => (assign(s, id, build), Promise.all([save(s), manifestFor(build).then((m) => (m !== NONE && (Object.values(s.waiting).includes(build) || s.early[build]) ? promoteOnce(build) : promoting))]))));
  // The server has another build's: late still, or gone for good. The page counts (src/storage.ts): this worker is
  // stopped between two of its messages.
  e.waitUntil(manifestFor(build).then(() => asked.get(build)?.other && e.source.postMessage({ xcraftOther: build })));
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
    adoptions++;
    // The build last loaded now, at once (a promotion under way must not take it back): pages waiting for another
    // build's manifest would not be served with it (an older one, after a rollback); those waiting for this one are
    // served offline from now on.
    for (const url of Object.keys(s.waiting)) if (s.waiting[url] !== build) e.waitUntil(unwait(s, url));
    await learn(m);
    // Then the pages waiting for it, and what a page of it loaded while it waited (a font).
    e.waitUntil(
      keepPage(key, res.clone(), build)
        .then(() => promoteOnce(build))
        .then(prune),
    );
  } else if (build && html) {
    // Its manifest not had yet (a CDN still giving the previous one): kept aside, the one for offline once it is.
    s.waiting[key] = build;
    turns.set(key, (turns.get(key) || 0) + 1);
    // After the previous copy is dropped: the same build's, reloaded, would otherwise be dropped after this one.
    const copy = res.clone();
    // Its manifest had while the copy was being written (a promotion then found nothing to promote): promoted now.
    e.waitUntil(unwaited.then(() => keepPage(waitingKey(key, build), copy, build)).then(() => asked.get(build)?.ok && promoteOnce(build)));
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

/** Each address's writes to the pages' cache, one after another: a promotion's copy never lands after a newer page. */
const lanes = new Map();
function onPage(url, f) {
  const p = (lanes.get(url) || Promise.resolve()).then(f).catch(() => {});
  lanes.set(url, p);
  p.then(() => lanes.get(url) === p && lanes.delete(url));
  return p;
}
/** How many times the build last loaded was set (a page adopted, or promoted): a promotion tells whether it was meanwhile. */
let adoptions = 0;
/** Address → how many pages were set waiting there: a promotion tells the page it read from a reloaded one. */
const turns = new Map();
/** Build id → when this worker last tried its promotion (a worker started since a failure tries again at once). */
const tried = new Map();

/** Build id → { p: the files its pages loaded early being kept (equip earlyOnly), again: asked again meanwhile }. */
const catchUps = new Map();

/** Keeps, apart from its promotion (a slow texture holds up no page), the files `build`'s pages loaded before its
 * manifest came: a font, a model, the HD pack's. Tried again at its tabs' next files while some are missing; asked
 * while under way (a file missing a moment back since), it runs once more after. */
function catchUp(build) {
  if (killed) return;
  const run = catchUps.get(build);
  if (run) {
    run.again = true;
    return;
  }
  const r = { again: false };
  r.p = (async () => {
    do {
      r.again = false;
      try {
        const s = await state;
        if (s.early[build]) {
          await equip(build, true);
          await save(s);
        }
      } catch {
        // tried again at a tab's next file of that build
      }
    } while (r.again && !killed);
    catchUps.delete(build);
  })();
  catchUps.set(build, r);
}

/** Build id → { p: its promotion under way, again: asked again meanwhile }. */
const promotions = new Map();
/** Build id → how many times its promotion was tried again on its own; at most RETRIES in a row. */
const retries = new Map();
const RETRIES = 3;
/** The files of a build asked for before its manifest that are kept in mind, at most. */
const EARLY = 1000;

/** Promotes `build`'s pages, then drops what is no longer of use. Asked again while under way (a file it lacked
 * just kept, its page just written), it runs once more after: one at a time, however often it is asked. */
function promoteOnce(build) {
  const run = promotions.get(build);
  if (run) {
    run.again = true;
    return (promoting = run.p);
  }
  const r = { again: false };
  r.p = (async () => {
    try {
      do {
        r.again = false;
        tried.set(build, Date.now());
        if (await promote(build)) await prune();
      } while (r.again);
    } catch {
      // tried again when next asked
    }
    promotions.delete(build);
    // Still waiting (a file missing a moment): tried again a few times though no tab asks for anything meanwhile.
    try {
      const s = await state;
      if (killed || !Object.values(s.waiting).includes(build)) retries.delete(build);
      else if ((retries.get(build) || 0) < RETRIES) {
        retries.set(build, (retries.get(build) || 0) + 1);
        setTimeout(() => promoteOnce(build), RETRY);
      }
    } catch {
      // tried again when next asked
    }
    // The worker kept alive for it, though not the next promotion.
    await catchUps.get(build)?.p;
  })();
  promotions.set(build, r);
  return (promoting = r.p);
}

/** Where a page waiting for its build's manifest is kept meanwhile. */
const waitingKey = (url, build) => `${url}?waiting=${build}`;

/** The page of `url` waiting for its manifest, if any, is no longer the latest of its address: dropped. */
async function unwait(s, url) {
  const build = s.waiting[url];
  if (!build) return;
  delete s.waiting[url];
  await onPage(url, async () => {
    if (await caches.has(PAGES)) await (await caches.open(PAGES)).delete(waitingKey(url, build));
  });
}

/** `build`'s manifest is had at last: the pages kept aside for it, still the latest of their address, become the
 * ones served offline, and it the build last loaded, unless a page has been loaded with its manifest meanwhile.
 * True when a page was promoted. */
async function promote(build) {
  const s = await state;
  // Before its downloads: a page adopted while they last is the build last loaded, not this one.
  const before = adoptions;
  if (!Object.values(s.waiting).includes(build)) {
    // Adopted since, with files its page loaded early not all kept yet (one missing a moment): kept as can be.
    catchUp(build);
    return false;
  }
  await checked;
  if (killed || !(await caches.has(PAGES))) return false;
  // Not without its files: a page served offline whose script is not on the disk shows only an error.
  if (!(await equip(build))) return false;
  let promoted = false;
  const pages = await caches.open(PAGES);
  for (const url of Object.keys(s.waiting)) {
    if (s.waiting[url] !== build) continue;
    const turn = turns.get(url);
    // In its address's turn: after the copy being written, before a newer page.
    await onPage(url, async () => {
      const kept = await pages.match(waitingKey(url, build));
      // Looked at again after each wait: a newer page of this address may have come meanwhile. Not written yet:
      // left waiting, promoted once written.
      if (s.waiting[url] !== build || !kept || killed) return;
      const prev = await pages.match(url);
      // Storage full: it throws, and the page stays waiting.
      await pages.put(url, kept);
      // Given up while being written (a build adopted elsewhere, a rollback): the page it took the place of, back.
      if (s.waiting[url] !== build) {
        if (prev) await pages.put(url, prev);
        else await pages.delete(url);
        return;
      }
      promoted = true;
      // Reloaded meanwhile: the newer copy stays waiting, promoted once written.
      if (turns.get(url) !== turn) return;
      delete s.waiting[url];
      await pages.delete(waitingKey(url, build));
    });
  }
  if (promoted && adoptions === before) {
    s.current = build;
    adoptions++;
    // As at an adoption: the pages waiting for another build's manifest would not be served with this one.
    for (const url of Object.keys(s.waiting)) if (s.waiting[url] !== build) await unwait(s, url);
  }
  await save(s);
  if (promoted) catchUp(build);
  return promoted;
}

/**
 * Keeps the files a page of `build` needs offline and the device does not have in that build's version: its
 * scripts and styles (assets/) and the files kept in another version; `earlyOnly`, those its tabs asked for before
 * its manifest was had (fonts, models, the HD pack's). A page loaded before its manifest was had took them from the
 * network, unkept; the files that did not change are kept already, under the same hash.
 * True when the scripts and kept files are on the disk (`earlyOnly`: always; those missing stay in mind).
 */
async function equip(build, earlyOnly = false) {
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
  if (await caches.has(HD)) {
    for (const r of await (await caches.open(HD)).keys()) {
      const u = new URL(r.url);
      const path = u.pathname.slice(BASE.length);
      have.set(path, [...(have.get(path) || []), u.searchParams.get('v')]);
    }
  }
  const early = (await state).early[build] || [];
  // A promotion waits for its scripts and the files kept in another version only; those its pages loaded early are
  // kept after (catchUp): one missing a moment (a sound) holds up no page. The HD pack's last, and only while the
  // player keeps it (unticked: its cache is gone).
  const hd = earlyOnly && (await caches.has(HD));
  const missing = Object.keys(m.files)
    .filter((p) => (p.startsWith('hd/') ? hd && early.includes(p) : earlyOnly ? early.includes(p) : p.startsWith('assets/') || have.has(p)) && !(have.get(p) || []).includes(m.files[p]))
    .sort((a, b) => Number(a.startsWith('hd/')) - Number(b.startsWith('hd/')));
  /** The files asked for early now on the disk (or not in the manifest): no longer kept in mind. */
  const done = new Set(early.filter((p) => !m.files[p] || (have.get(p) || []).includes(m.files[p])));
  for (const path of missing) {
    if (killed) return false;
    try {
      const res = await fetch(BASE + path, { cache: 'no-cache' });
      // The HD pack unticked meanwhile: its cache gone, not made again.
      if (path.startsWith('hd/') && !(await caches.has(HD))) break;
      if (res.ok && res.status === 200) await keep(path, m.files[path], res);
    } catch {
      // offline again: tried again at a tab's next file of that build, or when it says its build
    }
    if (await caches.match(keyOf(path, m.files[path]), { cacheName: store(path) })) done.add(path);
    // A promotion waits for all of them; the files an adopted page loaded early are kept as can be.
    else if (!earlyOnly) return false;
  }
  // Those added meanwhile (a tab still loading) stay in mind.
  const s = await state;
  if (s.early[build]) {
    s.early[build] = s.early[build].filter((p) => !done.has(p));
    if (!s.early[build].length) delete s.early[build];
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
      entry.other = !!(m && m.files && m.build !== build);
      if (m && m.files && m.build === build) {
        await learn(m);
        promoteOnce(build);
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
    await onPage(url0(key), async () => {
      if (!killed) await (await caches.open(PAGES)).put(key, new Response(body, { status: res.status, statusText: res.statusText, headers }));
    });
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
  const m = await manifestFor(tab && tab.build);
  const hash = m.files[path];
  e.waitUntil(promoting);
  // A page of its build still waiting, its manifest had: its promotion is tried again now and then (a file missing
  // a moment, a worker started since it failed), whatever the file.
  const waits = !!tab && Object.values(s.waiting).includes(tab.build);
  if ((waits || (tab && s.early[tab.build])) && m !== NONE && !killed && !(Date.now() - (tried.get(tab.build) || 0) < RETRY)) e.waitUntil(promoteOnce(tab.build));
  // Not listed, or no manifest to trust: from the server (revalidated, never the browser's possibly older copy).
  if (!hash || killed) {
    // Its build's manifest not had yet: what its page loaded meanwhile is kept with the page, once it is.
    if (waits && !killed) {
      const early = (s.early[tab.build] ||= []);
      if (!early.includes(path) && early.length < EARLY) {
        early.push(path);
        e.waitUntil(save(s));
      }
    }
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
  // Missing a moment as its page's manifest came: kept with its page once it can be had.
  if (waits && !(res.ok && res.status === 200)) {
    const early = (s.early[tab.build] ||= []);
    if (!early.includes(path) && early.length < EARLY) {
      early.push(path);
      // Tried again at once (its page may have been promoted while this request was on its way).
      e.waitUntil(save(s).then(() => promoteOnce(tab.build)));
    }
  }
  if (res.ok && res.status === 200) {
    const kept = keep(path, hash, res.clone());
    // A page of its build still waiting: its promotion may have lacked this very file (a 404 a moment), tried again.
    e.waitUntil(waits ? kept.then(() => promoteOnce(tab.build)) : kept);
  }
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
  const builds = liveBuilds(s);
  // Kept in mind while of use (until its files are kept: equip).
  for (const b of Object.keys(s.early)) if (!builds.includes(b) && !Object.values(s.waiting).includes(b)) delete s.early[b];
  await save(s);
  // A page adopted meanwhile (another build in use): this clean-up stops, the adoption makes its own after.
  const sig = builds.join();
  const moved = () => killed || liveBuilds(s).join() !== sig;
  const lists = [];
  for (const b of builds) lists.push((await manifestFor(b)).files);
  for (const name of [ASSETS, HD]) {
    if (!(await caches.has(name)) || moved()) continue;
    const cache = await caches.open(name);
    for (const k of staleAssets(lists, (await cache.keys()).map((r) => r.url), BASE)) {
      if (moved()) return;
      await cache.delete(k);
    }
  }
  if ((await caches.has(META)) && !moved()) {
    const meta = await caches.open(META);
    const wanted = [INDEX, ...builds.map(manifestKey)].map((k) => location.origin + k);
    for (const r of await meta.keys()) {
      if (moved()) return;
      if (!wanted.includes(r.url)) await meta.delete(r);
    }
  }
  for (const b of asked.keys()) if (!builds.includes(b)) asked.delete(b);
  for (const b of tried.keys()) if (!builds.includes(b)) tried.delete(b);
  for (const url of turns.keys()) if (!s.waiting[url]) turns.delete(url);
  if (!(await caches.has(PAGES)) || killed) return;
  const pages = await caches.open(PAGES);
  const kept = [];
  for (const r of await pages.keys()) kept.push({ url: r.url, build: (await pages.match(r))?.headers.get(BUILD) });
  for (const url of stalePages(s.current, kept)) {
    // In its address's turn, looked at again there: a newer page may have been written since the list was made.
    await onPage(url0(url), async () => {
      // The pages waiting for their manifest stay, while still the latest of their address.
      if (Object.keys(s.waiting).some((u) => waitingKey(u, s.waiting[u]) === url)) return;
      const r = await pages.match(url);
      if (r && stalePages(s.current, [{ url, build: r.headers.get(BUILD) }]).length) await pages.delete(url);
    });
  }
}
