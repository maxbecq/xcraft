/**
 * The model-adjusting page (tools/reglage): the game's own renderer with one model on it, built as a folder that works
 * by itself, every path relative. `npx vite build --config tools/reglage/vite.config.ts --outDir <folder>`; to work on
 * it, `npx vite --config tools/reglage/vite.config.ts`.
 */
import { execSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const ROOT = resolve(import.meta.dirname, '../..');
const PUBLIC = join(ROOT, 'public');

/** Only what a model alone needs of the game's files: neither the biomes' grounds, nor the HD pack, the icons, the sounds. */
const SCENERY = /^(desert|volcan|asteroides|etrange|violet|falaise|sol-|sanctuaire|bains|dunes|rampe|rochers|troncs|arbre-c2|espace|villenuit|glace|lune|emplacements|doodads)/;
const copyModels = (): Plugin => ({
  name: 'copy-models',
  apply: 'build',
  writeBundle({ dir }) {
    for (const d of ['models', 'textures'])
      for (const f of readdirSync(join(PUBLIC, d), { withFileTypes: true })) {
        if (!f.isFile() || SCENERY.test(f.name)) continue;
        mkdirSync(join(dir!, d), { recursive: true });
        cpSync(join(PUBLIC, d, f.name), join(dir!, d, f.name));
      }
  },
});

const commit = execSync('git log -1 --format=%h -- src public', { cwd: ROOT }).toString().trim();
export default defineConfig(({ command }) => ({
  root: dirname(import.meta.filename),
  base: './',
  publicDir: command === 'serve' ? PUBLIC : false,
  server: { fs: { allow: [ROOT, resolve(ROOT, '../..')] } },
  plugins: [copyModels()],
  define: {
    __VERSION__: JSON.stringify(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version),
    __COMMIT__: JSON.stringify(commit),
    __MODEL_FILES__: JSON.stringify(readdirSync(join(PUBLIC, 'models'))),
    __BUILT__: JSON.stringify(''),
  },
  build: { emptyOutDir: true, chunkSizeWarningLimit: 4000 },
}));
