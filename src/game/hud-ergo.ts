/**
 * Ergonomics (study of 2026-11-29): the interface's side of ergo.ts. Backspace cycles the bases and production
 * buildings, Space walks back through the alerts, the placement shows its reach and why it is refused, the selection
 * panel shows its kinds as tabs, the idle-workers chip goes through them one by one, and setting a rally point shows
 * a flag for a cursor.
 */
import { Vector3 } from 'three';
import { type BuildingDef, DEFS } from '../data';
import { heightAt } from '../map';
import { FP } from '../sim/fixed';
import type { Entity } from '../sim/world';
import { Cycler, DOUBLE_MS, cycleList, godList, reachOf, subgroups } from './ergo';
import { el, img } from './glyphs';
import { uiScale } from '../access';
import type { Hud } from './hud';

// The rally cursor: a cyan flag, its foot at the point (the overlay's rally colour).
const FLAG = `<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'><g stroke='#0b1a20' stroke-width='3' stroke-linejoin='round' fill='none'><path d='M6 30V3'/><path d='M7 4h17l-4 6 4 6H7z'/></g><path d='M6 30V3' stroke='#e8f8ff' stroke-width='1.6'/><path d='M7 4h17l-4 6 4 6H7z' fill='#7fe8ff'/><ellipse cx='6' cy='30' rx='3.5' ry='1.4' fill='none' stroke='#7fe8ff' stroke-width='1.2'/></svg>`;
if (typeof document !== 'undefined') document.documentElement.style.setProperty('--rally-cursor', `url("data:image/svg+xml,${encodeURIComponent(FLAG)}") 6 30, crosshair`);

/** Keys and clicks: Backspace, the tabs and Ctrl + click in the selection panel. Once, from the HUD's constructor. */
export function wireErgo(h: Hud, panel: HTMLElement): void {
  const cycler = new Cycler();
  const gods = new Cycler();
  window.addEventListener('keydown', (e) => {
    // Shift + Backspace takes out a queued order (hud-orders.ts): Backspace alone only. F4: our gods, one by one; or the
    // key right of comma (« . » in QWERTY, « : » in AZERTY), no letter of the command card's, for Macs where F4 needs fn.
    const godKey = e.key === 'F4' || e.code === 'Period';
    if ((e.key !== 'Backspace' && !godKey) || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || h.spectator) return;
    if ((e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]')) return;
    e.preventDefault();
    if (e.repeat) return;
    const list = godKey ? godList(h.world, h.player) : cycleList(h.world, h.player);
    const got = (godKey ? gods : cycler).press(list, performance.now());
    const b = got && list.find((x) => x.id === got.id);
    if (!b) return;
    h.input.selected.clear();
    h.input.selected.add(b.id);
    if (got.focus) h.focus(b.x / FP, b.y / FP);
  });
  // Before the panel's own handler (a click on a tile picks that one alone).
  panel.addEventListener(
    'pointerdown',
    (e) => {
      const t = e.target as HTMLElement;
      const tab = t.closest<HTMLElement>('[data-sub]');
      const tile = t.closest<HTMLElement>('[data-id]');
      if (tab) {
        e.stopPropagation();
        const type = tab.dataset.sub || null;
        if (e.shiftKey && type) {
          // Shift: that kind out of the selection.
          for (const o of h.input.own()) if (o.type === type) h.input.selected.delete(o.id);
        } else h.activeType = h.activeType === type ? null : type;
        h.audio.play('click');
      } else if (tile && (e.ctrlKey || e.metaKey) && !h.spectator) {
        // Ctrl + click on one: only its kind stays selected.
        e.stopPropagation();
        const type = h.world.entities.get(Number(tile.dataset.id))?.type;
        for (const id of [...h.input.selected]) if (h.world.entities.get(id)?.type !== type) h.input.selected.delete(id);
      }
    },
    true,
  );
}

/** The kinds of a mixed selection as tabs over its tiles: icon and count, the active one lit (Tab, or a click). */
export function subTabs(h: Hud, sel: readonly Entity[]): string {
  const own = sel.filter((e) => e.owner === h.player);
  const kinds = h.spectator ? [] : subgroups(own);
  if (kinds.length < 2) return '';
  const tab = (type: string | null, n: number) =>
    `<button class="sub-tab${type === h.activeType ? ' on' : ''}"${type ? ` data-sub="${type}" title="${DEFS[type].name} (Tab). Maj + clic : les retirer"` : ' data-sub="" title="Tous (Tab)"'}>${type ? img(type, '') : '∗'}<b>${n}</b></button>`;
  return `<div class="sub-tabs">${tab(null, own.length)}${kinds.map(([t, n]) => tab(t, n)).join('')}</div>`;
}

/** The idle-workers chip: a click picks the next idle worker alone and shows it; a double click picks them all. */
let chipAt = -Infinity;
let chipTurn = 0;
export function idleChip(h: Hud): void {
  const idle = h.input.idleWorkers(h.shown);
  if (!idle.length) return;
  const now = performance.now();
  const twice = now - chipAt < DOUBLE_MS;
  chipAt = twice ? -Infinity : now;
  h.input.selected.clear();
  if (twice) {
    for (const e of idle) h.input.selected.add(e.id);
    return;
  }
  const e = idle[chipTurn++ % idle.length];
  h.input.selected.add(e.id);
  h.focus(e.x / FP, e.y / FP);
}

/** The alert walked to by Space: « 2/5 » a moment by the messages. */
let count: HTMLElement | null = null;
export function showAlertRank(rank: number, n: number): void {
  if (!count) {
    count = el('div', 'alert-rank');
    document.body.append(count);
  }
  count.textContent = `Alerte ${rank}/${n}`;
  count.classList.remove('show');
  void count.offsetWidth;
  count.classList.add('show');
}

const at = new Vector3();
/** Under the ghost: why it is refused (empty: hidden). */
let why: HTMLElement | null = null;

/**
 * Placing: the building's reach as a ring round the ghost (its weapon, field, detection), and under it, in words,
 * why it cannot go there. Called each frame by updateGhost; `spot` null hides both.
 */
export function placeHint(h: Hud, type: string | null, spot: [number, number] | null, reason: string): void {
  if (!why) {
    why = el('div', 'place-why');
    why.hidden = true;
    document.body.append(why);
  }
  const def = type ? (DEFS[type] as BuildingDef) : undefined;
  if (!def || !spot) {
    why.hidden = true;
    return;
  }
  const c = [spot[0] + def.size / 2, spot[1] + def.size / 2];
  const r = h.placing ? reachOf(h.placing) : undefined;
  if (r) h.grid.zone(c[0], c[1], r, true);
  why.hidden = !reason;
  if (!reason) return;
  why.textContent = reason;
  // Below the footprint's corner nearest the camera (it looks from +x +y); lower on a touch screen, under ✓ and ✕.
  const [x, z] = [spot[0] + def.size, spot[1] + def.size];
  const s = h.input.toScreen(at.set(x, heightAt(h.map, x, z), z));
  // In screen pixels, set in its own: it is zoomed by the interface's size (Options).
  const k = uiScale();
  why.style.left = `${Math.min(innerWidth - 120, Math.max(120, s.x)) / k}px`;
  why.style.top = `${Math.min(innerHeight - 40, Math.max(8, s.y + (h.input.touching ? 64 : 14))) / k}px`;
}
