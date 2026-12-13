/*
 * Ce que partagent le banc de tournage (film.mjs) et les bancs de performance (tools/perf) : playwright et un Chromium
 * trouvés sans rien télécharger, et le serveur de dev du jeu.
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** playwright (ou playwright-core) : FILM_PLAYWRIGHT=<dossier node_modules> en premier, puis le dépôt `root`, puis chaque
 * runtime Codex (le chemin change avec ses versions). */
export function loadPlaywright(root) {
  const codex = join(homedir(), '.cache/codex-runtimes');
  const places = [process.env.FILM_PLAYWRIGHT, root, ...(existsSync(codex) ? readdirSync(codex).map((d) => join(codex, d, 'dependencies/node/node_modules')) : [])].filter(Boolean);
  for (const where of places)
    for (const name of ['playwright', 'playwright-core']) {
      try {
        return createRequire(join(where, '/'))(name);
      } catch {}
    }
  throw new Error(`Ni playwright ni playwright-core trouvés (${places.join(', ')}). FILM_PLAYWRIGHT=<node_modules> pour en indiquer un ; demander avant d'installer quoi que ce soit.`);
}

/** Le navigateur : FILM_CHROMIUM, sinon le Chromium le plus récent du cache ms-playwright, sinon Google Chrome installé. */
export function browserOptions() {
  if (process.env.FILM_CHROMIUM) return { executablePath: process.env.FILM_CHROMIUM };
  const cache = join(homedir(), 'Library/Caches/ms-playwright');
  const found = existsSync(cache) ? readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => +b.split('-')[1] - +a.split('-')[1]) : [];
  for (const d of found) {
    const exe = join(cache, d, 'chrome-mac/Chromium.app/Contents/MacOS/Chromium');
    if (existsSync(exe)) return { executablePath: exe };
  }
  return { channel: 'chrome' };
}

/** Le serveur de dev du dépôt `root` (window.xcraft n'existe qu'en dev), sur un port libre ; `url` : un serveur déjà lancé. */
export async function devServer(root, url) {
  if (url) return { url: String(url), stop() {} };
  const port = 5190 + Math.floor(Math.random() * 300);
  const vite = spawn(join(root, 'node_modules/.bin/vite'), ['--port', String(port), '--strictPort'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  vite.stderr.on('data', (d) => (log += d));
  const local = await new Promise((ok, ko) => {
    const timer = setTimeout(() => ko(new Error('vite ne démarre pas :\n' + log)), 30000);
    vite.stdout.on('data', (d) => {
      log += d;
      const m = log.match(/Local:\s+(http\S+)/);
      if (m) (clearTimeout(timer), ok(m[1].replace(/\x1b\[[0-9;]*m/g, '')));
    });
    vite.on('exit', (c) => ko(new Error(`vite s'est arrêté (${c}) :\n${log}`)));
  });
  return { url: local, stop: () => vite.kill() };
}
