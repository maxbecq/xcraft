/**
 * The alternative desktop interface (option « Interface alternative », computers only; the user's choice of
 * 2026-11-23): no console. A building's commands in a bubble just above it; a unit's in a bar at the bottom of the
 * screen, where the workers' build tree opens as soon as they are picked; every production queue in a column at the
 * left, always shown; the minimap afloat at the bottom left; the selection's sheet at the right. Its layout is in
 * style.css (body.alt); this places the bubble and opens the tree.
 */
import { Vector3 } from 'three';
import type { BuildingDef } from '../data';
import { heightAt } from '../map';
import { FP } from '../sim/fixed';
import type { Entity } from '../sim/world';
import type { Hud } from './hud';
import { uiScale } from '../access';
import { bubbleOf } from './hud-card';
import { bubbleSpot, type Rect } from './mobile';

/** Room kept clear around the bubble: the top bar above, the queues' column at the left, the sheet at the right
 * (style.css: 16 px from the edges, 230 and 200 px wide), the bottom edge. */
const TOP = 64;
const LEFT = 254;
const RIGHT = 224;
const EDGE = 8;
const at = new Vector3();
/** The bubble's point, made on first use. */
let tail: HTMLElement | null = null;
/** Shown last frame: turning the option off has things to put back. */
let on = false;
/** The input's counts last frame: a new click on the worker, a worker sent to a resource. */
let altPicks = 0;
let altHarvests = 0;

/** The selection and whether the bottom panel showed, last frame (slideAlt). */
let slidSel = '';
let slidShown = false;
let slidGone = false;

/**
 * Once a frame, before the card is redrawn (it still holds last frame's buttons): the panel at the bottom and the
 * bubble fade in and out where they stand, briefly (the user's choice on 0.9.212: rising from the bottom of the screen,
 * the choice of 2026-11-29, was too much). They fade out when another selection is made; the bottom panel also once a
 * choice is made in it (a building to place, an order: hud-card.ts pressButton sets `altGone`), till the selection is
 * clicked again. Without movement (prefers-reduced-motion) they only show and hide.
 */
export function slideAlt(h: Hud): void {
  if (h.selKey !== slidSel || h.input.picks !== altPicks) h.altGone = false;
  const gone = h.altGone && !bubbleOf(h);
  const card = h.card;
  const shown = !gone && card.childElementCount > 0;
  const moved = h.selKey !== slidSel;
  if (slidShown && (moved || gone) && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    // A copy of the panel as it was fades away; the panel itself takes the new selection at once.
    const ghost = card.cloneNode(true) as HTMLElement;
    ghost.classList.remove('enter');
    ghost.classList.add('leaving');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    ghost.addEventListener('animationend', () => ghost.remove(), { once: true });
    setTimeout(() => ghost.remove(), 1000); // in case the animation never runs (a hidden tab)
    card.after(ghost);
  }
  card.classList.toggle('gone', gone);
  if (!gone && (moved || slidGone)) {
    card.classList.remove('enter');
    void card.offsetWidth; // restarts the animation
    card.classList.add('enter');
  }
  slidSel = h.selKey;
  slidShown = shown;
  slidGone = gone;
}

/** Once a frame, after the card is drawn. */
export function updateAlt(h: Hud): void {
  on = true;
  if (!h.spectator) h.prod.hidden = false; // the queues' column stays (none when watching, as before)
  const own = h.input.own();
  // One worker just picked: its build tree at once (its Autres commandes, or Échap, gives back its usual orders). Several, or
  // with other units: their orders, as for any troop (Construire still opens the tree) (the user's choice of 2026-11-24).
  // A building that raises others (the Isdaris Obélisque) the same: its tree at the bottom, its robots in the queues'
  // column at the left, its other orders beside the tree (backlog 146; hud-card.ts buttonsFor keeps it open).
  // On a touch screen a worker shows its sheet first; its « Construire » opens the tree (DECISIONS.md 3).
  const builder = own.length === 1 && h.workers().length === 1 && !h.mobile;
  if (h.selKey !== h.altSel) {
    h.altSel = h.selKey;
    if (!h.placing) h.buildMenu = builder ? 'basic' : false;
  } else if (h.input.picks !== altPicks && !h.placing && builder) h.buildMenu = 'basic';
  // A touch screen: the worker touched again shows its drawer, not the tree left open.
  else if (h.input.picks !== altPicks && !h.placing && h.mobile) h.buildMenu = false;
  // The worker sent to a resource (Shift too): the tree shut, till it is clicked again (the user's choice of 2026-11-24).
  if (h.input.harvests !== altHarvests && h.buildMenu === 'basic' && !h.placing && own.every((e) => e.def.kind === 'unit') && h.workers().length === own.length) h.buildMenu = false;
  altPicks = h.input.picks;
  altHarvests = h.input.harvests;
  const b = bubbleOf(h);
  h.card.classList.toggle('bubble', !!b);
  if (!tail) (tail = document.createElement('div')), (tail.className = 'bubble-tail'), document.body.append(tail);
  tail.hidden = !b;
  if (!b) return void (glidedFor = '');
  if (h.mobile) return touchBubble(h, b, tail);
  const size = (b.def as BuildingDef).size;
  const x = b.x / FP;
  const z = b.y / FP;
  // Above the building's health bar (render/overlay.ts puts it a quarter tile over the model's top).
  const top = h.top(b.id, b.buildLeft === 0) ?? heightAt(h.map, x, z) + 1.2 + size * 0.45;
  const s = h.input.toScreen(at.set(x, top + 0.6, z));
  // As drawn: the console is zoomed by the interface's size (Options), which also scales --bx and --by below.
  const k = uiScale();
  const { width: w, height: hh } = h.card.getBoundingClientRect();
  // No room above (the building at the top of the screen): under its footprint instead, pointing up at it.
  const below = s.y - hh < TOP;
  let y = s.y;
  if (below) {
    y = 0;
    for (const [dx, dz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) y = Math.max(y, h.input.toScreen(at.set(x + (dx * size) / 2, heightAt(h.map, x, z), z + (dz * size) / 2)).y + 14);
  }
  const bx = Math.round(Math.min(innerWidth - RIGHT - w / 2, Math.max(LEFT + w / 2, s.x)));
  const by = Math.round(below ? Math.max(TOP, Math.min(innerHeight - EDGE - hh, y)) : Math.min(innerHeight - EDGE, y));
  h.card.classList.toggle('below', below);
  tail.classList.toggle('below', below);
  h.card.style.setProperty('--bx', `${bx / k}px`);
  h.card.style.setProperty('--by', `${by / k}px`);
  // Between the bubble and the building (kept on the bubble when the building is off to the side).
  tail.style.left = `${Math.round(Math.min(bx + w / 2 - 16, Math.max(bx - w / 2 + 16, s.x)))}px`;
  tail.style.top = `${below ? by - 10 : by - 1}px`;
}

/** The selection the view last slid down for: once per bubble opened. */
let glidedFor = '';

/**
 * The touch interface's bubble (DECISIONS.md 2): always above the building, 16 px over its model, kept between the
 * info panel (or the edge) and the quick actions at that height; no room above, the view slides down just enough,
 * once, as it opens.
 */
function touchBubble(h: Hud, b: Entity, tail: HTMLElement): void {
  const size = (b.def as BuildingDef).size;
  const x = b.x / FP;
  const z = b.y / FP;
  const top = h.top(b.id, b.buildLeft === 0) ?? heightAt(h.map, x, z) + 1.2 + size * 0.45;
  const s = h.input.toScreen(at.set(x, top, z));
  const k = uiScale();
  const { width: w, height: hh } = h.card.getBoundingClientRect();
  const bar = document.querySelector('.hud-bar')?.getBoundingClientRect().bottom ?? 0;
  const keepOut: Rect[] = [...document.querySelectorAll<HTMLElement>('.tools, .prod-panel, .console > .hud-panel, .console > .map-slot')]
    // Shown by its boxes, not offsetParent (null for the fixed quick actions, which the bubble then covered); not what is
    // there but unseen (the production column, hidden under an upright bubble by hud-mobile.css).
    .filter((e) => !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden')
    .map((e) => e.getBoundingClientRect());
  const spot = bubbleSpot(s.x, s.y, w, hh, { width: innerWidth, top: bar + 6, edge: EDGE }, keepOut);
  if (spot.glide > 0 && glidedFor !== h.selKey) h.glide(spot.glide);
  glidedFor = h.selKey;
  h.card.classList.remove('below');
  tail.classList.remove('below');
  h.card.style.setProperty('--bx', `${spot.x / k}px`);
  h.card.style.setProperty('--by', `${spot.y / k}px`);
  tail.style.left = `${Math.round(Math.min(spot.x + w / 2 - 16, Math.max(spot.x - w / 2 + 16, s.x)))}px`;
  tail.style.top = `${spot.y - 1}px`;
}

/** The option turned off: the card back in the console, the point gone. */
export function leaveAlt(h: Hud): void {
  if (!on) return;
  on = false;
  h.card.classList.remove('bubble', 'below', 'gone', 'enter');
  h.altGone = false;
  slidShown = slidGone = false;
  if (tail) tail.hidden = true;
  h.altSel = '';
  // The production panel as the player left it (F3).
  try {
    h.prod.hidden = localStorage.getItem('xcraft.prod') !== '1' || h.spectator;
  } catch {
    h.prod.hidden = true;
  }
  h.prodToggle.classList.toggle('on', !h.prod.hidden);
}
