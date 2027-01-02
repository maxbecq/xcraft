import { WebGLRenderer } from 'three';

/** Waits before each try at a graphics context (ms): an iPhone may still be taking back the page before's memory. */
const WAITS_MS = [0, 250, 500, 1000, 2000];
/** Set in the tab once the page loaded itself again for want of a context: once only, never over and over. */
const AGAIN_KEY = 'xcraft.contexte';

/** True when this tab may load itself again: not done since the last context had, and the mark could be written. */
function mayReload(): boolean {
  try {
    if (sessionStorage.getItem(AGAIN_KEY)) return false;
    sessionStorage.setItem(AGAIN_KEY, '1');
    return true;
  } catch {
    return false; // storage blocked: it could go on for ever
  }
}

/** Said in place of the game: no picture could be had. Under the id of index.html's error screen, which then stays down. */
function sayNoPicture(): void {
  const d = document.createElement('div');
  d.id = 'crash';
  d.style.cssText = 'position:fixed;inset:0;z-index:99;display:grid;place-content:center;gap:12px;padding:24px;background:#05070d;color:#dceaff;font:16px system-ui;text-align:center';
  d.innerHTML = '<b style="font-size:22px">L’affichage 3D n’a pas pu démarrer.</b><div style="opacity:.7;max-width:640px">La mémoire graphique de l’appareil est peut-être occupée. Fermez d’autres onglets ou applications, puis rechargez la page.</div><button style="justify-self:center;padding:10px 22px;font:600 16px system-ui;cursor:pointer" onclick="location.reload()">Recharger</button>';
  document.body.appendChild(d);
}

/**
 * three's renderer, on a context that is alive. One may come null, or already lost, when the page before has just been
 * left (iPhone): three then stops on an error of its own. Tried again on a new canvas, then the page is loaded again
 * once, then it is said. Never settles when there is no picture to be had: nothing after it can run.
 */
export async function openRenderer(options: { antialias: boolean; preserveDrawingBuffer?: boolean }): Promise<WebGLRenderer> {
  for (const ms of WAITS_MS) {
    if (ms) await new Promise((ok) => setTimeout(ok, ms));
    const canvas = document.createElement('canvas');
    canvas.style.display = 'block'; // as three's own
    const gl = canvas.getContext('webgl2', options) as WebGL2RenderingContext | null;
    if (!gl || gl.isContextLost()) continue;
    try {
      const renderer = new WebGLRenderer({ ...options, canvas }); // takes up the canvas' context
      try {
        sessionStorage.removeItem(AGAIN_KEY);
      } catch {
        // storage blocked: nothing was written either
      }
      return renderer;
    } catch (e) {
      if (!gl.isContextLost()) throw e;
    }
  }
  if (mayReload()) location.reload();
  else sayNoPicture();
  return new Promise(() => {});
}
