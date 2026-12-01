import { describe, expect, it } from 'vitest';
// Node, reached at run time (the project carries no Node types).
const [fs, vm] = ['node:fs', 'node:vm'];
const { readFileSync } = (await import(/* @vite-ignore */ fs)) as { readFileSync(path: string, enc: string): string };
const { runInNewContext } = (await import(/* @vite-ignore */ vm)) as { runInNewContext(code: string, context: object): unknown };

/** public/sw-lib.js, run as the service worker runs it (a classic script setting self.XcraftSW). */
const self: { XcraftSW?: Record<string, (...a: never[]) => unknown> } = {};
runInNewContext(readFileSync('public/sw-lib.js', 'utf8'), { self, URL });
const { pageBuild, navigationPlan, liveBuilds, goneClients, staleAssets, stalePages, keepsPage } = self.XcraftSW as unknown as {
  pageBuild: (html: string | null) => string;
  navigationPlan: (a: { off: boolean; page: number | 'error'; manifest: unknown; build?: string }) => string;
  liveBuilds: (state: { current: string; clients: Record<string, { build: string; at: number }> }) => string[];
  goneClients: (clients: Record<string, { build: string; at: number }>, open: string[], now: number, grace: number) => string[];
  staleAssets: (manifests: Record<string, string>[], keys: string[], base: string) => string[];
  stalePages: (build: string | undefined, pages: { url: string; build?: string | null }[]) => string[];
  keepsPage: (contentType: string | null) => boolean;
};

const M = { build: 'b2', files: { 'models/puits.glb': 'new' } };

describe('service worker', () => {
  it('never pairs a fresh page with another build: without its own manifest, the tab is on its own', () => {
    expect(navigationPlan({ off: false, page: 200, manifest: null, build: 'b2' })).toBe('alone'); // the manifest in 503 during a deploy
    expect(navigationPlan({ off: false, page: 200, manifest: M, build: 'b3' })).toBe('alone'); // a CDN still giving the previous manifest
    expect(navigationPlan({ off: false, page: 200, manifest: M, build: '' })).toBe('alone'); // a page that says no build
    expect(navigationPlan({ off: false, page: 200, manifest: M, build: 'b2' })).toBe('adopt');
  });

  it('reads the build where the build writes it, in both pages', () => {
    // vite.config.ts replaces "dev" in this very tag (and fails the build if a page lacks it).
    const meta = '<meta name="xcraft-build" content="dev" />';
    for (const page of ['index.html', 'editeur/index.html']) {
      const html = readFileSync(page, 'utf8');
      expect(html).toContain(meta);
      expect(pageBuild(html)).toBe(''); // the dev server's page: no build
      expect(pageBuild(html.replace(meta, meta.replace('dev', '0123456789ab')))).toBe('0123456789ab');
    }
    expect(pageBuild(null)).toBe('');
  });

  it('keeps the builds of the tabs still open, and forgets a closed tab after a while only', () => {
    const clients = { a: { build: 'b1', at: 0 }, b: { build: 'b2', at: 0 }, loading: { build: 'b2', at: 950 } };
    expect(liveBuilds({ current: 'b2', clients })).toEqual(['b2', 'b1']);
    expect(liveBuilds({ current: '', clients: {} })).toEqual([]);
    // a is closed; `loading` is not among the open tabs yet (its page is on its way).
    expect(goneClients(clients, ['b'], 1000, 100)).toEqual(['a']);
    expect(goneClients(clients, ['b'], 50, 100)).toEqual([]);
  });

  it('obeys the kill switch whatever the manifest or the page did', () => {
    expect(navigationPlan({ off: true, page: 200, manifest: null })).toBe('kill');
    expect(navigationPlan({ off: true, page: 'error', manifest: null })).toBe('kill');
  });

  it('serves the kept page only when the network gave none, and leaves error pages alone', () => {
    expect(navigationPlan({ off: false, page: 'error', manifest: null })).toBe('offline');
    expect(navigationPlan({ off: false, page: 503, manifest: M })).toBe('pass');
  });

  it('drops the files of another build', () => {
    const base = '/xcraft/';
    const keys = ['https://x.io/xcraft/models/puits.glb?v=old', 'https://x.io/xcraft/models/puits.glb?v=new', 'https://x.io/xcraft/gone.png?v=a'];
    expect(staleAssets([M.files], keys, base)).toEqual([keys[0], keys[2]]);
    // A tab still open on the previous build: its files stay.
    expect(staleAssets([M.files, { 'models/puits.glb': 'old' }], keys, base)).toEqual([keys[2]]);
    expect(staleAssets([], keys, base)).toEqual(keys);
  });

  it('drops the pages kept from another build (the editor at N once the game is at N+1), and unstamped ones', () => {
    const pages = [
      { url: 'https://x.io/xcraft/', build: 'b2' },
      { url: 'https://x.io/xcraft/editeur/', build: 'b1' },
      { url: 'https://x.io/xcraft/asset-manifest.json', build: null }, // the old worker kept its manifest here
    ];
    expect(stalePages('b2', pages)).toEqual(['https://x.io/xcraft/editeur/', 'https://x.io/xcraft/asset-manifest.json']);
    expect(stalePages(undefined, pages)).toHaveLength(3); // a manifest with no build id: nothing can be vouched for
  });

  it('keeps HTML pages only, not a bundle opened in the address bar', () => {
    expect(keepsPage('text/html; charset=utf-8')).toBe(true);
    expect(keepsPage('text/javascript')).toBe(false);
    expect(keepsPage(null)).toBe(false);
  });
});
