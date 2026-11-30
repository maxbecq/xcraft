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
  const site = { live: null as Build | null, manifest: null as Build | null, off: false, down: false, asked: [] as string[] };
  const stores = new Map<string, Map<string, Response>>();
  const tabs = new Set<string>();
  const clock = { now: 1_000_000 };
  const cacheOf = (name: string) => {
    const store = stores.get(name)!;
    const key = (k: string | { url: string }) => new URL(typeof k === 'string' ? k : k.url, ORIGIN).href;
    return {
      match: async (k: string | { url: string }) => store.get(key(k))?.clone(),
      put: async (k: string | { url: string }, res: Response) => void store.set(key(k), res),
      delete: async (k: string | { url: string }) => store.delete(key(k)),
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
    return body === undefined ? new Response('', { status: 404 }) : new Response(body);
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
    const context = { self, caches, fetch, location: { origin: ORIGIN }, crypto, Response, Headers, URL, Date: { now: () => clock.now }, Uint8Array, Array, Promise, JSON, Object, Set, Map };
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
        on.message?.({ data: { xcraftBuild: id }, source: { id: tab }, waitUntil: (p: Promise<unknown>) => void pending.push(p) } as never);
        await Promise.all(pending);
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
  return { site, tabs, clock, start, deploy, kept, stores };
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
