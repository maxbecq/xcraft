import { describe, expect, it } from 'vitest';
// Node, reached at run time (the project carries no Node types).
const [fs, vm] = ['node:fs', 'node:vm'];
const { readFileSync } = (await import(/* @vite-ignore */ fs)) as { readFileSync(path: string, enc: string): string };
const { runInNewContext } = (await import(/* @vite-ignore */ vm)) as { runInNewContext(code: string, context: object): unknown };

/** public/sw-lib.js, run as the service worker runs it (a classic script setting self.XcraftSW). */
const self: { XcraftSW?: Record<string, (...a: never[]) => unknown> } = {};
runInNewContext(readFileSync('public/sw-lib.js', 'utf8'), { self, URL });
const { navigationPlan, staleAssets, stalePages, keepsPage } = self.XcraftSW as unknown as {
  navigationPlan: (a: { off: boolean; page: number | 'error'; manifest: unknown }) => string;
  staleAssets: (files: Record<string, string>, keys: string[], base: string) => string[];
  stalePages: (build: string | undefined, pages: { url: string; build?: string | null }[]) => string[];
  keepsPage: (contentType: string | null) => boolean;
};

const M = { build: 'b2', files: { 'models/puits.glb': 'new' } };

describe('service worker', () => {
  it('never pairs a fresh page with the previous build: a page without its manifest forgets what was kept', () => {
    expect(navigationPlan({ off: false, page: 200, manifest: null })).toBe('forget'); // the manifest in 503 during a deploy
    expect(navigationPlan({ off: false, page: 200, manifest: M })).toBe('adopt');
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
    expect(staleAssets(M.files, keys, base)).toEqual([keys[0], keys[2]]);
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
