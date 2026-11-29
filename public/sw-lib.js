/*
 * The service worker's decisions, as pure functions (public/sw.js loads this file; src/sw.test.ts tests it).
 * A classic script: the worker takes it with importScripts, the tests run it with a stand-in `self`.
 */
self.XcraftSW = {
  /** The build a page says it is (its `xcraft-build` meta, written by vite.config.ts), or '' when it says none. */
  pageBuild(html) {
    return (/<meta name="xcraft-build" content="([0-9a-f]{12})"/.exec(html || '') || [])[1] || '';
  },

  /**
   * What a page load does with what came back from the network.
   * `off`: sw.json says "off"; `page`: 'error' (no answer), or the response's status; `manifest`: the manifest the
   * server gives now, or null when it could not be had (a 503 during a deploy, a network error); `build`: the build
   * the page says it is.
   * - 'kill': the kill switch, whatever else happened;
   * - 'offline': no page from the network: the copy kept, if any;
   * - 'pass': the server's own answer (404, 500), nothing kept or changed;
   * - 'adopt': a fresh page and its own build's manifest: kept together, this tab served from that manifest;
   * - 'alone': a fresh page without its manifest (not had, or another build's: a CDN still giving the previous
   *   one): this tab's files come from the network until its build's manifest is had, never from another build's.
   *   The other tabs keep theirs.
   */
  navigationPlan({ off, page, manifest, build }) {
    if (off) return 'kill';
    if (page === 'error') return 'offline';
    if (page !== 200) return 'pass';
    return manifest && manifest.files && !!build && manifest.build === build ? 'adopt' : 'alone';
  },

  /** The builds still of use: the one last adopted and those of the tabs known. */
  liveBuilds(state) {
    return [...new Set([state.current, ...Object.values(state.clients).map((c) => c.build)])].filter(Boolean);
  },

  /** The tabs (id → { build, at }) to forget: closed (not among `open`), and not just being loaded (`grace` ms). */
  goneClients(clients, open, now, grace) {
    return Object.keys(clients).filter((id) => !open.includes(id) && now - clients[id].at > grace);
  },

  /** The kept files (cache keys `<base><path>?v=<hash>`) that none of the manifests' `files` lists with that hash. */
  staleAssets(manifests, keys, base) {
    return keys.filter((k) => {
      const u = new URL(k);
      const path = u.pathname.slice(base.length);
      return !manifests.some((files) => files[path] === u.searchParams.get('v'));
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
