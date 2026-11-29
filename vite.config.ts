/// <reference types="vitest/config" />
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const version = JSON.parse(readFileSync('package.json', 'utf8')).version as string;
const commit = (() => {
  try {
    return execSync('git rev-parse --short HEAD').toString().trim();
  } catch {
    return 'dev';
  }
})();

/** Where each page carries the build id (index.html, editeur/index.html), and what the service worker reads there. */
const BUILD_META = '<meta name="xcraft-build" content="dev" />';

/** Every file of the build with a hash of its content, for the service worker (public/sw.js): a new version
 * fetches again only the files whose hash changed. Pages and the worker itself always come from the network.
 * The build id goes in the manifest and in each page: the worker serves a tab from its own page's manifest only. */
const assetManifest = (): Plugin => ({
  name: 'asset-manifest',
  apply: 'build',
  writeBundle({ dir = 'dist' }) {
    const files: Record<string, string> = {};
    /** The build id: every file's content, the pages' too, so a page kept offline is known to belong to it. */
    const build = createHash('sha256');
    let hdBytes = 0; // the HD pack's download, offered at launch (game/hdoffer.ts)
    const pages: string[] = [];
    const walk = (d: string): void => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith('.html')) {
          // Hashed as built, before the id is written in it.
          build.update(readFileSync(p));
          pages.push(p);
        } else if (!/^sw(\.js|\.json|-lib\.js)$|^asset-manifest\.json$/.test(e.name)) {
          const path = relative(dir, p).split(sep).join('/');
          const bytes = readFileSync(p);
          files[path] = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
          build.update(path + files[path]);
          if (path.startsWith('hd/')) hdBytes += bytes.length;
        }
      }
    };
    walk(dir);
    const id = build.digest('hex').slice(0, 12);
    for (const p of pages) {
      const html = readFileSync(p, 'utf8');
      // Without it the worker would know no tab's build, and keep nothing: no silent loss of the cache.
      if (!html.includes(BUILD_META)) throw new Error(`${p}: no ${BUILD_META} to write the build id in`);
      writeFileSync(p, html.replace(BUILD_META, BUILD_META.replace('dev', id)));
    }
    writeFileSync(join(dir, 'asset-manifest.json'), JSON.stringify({ version, commit, build: id, hdBytes, files }));
  },
});

// GitHub Pages serves the site under /xcraft/
export default defineConfig({
  base: '/xcraft/',
  plugins: [assetManifest()],
  // Shown on the title screen: version, commit and when this build was made.
  define: {
    __VERSION__: JSON.stringify(version),
    __COMMIT__: JSON.stringify(commit),
    __BUILT__: JSON.stringify(new Date().toISOString()),
  },
  // Many tests play whole minutes of game: CI machines are slower than a desktop.
  // .claude/worktrees: other sessions' checkouts, with their own tests.
  // The map editor: a second page at /xcraft/editeur/, opened from the game's main menu.
  build: { rollupOptions: { input: { main: 'index.html', editeur: 'editeur/index.html' } } },
  test: { testTimeout: 30_000, exclude: ['**/node_modules/**', '.claude/**'] },
});
