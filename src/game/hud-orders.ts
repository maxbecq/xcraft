import { Vector3 } from 'three';
import { heightAt } from '../map';
import { orderStops } from '../render/overlay';
import { FP } from '../sim/fixed';
import type { Entity } from '../sim/world';
import type { Hud } from './hud';
import { SCROLL } from './settings';

/** How near a waypoint (screen pixels) a Shift-click takes it out. */
const HIT_PX = 12;
/** Units of the same group share a waypoint a few tiles apart (formation): all within this of the one clicked lose theirs. */
const SHARED_TILES = 3;

/**
 * Shift-click on a waypoint of the selected units' queues (drawn while Shift is held, render/overlay.ts): that order is
 * taken out, for every unit whose list has one there. One `unqueue` command per order, named by its number (Order.oid),
 * not its place in the list nor its point: the place moves if the order under way ends before the command is carried
 * out, a point may be shared by two trips or turned round by a patrol (Codex 29/11); gone, the order is left alone.
 */
export function unqueueAt(h: Hud, ground: Vector3): boolean {
  const own = h.input.own().filter((e) => e.def.kind === 'unit');
  if (!own.length) return false;
  const click = h.input.toScreen(ground);
  const screen = (x: number, z: number) => h.input.toScreen(new Vector3(x, heightAt(h.map, x, z), z));
  // The waypoint nearest the click, on screen.
  let best: { x: number; z: number; d: number } | null = null;
  for (const e of own)
    for (const p of orderStops(h.world, e)) {
      if (!p) continue;
      const s = screen(p.x, p.z);
      const d = Math.hypot(s.x - click.x, s.y - click.y);
      // Equals: the later one, drawn over the others (render/overlay.ts draws the list in order; Codex 29/11).
      if (d <= HIT_PX && (!best || d <= best.d)) best = { x: p.x, z: p.z, d };
    }
  if (!best) return false;
  // Each unit's own waypoint nearest that one, if close enough (the later of equals, drawn on top): by order.
  const byOid = new Map<number, number[]>();
  for (const e of own) {
    const slot = nearestStop(orderStops(h.world, e), best.x, best.z);
    const oid = slot < 0 ? undefined : (e.order ? [e.order, ...e.next] : e.next)[slot].oid;
    if (oid !== undefined) byOid.set(oid, [...(byOid.get(oid) ?? []), e.id]);
  }
  for (const [oid, ids] of byOid) h.issue({ player: h.player, kind: 'unqueue', ids, oid });
  h.audio.play('click');
  return true;
}

/** The place in a unit's list of its waypoint nearest (x, z) within SHARED_TILES, the later of equals (the one drawn on
 * top: a move and an attack at one spot, twin trips), or -1. */
export function nearestStop(stops: ({ x: number; z: number } | null)[], x: number, z: number): number {
  let slot = -1;
  let near = SHARED_TILES;
  stops.forEach((p, i) => {
    const d = p ? Math.hypot(p.x - x, p.z - z) : Infinity;
    if (d <= near) [slot, near] = [i, d];
  });
  return slot;
}

/** Delete (or Shift+Backspace): the last order of each selected unit's list taken out. */
export function unqueueLast(h: Hud): boolean {
  const ids = h.input.own().filter((e) => e.def.kind === 'unit' && (e.order || e.next.length)).map((e) => e.id);
  if (!ids.length) return false;
  h.issue({ player: h.player, kind: 'unqueue', ids, slot: -1 });
  h.audio.play('click');
  return true;
}

/** Peau de roc names the ally picked by model, including when its feet are away from the ground aim. */
export function issueAimedAbility(h: Hud, name: string | undefined, x: number, z: number, target?: Entity): void {
  const picked = name === 'peauderoc' && target?.owner === h.player && target.def.kind === 'unit' ? target : undefined;
  const ids = h.input.own().map((e) => e.id);
  h.issue({ player: h.player, kind: 'ability', ids, x: picked?.x ?? Math.round(x * FP), y: picked?.y ?? Math.round(z * FP), name, target: picked?.id });
}

/** Aims that are not a spell at a spot: never cast at once under the cursor (a rally point, a patrol, a landing),
 * and the only ones the minimap takes (hud.ts minimapClick). */
export const NOT_RAPID = new Set(['rally', 'patrol', 'atterrissage']);
/** Where the last rapid cast went (tiles): a held key casts again only once the cursor has moved off it. */
let lastCast: { x: number; z: number } | null = null;
/** Tiles the cursor must move, the key held, before the next caster casts. */
const REPEAT_TILES = 1.5;

/** Whether this aimed ability is cast at once under the cursor (option « Lancer rapide », keys only). */
export const rapid = (ability: string | undefined): boolean => SCROLL.rapid && !!ability && !NOT_RAPID.has(ability);

/**
 * Lancer rapide: the spell goes at once where the cursor is, without the second click. Held (`repeat`), the key casts
 * again each time the cursor moves on, and the simulation gives each cast to the nearest ready caster.
 */
export function castUnderCursor(h: Hud, ability: string, repeat: boolean): boolean {
  // The ground under the cursor now: the view may have scrolled since the mouse last moved (Codex 29/11).
  // No ground under it now (the view moved past the map's edge): nothing cast, not the old point (Codex 29/11).
  const p = h.input.pointerAt;
  const at = p ? h.input.groundAt(p.x, p.y) : h.input.hover;
  if (!at) return false;
  if (repeat && lastCast && Math.hypot(at.x - lastCast.x, at.z - lastCast.z) < REPEAT_TILES) return true;
  lastCast = { x: at.x, z: at.z };
  const target = ability === 'peauderoc' && p ? h.input.aimTargetAt(p.x, p.y) : undefined;
  issueAimedAbility(h, ability, at.x, at.z, target);
  h.audio.play('order');
  return true;
}
