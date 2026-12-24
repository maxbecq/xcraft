/** The game's files kept on this device: the service worker (public/sw.js), durable storage, the Options' summary. */

/** How often a page says its build again to the worker (ms). */
const TELL_AGAIN = 60_000;
/** Told this many times that the server has another build's manifest, a page stops: a CDN lags some ten minutes, not half an hour. */
const GONE_AFTER = 30;

/** Installs the service worker once the page has loaded (built game only: the dev server serves fresh files).
 * Kill switch: public/sw.json with "off": true removes the worker and its caches instead (see public/sw.js). */
export function registerWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const base = import.meta.env.BASE_URL;
  // The worker serves each tab the files of its own page's build, and may not have seen this page load (a first
  // visit, a worker just updated, a page back from the browser's back-forward cache): the page says its build.
  const build = document.querySelector<HTMLMetaElement>('meta[name="xcraft-build"]')?.content;
  const tell = () => navigator.serviceWorker.controller?.postMessage({ xcraftBuild: build });
  tell();
  navigator.serviceWorker.addEventListener('controllerchange', tell);
  addEventListener('pageshow', tell);
  // Again now and then: the browser stops an idle worker after about 30 s, its timers with it. An idle tab asks for
  // no file, and nothing else would wake the worker to have a manifest or a file that was missing a moment.
  const again = setInterval(tell, TELL_AGAIN);
  // Its build replaced on the server since: its manifest will not come any more.
  let others = 0;
  navigator.serviceWorker.addEventListener('message', (e: MessageEvent) => {
    if (e.data?.xcraftOther === build && ++others >= GONE_AFTER) clearInterval(again);
  });
  const go = async () => {
    const off = await fetch(`${base}sw.json`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : {}))
      .then((j: { off?: boolean }) => j.off === true)
      .catch(() => false);
    if (!off) return void navigator.serviceWorker.register(`${base}sw.js`, { scope: base, updateViaCache: 'none' }).catch(() => {});
    // Done by the page too, in case the worker itself is broken.
    // Only Xcraft's: another app on the same site keeps its own.
    const scope = new URL(base, location.href).href;
    for (const r of await navigator.serviceWorker.getRegistrations()) if (r.scope === scope) await r.unregister();
    for (const k of await caches.keys()) if (k.startsWith('xcraft-')) await caches.delete(k);
  };
  if (document.readyState === 'complete') go();
  else addEventListener('load', go, { once: true });
}

/** Asks the browser not to clear our files when space runs low. Called from a click (Firefox asks the player),
 * at a calm moment: the end-of-game analysis, or the Options' button. */
export async function askPersist(): Promise<boolean> {
  try {
    return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch {
    return false;
  }
}

const mb = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1).replace('.', ',')} Go` : `${Math.round(n / 1e6)} Mo`);

/** The Options' « Stockage » box: filled once the browser has answered. */
export function storageField(): string {
  return `<fieldset class="options storage"><legend>Stockage</legend><p data-storage style="margin:0;font:13px var(--ui);letter-spacing:0;text-transform:none;opacity:.8">…</p></fieldset>`;
}

/** How many files a cache holds, without creating it by looking (the HD one stays gone once unticked). */
const kept = async (name: string) => ('caches' in window && (await caches.has(name)) ? (await (await caches.open(name)).keys()).length : 0);

export async function fillStorage(box: HTMLElement): Promise<void> {
  const out = box.querySelector<HTMLElement>('[data-storage]');
  if (!out) return;
  if (!navigator.storage?.estimate) {
    out.textContent = 'Ce navigateur ne dit pas ce qu’il garde.';
    return;
  }
  try {
    const [{ usage = 0, quota = 0 }, persisted, files, hd] = await Promise.all([
      navigator.storage.estimate(),
      navigator.storage.persisted?.() ?? false,
      kept('xcraft-assets'),
      kept('xcraft-hd'),
    ]);
    out.innerHTML = `Fichiers du jeu gardés sur cet appareil : ${files}${hd ? ` (+ ${hd} du pack HD)` : ''}<br>Espace utilisé : ${mb(usage)} sur ${mb(quota)} permis<br>${
      persisted ? 'Conservation durable : accordée' : 'Conservation durable : non accordée (le navigateur peut effacer les fichiers s’il manque de place)'
    }${persisted || !navigator.storage.persist ? '' : ' <button type="button" data-persist>Garder les fichiers</button>'}`;
    out.querySelector('[data-persist]')?.addEventListener('click', () => askPersist().then(() => fillStorage(box)));
  } catch {
    out.textContent = 'Stockage indisponible (navigation privée ?).';
  }
}
