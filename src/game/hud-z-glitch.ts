/**
 * The Machines' console as a poor transmission (the user 07/12, after Isdaris's Déphasage I21: « c'est ce type d'effets
 * que je cherchais pour la console LED des Z »). The same principle as render/views.ts setPhaseHolo, in the page: each
 * screen of the console shows a faint second copy of itself, a little aside (hud-z.css), and every 0.5 to 1.9 s a
 * transmission bug plays for a blink: bands slide sideways, the screens jump, split in colour and flicker. Nothing when
 * the player asks for less movement.
 */

/** The parts of the console a bug shakes. */
const PARTS = '.console > .slot, .hud-bar, .tools';
/** Seconds to the next bug, and left of the one playing. */
let next = 0.6;
let left = 0;
let last = 0;
let bands: HTMLElement[] = [];
let shaken: HTMLElement[] = [];

const rand = (a: number, b: number) => a + Math.random() * (b - a);

function stop(): void {
  document.body.classList.remove('z-bug');
  for (const e of shaken) e.style.removeProperty('--zgx'), e.style.removeProperty('--zgy'), e.style.removeProperty('--zga'), e.style.removeProperty('--zgh');
  shaken = [];
  for (const b of bands) b.hidden = true;
}

/** Once a frame, while the local player plays the Z. */
export function zGlitch(on: boolean, now = performance.now()): void {
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
  last = now;
  if (!on || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    if (left > 0 || shaken.length) stop(), (left = 0);
    return;
  }
  next -= dt;
  if (next <= 0 && left <= 0) {
    left = rand(0.08, 0.28);
    next = rand(0.5, 1.9);
    document.body.classList.add('z-bug');
    shaken = [...document.querySelectorAll<HTMLElement>(PARTS)].filter((e) => e.getClientRects().length > 0);
    // Bands of the console torn off sideways: thin strips of phosphor laid over it at random heights.
    if (!bands.length) bands = [0, 1, 2, 3].map(() => {
      const b = document.createElement('div');
      b.className = 'z-band';
      b.hidden = true;
      document.body.append(b);
      return b;
    });
  }
  if (left <= 0) return;
  left -= dt;
  if (left <= 0) return stop();
  // Every frame of the bug: new jumps, new tears, a flicker now and then; at times every screen toward pink at once
  // (the Déphasage's colour), as the whole signal goes.
  const hue = Math.random() < 0.4 ? `${rand(150, 190).toFixed(0)}deg` : '0deg';
  for (const e of shaken) {
    e.style.setProperty('--zgx', `${rand(-7, 7).toFixed(1)}px`);
    e.style.setProperty('--zgy', `${rand(-1.5, 1.5).toFixed(1)}px`);
    e.style.setProperty('--zga', Math.random() < 0.3 ? '0.3' : '1');
    e.style.setProperty('--zgh', hue);
  }
  const r = shaken.map((e) => e.getBoundingClientRect()).filter((x) => x.height > 0);
  bands.forEach((b, i) => {
    const s = r[Math.floor(Math.random() * r.length)];
    b.hidden = !s || (i > 0 && Math.random() < 0.4);
    if (b.hidden) return;
    const h = rand(2, 16);
    b.style.cssText = `left:${s.left}px;width:${s.width}px;top:${rand(s.top, s.bottom - h)}px;height:${h}px;--zbx:${rand(-24, 24).toFixed(0)}px`;
  });
}
