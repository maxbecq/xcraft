import { describe, expect, it } from 'vitest';
// Node, reached at run time (the project carries no Node types).
const [fs, vm] = ['node:fs', 'node:vm'];
const { readFileSync } = (await import(/* @vite-ignore */ fs)) as { readFileSync(path: string, enc: string): string };
const { runInNewContext } = (await import(/* @vite-ignore */ vm)) as { runInNewContext(code: string, context: object): unknown };

/**
 * public/sw.js itself, run against a stand-in site, Cache Storage and set of tabs: what each tab is served when
 * two builds are about (two tabs across a deploy, a CDN still giving the previous manifest).
 */
const ORIGIN = 'https://x.io';
const BASE = '/xcraft/';

async function sha(text: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return Array.from(d.slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
}

type Build = { id: string; files: Record<string, string> };
/** `id`: twelve hex digits, as the build writes them. */
const build = (n: number, files: Record<string, string>): Build => ({ id: String(n).padStart(12, '0'), files });
const pageOf = (b: Build) => `<!doctype html><meta name="xcraft-build" content="${b.id}" /><p>page ${b.id}</p>`;
const manifestOf = async (b: Build) => ({ build: b.id, files: Object.fromEntries(await Promise.all(Object.entries(b.files).map(async ([p, c]) => [p, await sha(c)]))) });

/** The site (what GitHub Pages serves now), the device's caches and its open tabs. They outlive a worker. */
function device() {
  const site = { live: null as Build | null, manifest: null as Build | null, off: false, down: false, asked: [] as string[], missing: new Set<string>() };
  /** Holds a write to Cache Storage until it resolves (a slow disk), for the keys it returns a promise for. */
  const disk = { hold: (_key: string, _op: 'put' | 'delete'): Promise<void> | undefined => undefined };
  const stores = new Map<string, Map<string, Response>>();
  const tabs = new Set<string>();
  const clock = { now: 1_000_000 };
  /** The worker's timers: run only when a test says (`timers.run()`). */
  const timers = { due: [] as (() => void)[], run: () => timers.due.splice(0).forEach((f) => f()) };
  const cacheOf = (name: string) => {
    const store = stores.get(name)!;
    const key = (k: string | { url: string }) => new URL(typeof k === 'string' ? k : k.url, ORIGIN).href;
    return {
      match: async (k: string | { url: string }) => store.get(key(k))?.clone(),
      put: async (k: string | { url: string }, res: Response) => {
        await disk.hold(key(k), 'put');
        store.set(key(k), res);
      },
      delete: async (k: string | { url: string }) => {
        await disk.hold(key(k), 'delete');
        return store.delete(key(k));
      },
      keys: async () => [...store.keys()].map((url) => ({ url })),
    };
  };
  const caches = {
    open: async (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      return cacheOf(name);
    },
    has: async (name: string) => stores.has(name),
    delete: async (name: string) => stores.delete(name),
    keys: async () => [...stores.keys()],
    match: async (k: string, o: { cacheName: string }) => (stores.has(o.cacheName) ? cacheOf(o.cacheName).match(k) : undefined),
  };
  const fetch = async (input: string | { url: string }) => {
    const path = new URL(typeof input === 'string' ? input : input.url, ORIGIN).pathname.slice(BASE.length);
    site.asked.push(path);
    if (site.down || !site.live) throw new TypeError('offline');
    if (path === 'sw.json') return Response.json({ off: site.off });
    if (path === 'asset-manifest.json') return site.manifest ? Response.json(await manifestOf(site.manifest)) : new Response('', { status: 503 });
    if (path === '' || path.endsWith('/')) return new Response(pageOf(site.live), { headers: { 'content-type': 'text/html; charset=utf-8' } });
    const body = site.live.files[path];
    return body === undefined || site.missing.has(path) ? new Response('', { status: 404 }) : new Response(body);
  };

  /** A worker started on this device (the browser stops and restarts it at will). */
  const start = () => {
    const on: Record<string, (e: never) => void> = {};
    let unregistered = false;
    const self = {
      addEventListener: (kind: string, f: (e: never) => void) => void (on[kind] = f),
      skipWaiting: () => {},
      registration: { scope: ORIGIN + BASE, unregister: async () => void (unregistered = true) },
      clients: { claim: async () => {}, matchAll: async () => [...tabs].map((id) => ({ id })) },
    };
    const context = { self, caches, fetch, location: { origin: ORIGIN }, crypto, Response, Headers, URL, Date: { now: () => clock.now }, setTimeout: (f: () => void) => void timers.due.push(f), Uint8Array, Array, Promise, JSON, Object, Set, Map };
    Object.assign(context, { importScripts: (f: string) => runInNewContext(readFileSync(`public/${f}`, 'utf8'), context) });
    runInNewContext(readFileSync('public/sw.js', 'utf8'), context);
    /** One request of a tab, answered by the worker (or by the network when it lets it through). */
    const ask = async (tab: string, path: string, navigate: boolean, anonymous = false): Promise<Response> => {
      const pending: Promise<unknown>[] = [];
      let answer: Promise<Response> | undefined;
      const request = { url: ORIGIN + BASE + path, method: 'GET', mode: navigate ? 'navigate' : 'cors', headers: new Headers() };
      const event = { request, clientId: navigate ? '' : tab, resultingClientId: navigate && !anonymous ? tab : '', respondWith: (p: Promise<Response>) => void (answer = Promise.resolve(p)), waitUntil: (p: Promise<unknown>) => void pending.push(p) };
      on.fetch(event as never);
      const res = await (answer ?? fetch(request.url));
      await Promise.all(pending);
      return res;
    };
    return {
      /** Opens (or reloads) the page in a tab; resolves to its HTML. `anonymous`: a browser that does not say
       * which tab a page is for (no resultingClientId: Safari before 16). */
      open: async (tab: string, anonymous = false) => {
        const res = await ask(tab, '', true, anonymous);
        tabs.add(tab);
        return res.text();
      },
      /** Opens a page at another address (the editor's). */
      openAt: async (tab: string, path: string) => {
        const res = await ask(tab, path, true);
        tabs.add(tab);
        return res.text();
      },
      /** A file asked by a tab's page. */
      get: async (tab: string, path: string) => (await ask(tab, path, false)).text(),
      /** The page tells the worker its build (src/storage.ts). */
      tell: async (tab: string, id: string) => {
        const pending: Promise<unknown>[] = [];
        const said: unknown[] = [];
        on.message?.({ data: { xcraftBuild: id }, source: { id: tab, postMessage: (m: unknown) => said.push(m) }, waitUntil: (p: Promise<unknown>) => void pending.push(p) } as never);
        await Promise.all(pending);
        return said;
      },
      get unregistered() {
        return unregistered;
      },
    };
  };
  const deploy = (b: Build, withManifest = true) => {
    site.live = b;
    if (withManifest) site.manifest = b;
  };
  const kept = (name: string) => [...(stores.get(name)?.keys() ?? [])];
  return { site, disk, tabs, clock, timers, start, deploy, kept, stores };
}

const N1 = build(1, { 'models/puits.glb': 'puits v1', 'models/tour.glb': 'tour v1' });
const N2 = build(2, { 'models/puits.glb': 'puits v2', 'models/tour.glb': 'tour v2' });

describe('service worker, two builds about', () => {
  it('a tab still on the previous build keeps the files it loaded, once another tab opened the new one', async () => {
    const d = device();
    const sw = d.start();
    d.deploy(N1);
    await sw.open('A');
    expect(await sw.get('A', 'models/puits.glb')).toBe('puits v1');
    d.deploy(N2);
    expect(await sw.open('B')).toContain(N2.id);
    expect(await sw.get('B', 'models/puits.glb')).toBe('puits v2');
    // A's page is build 1: the model it already had, not build 2's (and nothing at all offline, before).
    expect(await sw.get('A', 'models/puits.glb')).toBe('puits v1');
    d.site.down = true;
    expect(await sw.get('A', 'models/puits.glb')).toBe('puits v1');
    expect(await sw.get('B', 'models/puits.glb')).toBe('puits v2');
  });

  it('never keeps the new build’s file under the previous build’s hash', async () => {
    const d = device();
    const sw = d.start();
    d.deploy(N1);
    await sw.open('A');
    d.deploy(N2);
    await sw.open('B');
    // A never loaded the tower: only the server's (build 2) can be had. Served, but not kept as build 1's.
    expect(await sw.get('A', 'models/tour.glb')).toBe('tour v2');
    const v1 = (await manifestOf(N1)).files['models/tour.glb'];
    expect(d.kept('xcraft-assets').some((k) => k.endsWith(`?v=${v1}`))).toBe(false);
  });

  it('a fresh page is not served the previous build’s files while the CDN still gives the previous manifest', async () => {
    const d = device();
    const sw = d.start();
    d.deploy(N1);
    await sw.open('A');
    await sw.get('A', 'models/puits.glb');
    d.tabs.delete('A');
    d.deploy(N2, false); // the page is build 2, asset-manifest.json still build 1
    expect(await sw.open('B')).toContain(N2.id);
    expect(await sw.get('B', 'models/puits.glb')).toBe('puits v2');
    // The manifest comes at last: build 2's files are kept from then on.
    d.deploy(N2);
    d.clock.now += 11_000;
    expect(await sw.get('B', 'models/puits.glb')).toBe('puits v2');
    d.site.down = true;
    expect(await sw.get('B', 'models/puits.glb')).toBe('puits v2');
  });

  it('a page whose manifest came late is the one kept for offline, once its manifest is had', async () => {
    const d = device();
    const sw = d.start();
    d.deploy(N1);
    await sw.open('A');
    await sw.get('A', 'models/puits.glb');
    d.tabs.delete('A');
    d.deploy(N2, false); // the page is build 2, asset-manifest.json still build 1
    await sw.open('B');
    // Offline now: its manifest was never had, so build 1's page and files still go together.
    d.site.down = true;
    expect(await sw.open('C')).toContain(N1.id);
    d.tabs.delete('C');
    // Back online, the manifest comes at last, through a file of B's.
    d.site.down = false;
    d.deploy(N2);
    d.clock.now += 11_000;
    expect(await sw.get('B', 'models/puits.glb')).toBe('puits v2');
    d.site.down = true;
    expect(await sw.open('D')).toContain(N2.id);
    expect(await sw.get('D', 'models/puits.glb')).toBe('puits v2');
  });

  it('a page waiting for its manifest is not promoted over a newer one of the same address', async () => {
    const d = device();
    const sw = d.start();
    d.deploy(N1);
    await sw.open('A');
    d.deploy(N2, false);
    await sw.open('B'); // build 2, waiting for its manifest
    d.deploy(N1); // a rollback: build 1 again, with its manifest
    await sw.open('A');
    d.site.manifest = N2; // build 2's manifest shows up late all the same
    d.clock.now += 11_000;
    await sw.get('B', 'models/puits.glb');
    d.site.down = true;
    expect(await sw.open('E')).toContain(N1.id);
  });

  it('a page promoted for offline has its scripts and changed files, though it loaded them before its manifest', async () => {
    const d = device();
    const sw = d.start();
    const B1 = build(11, { 'assets/main.js': 'main v1', 'models/puits.glb': 'puits v1', 'models/tour.glb': 'tour', 'models/neuf.glb': 'neuf' });
    const B2 = build(12, { 'assets/main.js': 'main v2', 'models/puits.glb': 'puits v2', 'models/tour.glb': 'tour', 'models/neuf.glb': 'neuf' });
    d.deploy(B1);
    await sw.open('A');
    await sw.get('A', 'assets/main.js');
    await sw.get('A', 'models/puits.glb');
    await sw.get('A', 'models/tour.glb');
    d.tabs.delete('A');
    d.deploy(B2, false); // the CDN still gives build 1's manifest
    await sw.open('B');
    await sw.get('B', 'assets/main.js'); // from the network, unkept: no manifest of its build yet
    await sw.get('B', 'models/puits.glb');
    d.deploy(B2);
    d.clock.now += 11_000;
    await sw.get('B', 'models/neuf.glb'); // its manifest comes with this one: the page is promoted
    d.site.down = true;
    expect(await sw.open('D')).toContain(B2.id);
    expect(await sw.get('D', 'assets/main.js')).toBe('main v2');
    expect(await sw.get('D', 'models/puits.glb')).toBe('puits v2');
    expect(await sw.get('D', 'models/tour.glb')).toBe('tour'); // unchanged: the one kept under the same hash
  });

  it('a page is not promoted for offline while its scripts cannot be had', async () => {
    const d = device();
    const sw = d.start();
    const B1 = build(21, { 'assets/main.js': 'main v1' });
    const B2 = build(22, { 'assets/main.js': 'main v2', 'models/neuf.glb': 'neuf' });
    d.deploy(B1);
    await sw.open('A');
    await sw.get('A', 'assets/main.js');
    d.tabs.delete('A');
    d.deploy(B2, false);
    await sw.open('B');
    d.deploy({ ...B2, files: { 'models/neuf.glb': 'neuf' } }); // its script missing on the server meanwhile
    d.site.manifest = B2;
    d.clock.now += 11_000;
    await sw.get('B', 'models/neuf.glb');
    d.site.down = true;
    // The previous build's page, with its own script, rather than a page that cannot start.
    expect(await sw.open('D')).toContain(B1.id);
    expect(await sw.get('D', 'assets/main.js')).toBe('main v1');
  });

  it.each([
    ['after a page of the previous build', true],
    ['on a device with no page kept yet', false],
  ])('a page whose manifest comes while it is still being written is promoted once written, %s', async (_, before) => {
    const d = device();
    const sw = d.start();
    if (before) {
      d.deploy(N1);
      await sw.open('A');
      await sw.get('A', 'models/puits.glb');
      d.tabs.delete('A');
    }
    d.deploy(N2, false);
    // The page kept aside reaches the disk slowly: its manifest comes through a file of its in the meantime.
    let release = () => {};
    let held = false;
    const slow = new Promise<void>((r) => (release = r));
    d.disk.hold = (key) => (key.includes('?waiting=') ? ((held = true), slow) : undefined);
    const opening = sw.open('B');
    for (let i = 0; i < 200 && !held; i++) await new Promise((r) => setTimeout(r, 1));
    expect(held).toBe(true);
    d.deploy(N2);
    d.clock.now += 11_000;
    const getting = sw.get('B', 'models/puits.glb');
    await new Promise((r) => setTimeout(r, 50));
    release();
    await Promise.all([opening, getting]);
    d.site.down = true;
    expect(await sw.open('D')).toContain(N2.id);
  });

  it('a page reloaded while its manifest comes is promoted once its copy is written again', async () => {
    const d = device();
    const sw = d.start();
    d.deploy(N1);
    await sw.open('A');
    d.tabs.delete('A');
    d.deploy(N2, false);
    await sw.open('B');
    let release = () => {};
    let held = false;
    const slow = new Promise<void>((r) => (release = r));
    d.disk.hold = (key) => (key.includes('?waiting=') ? ((held = true), slow) : undefined);
    const reloading = sw.open('B'); // the copy dropped, written again slowly
    for (let i = 0; i < 200 && !held; i++) await new Promise((r) => setTimeout(r, 1));
    d.deploy(N2);
    d.clock.now += 11_000;
    const getting = sw.get('B', 'models/puits.glb');
    await new Promise((r) => setTimeout(r, 50));
    release();
    await Promise.all([reloading, getting]);
    d.site.down = true;
    expect(await sw.open('D')).toContain(N2.id);
  });

  it('a page is promoted once a file that could not be had at its manifest’s coming is had', async () => {
    const d = device();
    const sw = d.start();
    const B1 = build(21, { 'assets/main.js': 'main v1', 'models/puits.glb': 'puits v1' });
    const B2 = build(22, { 'assets/main.js': 'main v2', 'models/puits.glb': 'puits v2' });
    d.deploy(B1);
    await sw.open('A');
    await sw.get('A', 'assets/main.js');
    d.tabs.delete('A');
    d.deploy(B2, false);
    await sw.open('B');
    d.deploy(B2);
    d.site.missing.add('assets/main.js'); // a moment's 404 as its manifest comes
    d.clock.now += 11_000;
    await sw.get('B', 'models/puits.glb');
    d.site.missing.clear();
    expect(await sw.get('B', 'assets/main.js')).toBe('main v2'); // had again, and kept
    d.site.down = true;
    expect(await sw.open('D')).toContain(B2.id);
    expect(await sw.get('D', 'assets/main.js')).toBe('main v2');
  });

  it('a page is promoted when it says its build again, to a worker started since its promotion failed', async () => {
    const d = device();
    const sw = d.start();
    const B1 = build(31, { 'assets/main.js': 'main v1', 'models/puits.glb': 'puits v1' });
    const B2 = build(32, { 'assets/main.js': 'main v2', 'models/puits.glb': 'puits v2' });
    d.deploy(B1);
    await sw.open('A');
    await sw.get('A', 'assets/main.js');
    d.tabs.delete('A');
    d.deploy(B2, false);
    await sw.open('B');
    d.deploy(B2);
    d.site.missing.add('assets/main.js');
    d.clock.now += 11_000;
    await sw.get('B', 'models/puits.glb');
    d.site.missing.clear();
    const again = d.start(); // the browser stopped the worker meanwhile
    await again.tell('B', B2.id);
    d.site.down = true;
    expect(await again.open('D')).toContain(B2.id);
    expect(await again.get('D', 'assets/main.js')).toBe('main v2');
  });

  it('a page is promoted once its tab has the file again, from a worker started since its promotion failed', async () => {
    const d = device();
    const sw = d.start();
    const B1 = build(51, { 'assets/main.js': 'main v1', 'models/puits.glb': 'puits v1' });
    const B2 = build(52, { 'assets/main.js': 'main v2', 'models/puits.glb': 'puits v2' });
    d.deploy(B1);
    await sw.open('A');
    await sw.get('A', 'assets/main.js');
    d.tabs.delete('A');
    d.deploy(B2, false);
    await sw.open('B');
    d.deploy(B2);
    d.site.missing.add('assets/main.js');
    d.clock.now += 11_000;
    await sw.get('B', 'models/puits.glb');
    d.site.missing.clear();
    const again = d.start(); // stopped and started again: no page event, the tab only asks for the file again
    expect(await again.get('B', 'assets/main.js')).toBe('main v2');
    d.site.down = true;
    expect(await again.open('D')).toContain(B2.id);
  });

  it('the files a page loaded while waiting for its manifest are kept with it, from a worker started since', async () => {
    const d = device();
    const sw = d.start();
    const B1 = build(61, { 'assets/main.js': 'main v1' });
    const B2 = build(62, { 'assets/main.js': 'main v2', 'fonts/vt323.woff2': 'vt323', 'models/neuf.glb': 'neuf' });
    d.deploy(B1);
    await sw.open('A');
    d.tabs.delete('A');
    d.deploy(B2, false);
    await sw.open('B');
    await sw.get('B', 'fonts/vt323.woff2');
    const again = d.start();
    d.deploy(B2);
    d.clock.now += 11_000;
    await again.get('B', 'models/neuf.glb');
    d.site.down = true;
    expect(await again.open('D')).toContain(B2.id);
    expect(await again.get('D', 'fonts/vt323.woff2')).toBe('vt323');
  });

  it('a page promoted for offline keeps the files it loaded while waiting for its manifest, fonts too', async () => {
    const d = device();
    const sw = d.start();
    const B1 = build(41, { 'assets/main.js': 'main v1', 'fonts/fonts.css': 'css' });
    const B2 = build(42, { 'assets/main.js': 'main v2', 'fonts/fonts.css': 'css', 'fonts/vt323.woff2': 'vt323', 'models/neuf.glb': 'neuf' });
    d.deploy(B1);
    await sw.open('A'); // its page asked for no font: none on the disk
    d.tabs.delete('A');
    d.deploy(B2, false);
    await sw.open('B');
    await sw.get('B', 'assets/main.js');
    await sw.get('B', 'fonts/fonts.css');
    await sw.get('B', 'fonts/vt323.woff2');
    d.deploy(B2);
    d.clock.now += 11_000;
    await sw.get('B', 'models/neuf.glb');
    d.site.down = true;
    expect(await sw.open('D')).toContain(B2.id);
    expect(await sw.get('D', 'fonts/fonts.css')).toBe('css');
    expect(await sw.get('D', 'fonts/vt323.woff2')).toBe('vt323');
  });

  it('a promotion’s copy never lands after a newer page of the same address', async () => {
    const d = device();
    const sw = d.start();
    d.deploy(N1);
    await sw.open('A');
    d.tabs.delete('A');
    d.deploy(N2, false);
    await sw.open('B');
    let release = () => {};
    let held = false;
    const slow = new Promise<void>((r) => (release = r));
    d.disk.hold = (key) => (key === ORIGIN + BASE && !held ? ((held = true), slow) : undefined);
    d.deploy(N2);
    d.clock.now += 11_000;
    const getting = sw.get('B', 'models/puits.glb'); // its promotion, written slowly
    for (let i = 0; i < 200 && !held; i++) await new Promise((r) => setTimeout(r, 1));
    expect(held).toBe(true);
    const N3 = build(3, { 'models/puits.glb': 'puits v3' });
    d.deploy(N3);
    const opening = sw.open('C');
    await new Promise((r) => setTimeout(r, 50));
    release();
    await Promise.all([getting, opening]);
    d.site.down = true;
    expect(await sw.open('D')).toContain(N3.id);
  });

  it('a page whose promotion could not be written stays waiting, and is promoted later', async () => {
    const d = device();
    const sw = d.start();
    d.deploy(N1);
    await sw.open('A');
    d.tabs.delete('A');
    d.deploy(N2, false);
    await sw.open('B');
    let full = true;
    d.disk.hold = (key, op) => (key === ORIGIN + BASE && op === 'put' && full ? Promise.reject(new Error('quota')) : undefined);
    d.deploy(N2);
    d.clock.now += 11_000;
    await sw.get('B', 'models/puits.glb');
    expect(d.kept('xcraft-pages').some((k) => k.includes('?waiting='))).toBe(true); // still waiting
    full = false;
    await sw.tell('B', N2.id); // room again on the disk; the page says its build
    d.site.down = true;
    expect(await sw.open('D')).toContain(N2.id);
  });

  it('a worker started since a promotion failed tries it again at the first file its tab asks for', async () => {
    const d = device();
    const sw = d.start();
    const B1 = build(71, { 'assets/main.js': 'main v1' });
    const B2 = build(72, { 'assets/main.js': 'main v2', 'fonts/vt323.woff2': 'vt323', 'models/neuf.glb': 'neuf' });
    d.deploy(B1);
    await sw.open('A');
    d.tabs.delete('A');
    d.deploy(B2, false);
    await sw.open('B');
    await sw.get('B', 'fonts/vt323.woff2');
    d.deploy(B2);
    d.site.missing.add('fonts/vt323.woff2');
    d.clock.now += 11_000;
    await sw.get('B', 'models/neuf.glb');
    d.site.missing.clear();
    const again = d.start();
    expect(await again.get('B', 'models/neuf.glb')).toBe('neuf'); // from the disk
    d.site.down = true;
    expect(await again.open('D')).toContain(B2.id);
    expect(await again.get('D', 'fonts/vt323.woff2')).toBe('vt323');
  });

  it('a page reloaded once its manifest is had keeps what it loaded while it waited', async () => {
    const d = device();
    const sw = d.start();
    const B1 = build(81, { 'assets/main.js': 'main v1' });
    const B2 = build(82, { 'assets/main.js': 'main v2', 'fonts/vt323.woff2': 'vt323' });
    d.deploy(B1);
    await sw.open('A');
    d.tabs.delete('A');
    d.deploy(B2, false);
    await sw.open('B');
    await sw.get('B', 'fonts/vt323.woff2');
    d.deploy(B2);
    await sw.open('B'); // reloaded, with its manifest this time; offline before it asks for the font again
    d.site.down = true;
    expect(await sw.open('D')).toContain(B2.id);
    expect(await sw.get('D', 'fonts/vt323.woff2')).toBe('vt323');
  });

  it('a page is promoted at a later file from the disk, once the one it lacked is back', async () => {
    const d = device();
    const sw = d.start();
    const B1 = build(91, { 'assets/main.js': 'main v1' });
    const B2 = build(92, { 'assets/main.js': 'main v2', 'fonts/vt323.woff2': 'vt323', 'models/neuf.glb': 'neuf' });
    d.deploy(B1);
    await sw.open('A');
    d.tabs.delete('A');
    d.deploy(B2, false);
    await sw.open('B');
    await sw.get('B', 'fonts/vt323.woff2');
    d.deploy(B2);
    d.site.missing.add('fonts/vt323.woff2');
    d.clock.now += 11_000;
    await sw.get('B', 'models/neuf.glb');
    d.site.missing.clear();
    d.clock.now += 11_000;
    await sw.get('B', 'models/neuf.glb'); // from the disk, the same worker
    d.site.down = true;
    expect(await sw.open('D')).toContain(B2.id);
    expect(await sw.get('D', 'fonts/vt323.woff2')).toBe('vt323');
  });

  it('a page whose promotion met a 404 a moment is promoted later, though its tab asks for nothing more', async () => {
    const d = device();
    const sw = d.start();
    const B1 = build(161, { 'assets/main.js': 'main v1', 'models/tour.glb': 'tour v1' });
    const B2 = build(162, { 'assets/main.js': 'main v2', 'models/tour.glb': 'tour v2', 'models/neuf.glb': 'neuf' });
    d.deploy(B1);
    await sw.open('A');
    await sw.get('A', 'models/tour.glb'); // kept in build 1: build 2's promotion waits for it
    d.tabs.delete('A');
    d.deploy(B2, false);
    await sw.open('B');
    d.deploy(B2);
    d.site.missing.add('models/tour.glb');
    d.clock.now += 11_000;
    await sw.get('B', 'models/neuf.glb'); // brings the manifest; the promotion meets the 404
    d.site.missing.clear();
    d.clock.now += 11_000;
    d.timers.run();
    await new Promise((r) => setTimeout(r, 50));
    d.site.down = true;
    expect(await sw.open('D')).toContain(B2.id);
    expect(await sw.get('D', 'models/tour.glb')).toBe('tour v2');
  });

  it('a page adopted keeps the files it loaded early that can be had, though one is missing a moment', async () => {
    const d = device();
    const sw = d.start();
    const B1 = build(101, { 'assets/main.js': 'main v1' });
    const B2 = build(102, { 'assets/main.js': 'main v2', 'fonts/a.woff2': 'a', 'fonts/b.woff2': 'b' });
    d.deploy(B1);
    await sw.open('A');
    d.tabs.delete('A');
    d.deploy(B2, false);
    await sw.open('B');
    await sw.get('B', 'fonts/a.woff2');
    await sw.get('B', 'fonts/b.woff2');
    d.deploy(B2);
    d.site.missing.add('fonts/a.woff2');
    await sw.open('B'); // reloaded with its manifest
    d.site.missing.clear();
    d.site.down = true;
    expect(await sw.get('B', 'fonts/b.woff2')).toBe('b');
  });

  it('a page adopted at another address is not taken back by a late promotion under way', async () => {
    const d = device();
    const sw = d.start();
    d.deploy(N1);
    await sw.open('A');
    d.tabs.delete('A');
    d.deploy(N2, false);
    await sw.open('B'); // waiting at the game's address
    let release = () => {};
    let held = false;
    const slow = new Promise<void>((r) => (release = r));
    d.disk.hold = (key, op) => (key.includes('asset-manifest.json?build=') && op === 'put' && !held ? ((held = true), slow) : undefined);
    const N3 = build(3, { 'models/puits.glb': 'puits v3' });
    d.deploy(N3);
    const editing = sw.openAt('E', 'editeur/'); // adopted, its manifest written slowly
    for (let i = 0; i < 200 && !held; i++) await new Promise((r) => setTimeout(r, 1));
    expect(held).toBe(true);
    // Meanwhile a CDN edge gives build 2's manifest to a file of B's.
    d.site.manifest = N2;
    d.clock.now += 11_000;
    await sw.get('B', 'models/puits.glb');
    release();
    await editing;
    d.site.down = true;
    expect(await sw.openAt('F', 'editeur/')).toContain(N3.id);
  });

  it('a page written since the clean-up listed what to drop is not dropped', async () => {
    const d = device();
    const sw = d.start();
    d.deploy(N1);
    await sw.open('A');
    await sw.openAt('E', 'editeur/');
    await sw.openAt('C', 'carte/');
    let release = () => {};
    let held = false;
    const slow = new Promise<void>((r) => (release = r));
    d.disk.hold = (key, op) => (key.endsWith('/editeur/') && op === 'delete' && !held ? ((held = true), slow) : undefined);
    d.deploy(N2);
    const opening = sw.open('B'); // its clean-up drops the build 1 pages, slowly
    for (let i = 0; i < 200 && !held; i++) await new Promise((r) => setTimeout(r, 1));
    expect(held).toBe(true);
    const N3 = build(3, { 'models/puits.glb': 'puits v3' });
    d.deploy(N3);
    const map = sw.openAt('G', 'carte/');
    await new Promise((r) => setTimeout(r, 20));
    release();
    await Promise.all([opening, map]);
    d.site.down = true;
    expect(await sw.openAt('H', 'carte/')).toContain(N3.id);
  });

  it('a promotion given up while being written (a rollback elsewhere) puts the page it replaced back', async () => {
    const d = device();
    const sw = d.start();
    d.deploy(N1);
    await sw.open('A');
    d.tabs.delete('A');
    d.deploy(N2, false);
    await sw.open('B');
    let release = () => {};
    let held = false;
    const slow = new Promise<void>((r) => (release = r));
    d.disk.hold = (key, op) => (key === ORIGIN + BASE && op === 'put' && !held ? ((held = true), slow) : undefined);
    d.deploy(N2);
    d.clock.now += 11_000;
    const getting = sw.get('B', 'models/puits.glb');
    for (let i = 0; i < 200 && !held; i++) await new Promise((r) => setTimeout(r, 1));
    expect(held).toBe(true);
    d.deploy(N1); // rolled back
    const editing = sw.openAt('E', 'editeur/');
    await new Promise((r) => setTimeout(r, 20));
    release();
    await Promise.all([getting, editing]);
    d.site.down = true;
    expect(await sw.open('D')).toContain(N1.id);
    expect(await sw.openAt('F', 'editeur/')).toContain(N1.id);
  });

  it('a page adopted gets a file it loaded early once it can be had again', async () => {
    const d = device();
    const sw = d.start();
    const B1 = build(111, { 'assets/main.js': 'main v1' });
    const B2 = build(112, { 'assets/main.js': 'main v2', 'fonts/a.woff2': 'a', 'models/neuf.glb': 'neuf' });
    d.deploy(B1);
    await sw.open('A');
    d.tabs.delete('A');
    d.deploy(B2, false);
    await sw.open('B');
    await sw.get('B', 'fonts/a.woff2');
    d.deploy(B2);
    d.site.missing.add('fonts/a.woff2');
    await sw.open('B'); // reloaded with its manifest, the font missing a moment
    d.site.missing.clear();
    d.clock.now += 11_000;
    await sw.get('B', 'models/neuf.glb');
    d.site.down = true;
    expect(await sw.get('B', 'fonts/a.woff2')).toBe('a');
  });

  it('a file loaded early missing a moment is kept once back, though asked for while HD files still download', async () => {
    const d = device();
    const sw = d.start();
    const B1 = build(151, { 'assets/main.js': 'main v1', 'hd/eau.ktx2': 'eau hd' });
    const B2 = build(152, { 'assets/main.js': 'main v2', 'hd/eau.ktx2': 'eau hd', 'hd/sol.ktx2': 'sol hd', 'fonts/a.woff2': 'a', 'models/neuf.glb': 'neuf' });
    d.deploy(B1);
    await sw.open('A');
    await sw.get('A', 'hd/eau.ktx2'); // the HD pack ticked: its cache there
    d.tabs.delete('A');
    d.deploy(B2, false);
    await sw.open('B');
    await sw.get('B', 'fonts/a.woff2');
    await sw.get('B', 'hd/sol.ktx2');
    d.deploy(B2);
    d.site.missing.add('fonts/a.woff2');
    let release!: () => void;
    let held = false;
    const slow = new Promise<void>((r) => (release = r));
    d.disk.hold = (key, op) => (key.includes('hd/sol.ktx2') && op === 'put' && !held ? ((held = true), slow) : undefined);
    const opening = sw.open('B'); // reloaded with its manifest: adopted, the font missing, the HD file slow
    for (let i = 0; i < 200 && !held; i++) await new Promise((r) => setTimeout(r, 1));
    expect(held).toBe(true);
    d.site.missing.clear();
    d.clock.now += 11_000;
    const getting = sw.get('B', 'models/neuf.glb'); // the font back, asked again while the HD file is written
    await new Promise((r) => setTimeout(r, 50));
    release();
    await Promise.all([opening, getting]);
    await new Promise((r) => setTimeout(r, 50));
    d.site.down = true;
    expect(await sw.get('B', 'fonts/a.woff2')).toBe('a');
  });

  it('an HD file loaded while the page waited for its manifest is kept with it', async () => {
    const d = device();
    const sw = d.start();
    const B1 = build(121, { 'assets/main.js': 'main v1', 'hd/eau.ktx2': 'eau hd' });
    const B2 = build(122, { 'assets/main.js': 'main v2', 'hd/eau.ktx2': 'eau hd', 'hd/sol.ktx2': 'sol hd', 'models/neuf.glb': 'neuf' });
    d.deploy(B1);
    await sw.open('A');
    await sw.get('A', 'hd/eau.ktx2'); // the HD pack ticked: its cache there
    d.tabs.delete('A');
    d.deploy(B2, false);
    await sw.open('B');
    await sw.get('B', 'hd/sol.ktx2');
    d.deploy(B2);
    d.clock.now += 11_000;
    await sw.get('B', 'models/neuf.glb');
    d.site.down = true;
    expect(await sw.open('D')).toContain(B2.id);
    expect(await sw.get('D', 'hd/sol.ktx2')).toBe('sol hd');
  });

  it('an HD file missing a moment does not keep the page from being promoted', async () => {
    const d = device();
    const sw = d.start();
    const B1 = build(141, { 'assets/main.js': 'main v1', 'hd/eau.ktx2': 'eau hd' });
    const B2 = build(142, { 'assets/main.js': 'main v2', 'hd/eau.ktx2': 'eau hd', 'hd/sol.ktx2': 'sol hd', 'models/neuf.glb': 'neuf' });
    d.deploy(B1);
    await sw.open('A');
    await sw.get('A', 'hd/eau.ktx2');
    d.tabs.delete('A');
    d.deploy(B2, false);
    await sw.open('B');
    await sw.get('B', 'hd/sol.ktx2');
    d.deploy(B2);
    d.site.missing.add('hd/sol.ktx2');
    d.clock.now += 11_000;
    await sw.get('B', 'models/neuf.glb');
    d.site.down = true;
    expect(await sw.open('D')).toContain(B2.id);
  });

  it('a page promoted takes the place of the pages still waiting for another build', async () => {
    const d = device();
    const sw = d.start();
    d.deploy(N1);
    await sw.open('A');
    d.tabs.delete('A');
    d.deploy(N2, false);
    await sw.open('B'); // the game, waiting for build 2
    const N3 = build(3, { 'models/puits.glb': 'puits v3' });
    d.deploy(N3, false);
    await sw.openAt('E', 'editeur/'); // the editor, waiting for build 3
    d.deploy(N3);
    d.clock.now += 11_000;
    await sw.get('E', 'models/puits.glb'); // build 3's manifest: the editor promoted
    d.deploy(N2); // another edge gives build 2 to the game's tab, later
    d.clock.now += 11_000;
    await sw.get('B', 'models/puits.glb');
    d.site.down = true;
    expect(await sw.openAt('F', 'editeur/')).toContain(N3.id);
  });

  it('a file missing a moment at the very request that brings the manifest is kept with its page once back', async () => {
    const d = device();
    const sw = d.start();
    const B1 = build(151, { 'assets/main.js': 'main v1' });
    const B2 = build(152, { 'assets/main.js': 'main v2', 'models/villenuit.glb': 'ville' });
    d.deploy(B1);
    await sw.open('A');
    d.tabs.delete('A');
    d.deploy(B2, false);
    await sw.open('B');
    await sw.get('B', 'assets/main.js');
    d.deploy(B2);
    d.site.missing.add('models/villenuit.glb');
    d.clock.now += 11_000;
    await sw.get('B', 'models/villenuit.glb'); // its manifest comes with it, the file not
    d.site.missing.clear();
    d.clock.now += 11_000;
    await sw.get('B', 'assets/main.js');
    d.site.down = true;
    expect(await sw.open('D')).toContain(B2.id);
    expect(await sw.get('D', 'models/villenuit.glb')).toBe('ville');
  });

  it('a file loaded early and missing still does not keep the page from being promoted', async () => {
    const d = device();
    const sw = d.start();
    const B1 = build(161, { 'assets/main.js': 'main v1' });
    const B2 = build(162, { 'assets/main.js': 'main v2', 'sfx/menu.mp3': 'son', 'models/neuf.glb': 'neuf' });
    d.deploy(B1);
    await sw.open('A');
    d.tabs.delete('A');
    d.deploy(B2, false);
    d.site.missing.add('sfx/menu.mp3');
    await sw.open('B');
    await sw.get('B', 'sfx/menu.mp3');
    d.deploy(B2);
    d.clock.now += 11_000;
    await sw.get('B', 'models/neuf.glb');
    d.site.down = true;
    expect(await sw.open('D')).toContain(B2.id);
  });

  it('a late manifest does not take the place of a build loaded since at another address', async () => {
    const d = device();
    const sw = d.start();
    d.deploy(N1);
    await sw.open('A');
    await sw.openAt('Ed', 'editeur/');
    d.deploy(N2, false);
    await sw.open('B'); // the game's page, build 2, waiting for its manifest
    d.deploy(N1); // a rollback: the editor loads build 1, with its manifest
    await sw.openAt('Ed', 'editeur/');
    d.site.manifest = N2; // build 2's manifest shows up late all the same, through a file of B's
    d.clock.now += 11_000;
    await sw.get('B', 'models/puits.glb');
    d.site.down = true;
    expect(await sw.openAt('Ed2', 'editeur/')).toContain(N1.id);
    expect(await sw.open('C')).toContain(N1.id);
  });

  it('a page waiting for its manifest is served offline once another page loads that build with it', async () => {
    const d = device();
    const sw = d.start();
    d.deploy(N1);
    await sw.open('A');
    d.deploy(N2, false);
    await sw.open('B'); // the game's page, build 2, waiting for its manifest
    d.deploy(N2);
    await sw.openAt('Ed', 'editeur/'); // the editor, build 2 with its manifest
    d.site.down = true;
    expect(await sw.open('C')).toContain(N2.id);
    expect(await sw.openAt('Ed2', 'editeur/')).toContain(N2.id);
    expect(d.kept('xcraft-pages').filter((k) => k.includes('waiting='))).toEqual([]);
  });

  it('a page waiting for its manifest, replaced by a newer one of its address, leaves no copy behind', async () => {
    const d = device();
    const sw = d.start();
    d.deploy(N1);
    await sw.open('A');
    d.deploy(N2, false);
    await sw.open('B');
    expect(d.kept('xcraft-pages').filter((k) => k.includes('waiting='))).toHaveLength(1);
    d.deploy(N2);
    await sw.open('B');
    expect(d.kept('xcraft-pages').filter((k) => k.includes('waiting='))).toEqual([]);
  });

  it('remembers each tab’s build when the browser restarts the worker', async () => {
    const d = device();
    let sw = d.start();
    d.deploy(N1);
    await sw.open('A');
    await sw.get('A', 'models/puits.glb');
    d.deploy(N2);
    await sw.open('B');
    await sw.get('B', 'models/puits.glb');
    sw = d.start();
    d.site.down = true;
    expect(await sw.get('A', 'models/puits.glb')).toBe('puits v1');
    expect(await sw.get('B', 'models/puits.glb')).toBe('puits v2');
  });

  it('drops a build’s files once no tab is on it any more, not before', async () => {
    const d = device();
    const sw = d.start();
    d.deploy(N1);
    await sw.open('A');
    await sw.get('A', 'models/puits.glb');
    d.deploy(N2);
    await sw.open('B');
    await sw.get('B', 'models/puits.glb');
    expect(d.kept('xcraft-assets')).toHaveLength(2);
    // A is closed; B reloads a while later.
    d.tabs.delete('A');
    d.clock.now += 120_000;
    await sw.open('B');
    const v2 = (await manifestOf(N2)).files['models/puits.glb'];
    expect(d.kept('xcraft-assets')).toEqual([`${ORIGIN}${BASE}models/puits.glb?v=${v2}`]);
    expect(d.kept('xcraft-meta').filter((k) => k.includes('asset-manifest'))).toHaveLength(1);
  });

  it('a tab it knows nothing of gets the server’s files, until its page says which build it is', async () => {
    const d = device();
    const sw = d.start();
    d.deploy(N1);
    await sw.open('A');
    await sw.get('A', 'models/puits.glb');
    // C was loaded before this worker took over (first visit, or a worker update): no navigation seen.
    d.tabs.add('C');
    d.site.asked.length = 0;
    expect(await sw.get('C', 'models/puits.glb')).toBe('puits v1');
    expect(d.site.asked).toEqual(['models/puits.glb']);
    await sw.tell('C', N1.id);
    d.site.asked.length = 0;
    expect(await sw.get('C', 'models/puits.glb')).toBe('puits v1');
    expect(d.site.asked).toEqual([]); // from the disk
  });

  it('offline: the kept page comes back with its own build’s files', async () => {
    const d = device();
    const sw = d.start();
    d.deploy(N1);
    await sw.open('A');
    await sw.get('A', 'models/puits.glb');
    d.tabs.delete('A');
    d.site.down = true;
    expect(await sw.open('D')).toContain(N1.id);
    expect(await sw.get('D', 'models/puits.glb')).toBe('puits v1');
  });

  it('the HD pack is kept apart, and comes back from the disk', async () => {
    const d = device();
    const sw = d.start();
    const hd = build(1, { 'hd/mur.webp': 'mur hd' });
    d.deploy(hd);
    await sw.open('A');
    expect(await sw.get('A', 'hd/mur.webp')).toBe('mur hd');
    expect(d.kept('xcraft-hd')).toHaveLength(1);
    expect(d.kept('xcraft-assets')).toHaveLength(0);
    d.site.down = true;
    expect(await sw.get('A', 'hd/mur.webp')).toBe('mur hd');
  });

  it('taking over from the previous worker, offline: its kept page still finds its files', async () => {
    const d = device();
    // What the previous worker left: one manifest under its bare address, the page stamped with its build, a file.
    const m = await manifestOf(N1);
    d.stores.set('xcraft-meta', new Map([[`${ORIGIN}${BASE}asset-manifest.json`, Response.json(m)]]));
    d.stores.set('xcraft-pages', new Map([[`${ORIGIN}${BASE}`, new Response(pageOf(N1), { headers: { 'content-type': 'text/html', 'x-xcraft-build': N1.id } })]]));
    d.stores.set('xcraft-assets', new Map([[`${ORIGIN}${BASE}models/puits.glb?v=${m.files['models/puits.glb']}`, new Response('puits v1')]]));
    d.deploy(N1);
    d.site.down = true;
    const sw = d.start();
    expect(await sw.open('A')).toContain(N1.id);
    expect(await sw.get('A', 'models/puits.glb')).toBe('puits v1');
  });

  it('a page that says its build has its manifest kept at once, for a next visit offline', async () => {
    const d = device();
    const sw = d.start();
    d.deploy(N1);
    d.tabs.add('C'); // loaded before the worker took over
    await sw.tell('C', N1.id);
    expect(d.kept('xcraft-meta').some((k) => k.endsWith(`asset-manifest.json?build=${N1.id}`))).toBe(true);
  });

  it('a page is told when the server has another build’s manifest, not when it has none, nor once its own is had', async () => {
    const d = device();
    d.deploy(N1);
    d.tabs.add('C'); // loaded before any worker, the next build put online since
    d.deploy(N2);
    expect(await d.start().tell('C', N1.id)).toEqual([{ xcraftOther: N1.id }]);
    d.site.manifest = null; // a 503
    expect(await d.start().tell('C', N1.id)).toEqual([]);
    d.site.down = true;
    expect(await d.start().tell('C', N1.id)).toEqual([]);
    d.site.down = false;
    d.deploy(N1);
    expect(await d.start().tell('C', N1.id)).toEqual([]);
    d.deploy(N2);
    d.site.asked.length = 0;
    expect(await d.start().tell('C', N1.id)).toEqual([]);
    expect(d.site.asked).not.toContain('asset-manifest.json'); // kept on the disk
  });

  it('a browser that does not say which tab a page is for: offline, the files of the build last loaded', async () => {
    const d = device();
    const sw = d.start();
    d.deploy(N1);
    await sw.open('A', true);
    // Online, unknown until its page says its build: the server's.
    expect(await sw.get('A', 'models/puits.glb')).toBe('puits v1');
    await sw.tell('A', N1.id);
    await sw.get('A', 'models/puits.glb'); // kept now
    d.tabs.delete('A');
    d.site.down = true;
    // Offline: the kept page, and its script, style and models before the page has said anything.
    expect(await sw.open('B', true)).toContain(N1.id);
    expect(await sw.get('B', 'models/puits.glb')).toBe('puits v1');
    await expect(sw.get('B', 'models/tour.glb')).rejects.toThrow(); // never loaded: not on the disk
  });

  it('the kill switch still holds for a worker the browser starts again', async () => {
    const d = device();
    let sw = d.start();
    d.deploy(N1);
    await sw.open('A');
    d.site.off = true;
    await sw.open('A');
    expect([...d.stores.keys()]).toEqual([]);
    sw = d.start(); // it remembers nothing of the switch
    await sw.tell('A', N1.id);
    expect(await sw.get('A', 'models/puits.glb')).toBe('puits v1');
    expect([...d.stores.keys()]).toEqual([]);
  });

  it('the kill switch empties everything at once and nothing is kept after it', async () => {
    const d = device();
    const sw = d.start();
    d.deploy(N1);
    await sw.open('A');
    await sw.get('A', 'models/puits.glb');
    d.site.off = true;
    d.site.manifest = null; // the switch does not wait on the manifest, nor fail with it
    expect(await sw.open('A')).toContain(N1.id);
    expect(sw.unregistered).toBe(true);
    expect([...d.stores.keys()]).toEqual([]);
    await sw.tell('A', N1.id);
    expect(await sw.get('A', 'models/puits.glb')).toBe('puits v1');
    expect([...d.stores.keys()]).toEqual([]);
  });
});
