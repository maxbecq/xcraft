/*
 * The service worker's decisions, as pure functions (public/sw.js loads this file; src/sw.test.ts tests it).
 * A classic script: the worker takes it with importScripts, the tests run it with a stand-in `self`.
 */
self.XcraftSW = {
  /**
   * What a page load does with what came back from the network.
   * `off`: sw.json says "off"; `page`: 'error' (no answer), or the response's status; `manifest`: the build's
   * manifest, or null when it could not be had (a 503 during a deploy, a network error).
   * - 'kill': the kill switch, whatever else happened;
   * - 'offline': no page from the network: the copy kept, if any;
   * - 'pass': the server's own answer (404, 500), nothing kept or changed;
   * - 'adopt': a fresh page and its manifest: kept together, older files and pages dropped;
   * - 'forget': a fresh page without its manifest: the files kept so far may belong to another build, so the
   *   manifest and pages kept are dropped, and files go to the network until a manifest is had again.
   */
  navigationPlan({ off, page, manifest }) {
    if (off) return 'kill';
    if (page === 'error') return 'offline';
    if (page !== 200) return 'pass';
    return manifest && manifest.files ? 'adopt' : 'forget';
  },

  /** The kept files (cache keys `<base><path>?v=<hash>`) that `files` no longer lists with that hash. */
  staleAssets(files, keys, base) {
    return keys.filter((k) => {
      const u = new URL(k);
      return files[u.pathname.slice(base.length)] !== u.searchParams.get('v');
    });
  },

  /** The kept pages (url, the build they came with) that do not belong to `build`, and any kept entry not a page. */
  stalePages(build, pages) {
    return pages.filter((p) => !build || p.build !== build).map((p) => p.url);
  },

  /** A page worth keeping for offline: an HTML document (not a script or a model opened in the address bar). */
  keepsPage(contentType) {
    return /^text\/html/i.test(contentType || '');
  },
};
