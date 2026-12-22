/**
 * The Machines' console as a poor transmission (the user 07/12, after Isdaris's Déphasage I21: « c'est ce type d'effets
 * que je cherchais pour la console LED des Z »; then « trop appuyé, utiliser le rouge plutôt que le rose », and only on
 * the LED display, not the console's frame or its buttons). The same principle as render/views.ts setPhaseHolo, in the
 * page, on the unit's sheet and, since 12/12, the command card's screen: now and then a transmission bug plays
 * for a blink: its lines slip sideways each by its own amount, split in red, flicker, at times all turn red, and a thin band of phosphor slides across. Nothing
 * when the player asks for less movement. Since 22/12 (point 458, « réduire la fréquence et l'intensité ») a bug comes
 * every 12 to 30 s, not 1.2 to 3.5, is shorter and slips, flickers and reddens far less.
 */

/** The lines of the LED displays a bug shakes: the sheet's own parts and the command card's cells, not their frames. */
const PARTS = '.console > :is(.hud-panel, .hud-card) > *';
/** The screens the band of phosphor slides across. */
const SCREENS = '.console > .hud-panel, .console > .hud-card';
/** Seconds to the next bug, and left of the one playing. */
let next = 12;
let left = 0;
let last = 0;
let band: HTMLElement | null = null;
let shaken: HTMLElement[] = [];

const rand = (a: number, b: number) => a + Math.random() * (b - a);

function stop(): void {
  document.body.classList.remove('z-bug');
  for (const e of shaken) for (const k of ['--zgx', '--zgy', '--zga', '--zgt']) e.style.removeProperty(k);
  shaken = [];
  if (band) band.hidden = true;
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
    left = rand(0.04, 0.08);
    next = rand(12, 30);
    document.body.classList.add('z-bug');
    shaken = [...document.querySelectorAll<HTMLElement>(PARTS)].filter((e) => e.getClientRects().length > 0);
    if (!band) (band = document.createElement('div')), (band.className = 'z-band'), (band.hidden = true), document.body.append(band);
  }
  if (left <= 0) return;
  left -= dt;
  if (left <= 0) return stop();
  // Every frame of the bug: each line slipped anew, a flicker now and then; at times the whole display red at once.
  const tint = Math.random() < 0.08 ? 'grayscale(1) brightness(0.58) sepia(1) saturate(18) hue-rotate(-34deg)' : 'contrast(1)';
  for (const e of shaken) {
    e.style.setProperty('--zgx', `${rand(-1.2, 1.2).toFixed(1)}px`);
    e.style.setProperty('--zgy', `${rand(-0.3, 0.3).toFixed(1)}px`);
    e.style.setProperty('--zga', Math.random() < 0.1 ? '0.75' : '1');
    e.style.setProperty('--zgt', tint);
  }
  const screens = [...document.querySelectorAll<HTMLElement>(SCREENS)];
  const s = screens[Math.floor(Math.random() * screens.length)]?.getBoundingClientRect();
  if (!band) return;
  band.hidden = !s || s.height === 0 || Math.random() < 0.7;
  if (band.hidden || !s) return;
  const h = rand(1, 3);
  band.style.cssText = `left:${s.left + 6}px;width:${s.width - 12}px;top:${rand(s.top + 6, s.bottom - 6 - h)}px;height:${h}px;--zbx:${rand(-5, 5).toFixed(0)}px`;
}
