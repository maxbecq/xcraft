/** The game's files kept on this device: the service worker (public/sw.js), durable storage, the Options' summary. */

/** Installs the service worker once the page has loaded (built game only: the dev server serves fresh files). */
export function registerWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const go = () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL, updateViaCache: 'none' }).catch(() => {});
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

export async function fillStorage(box: HTMLElement): Promise<void> {
  const out = box.querySelector<HTMLElement>('[data-storage]');
  if (!out) return;
  if (!navigator.storage?.estimate) {
    out.textContent = 'Ce navigateur ne dit pas ce qu’il garde.';
    return;
  }
  try {
    const [{ usage = 0, quota = 0 }, persisted, files] = await Promise.all([
      navigator.storage.estimate(),
      navigator.storage.persisted?.() ?? false,
      'caches' in window ? caches.open('xcraft-assets').then((c) => c.keys()).then((k) => k.length) : 0,
    ]);
    out.innerHTML = `Fichiers du jeu gardés sur cet appareil : ${files}<br>Espace utilisé : ${mb(usage)} sur ${mb(quota)} permis<br>${
      persisted ? 'Conservation durable : accordée' : 'Conservation durable : non accordée (le navigateur peut effacer les fichiers s’il manque de place)'
    }${persisted || !navigator.storage.persist ? '' : ' <button type="button" data-persist>Garder les fichiers</button>'}`;
    out.querySelector('[data-persist]')?.addEventListener('click', () => askPersist().then(() => fillStorage(box)));
  } catch {
    out.textContent = 'Stockage indisponible (navigation privée ?).';
  }
}
