import type { Entity } from '../sim/world';

/** A thing that can be clicked: the screen box its model fills, caught `margin` px outside it, `min` px across at least. */
export interface Catch {
  e: Entity;
  r: { x0: number; y0: number; x1: number; y1: number };
  margin: number;
  min: number;
}

/**
 * The screen box of a ring lying on the ground (centre cx, cy, cz; radius r, world units), `project` giving a world
 * point's screen spot. A god's catch zone is the ellipse inside it (inEllipse), a ring the size of its feet.
 */
export function ringRect(project: (x: number, y: number, z: number) => { x: number; y: number }, cx: number, cy: number, cz: number, r: number): Catch['r'] {
  const rect = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const s = project(cx + Math.cos(a) * r, cy, cz + Math.sin(a) * r);
    [rect.x0, rect.x1, rect.y0, rect.y1] = [Math.min(rect.x0, s.x), Math.max(rect.x1, s.x), Math.min(rect.y0, s.y), Math.max(rect.y1, s.y)];
  }
  return rect;
}

/** Whether (x, y) lies in the ellipse a box holds: a ring on the ground as drawn (the camera never rolls). */
export function inEllipse(x: number, y: number, r: Catch['r']): boolean {
  const hx = (r.x1 - r.x0) / 2;
  const hy = (r.y1 - r.y0) / 2;
  return hx > 0 && hy > 0 && ((x - r.x0 - hx) / hx) ** 2 + ((y - r.y0 - hy) / hy) ** 2 <= 1;
}

/**
 * A box at least `w` px across, grown round its middle as it is drawn (its height in step): a god's feet stay a target
 * however far the camera (selection study R8, 05/12), as a unit's catch never gets smaller than PICK_MIN_PX.
 */
export function atLeast(r: Catch['r'], w: number): Catch['r'] {
  const hx = (r.x1 - r.x0) / 2;
  const hy = (r.y1 - r.y0) / 2;
  if (hx <= 0 || 2 * hx >= w) return r;
  const k = w / (2 * hx);
  const [cx, cy] = [r.x0 + hx, r.y0 + hy];
  return { x0: cx - hx * k, y0: cy - hy * k, x1: cx + hx * k, y1: cy + hy * k };
}

const middle = (r: Catch['r'], x: number, y: number) => Math.hypot(x - (r.x0 + r.x1) / 2, y - (r.y0 + r.y1) / 2);

/**
 * As nearestCatch, a god's zone (its feet, `god`) weighed against the other units the cursor catches: one of them wins
 * only when its middle is nearer the cursor than the middle of the god's feet, as OpenRA and 0 A.D. rank a click
 * (selection study R3, the user, 05/12). A click between Thor's feet stays his; an Esprit at the edge of Gaïa's circle,
 * clicked on, is the Esprit.
 */
export function godOrNearer(x: number, y: number, catches: Catch[], god: (e: Entity) => boolean): Entity | undefined {
  const gods = catches.filter((c) => god(c.e));
  const others = catches.filter((c) => !god(c.e));
  const g = nearestCatch(x, y, gods);
  const u = nearestCatch(x, y, others);
  if (!g || !u) return g ?? u;
  const at = (e: Entity, of: Catch[]) => middle(of.find((c) => c.e === e)!.r, x, y);
  return at(u, others) < at(g, gods) ? u : g;
}

/**
 * The thing whose catch zone holds (x, y): the one whose outline is nearest the cursor (0 inside it), so a click on a
 * field's own box beats a unit that only reaches it by its margin; inside several outlines, the nearest middle.
 */
export function nearestCatch(x: number, y: number, catches: Catch[]): Entity | undefined {
  let best: Entity | undefined;
  let bestD = Infinity;
  let bestC = Infinity;
  for (const { e, r, margin, min } of catches) {
    const cx = (r.x0 + r.x1) / 2;
    const cy = (r.y0 + r.y1) / 2;
    const hx = Math.max((r.x1 - r.x0) / 2 + margin, min / 2);
    const hy = Math.max((r.y1 - r.y0) / 2 + margin, min / 2);
    if (Math.abs(x - cx) > hx || Math.abs(y - cy) > hy) continue;
    const d = Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.y0 - y, 0, y - r.y1));
    const c = Math.hypot(x - cx, y - cy);
    if (d < bestD || (d === bestD && c < bestC)) [best, bestD, bestC] = [e, d, c];
  }
  return best;
}

/**
 * What a click picks. `hits`: what the ray under the cursor meets, nearest first (a unit with `seen`: not hidden by the
 * fog; `xray`: the mesh met is drawn as a silhouette where a building hides it). The nearest it meets wins, a building
 * as much as a unit or a resource: a click on the front of a building standing before a well, or on a Plate-forme's
 * deck over a Quadripode, takes the building. One exception: a unit the ray meets further on, through the building,
 * on its very model and shown there as a silhouette, wins (a click through to it). A resource met first gives way to a
 * unit: one the ray meets further on, or one whose own catch zone holds the cursor (`unit`): a click at the edge of a
 * small unit standing on a well's flat stone, the ray missing the unit, takes the unit (remark, 0.9.174). Only when
 * the ray meets nothing do the wider catch zones of units and resources decide (`caught`), then the nearest resource
 * (`near`). A harvest order (`harvest`: the resource whose catch zone holds the cursor) keeps the resource the ray meets
 * first, whatever unit stands behind it, and between a field's geodes takes the resource before any unit's zone.
 * A god is met by an unseen box round its figure (`proxy`): any other unit or building whose very model the ray meets,
 * before or behind that box, wins over it (the user, 04/12: the Esprits standing in Gaïa's circle). A unit only caught
 * round the cursor wins when its middle is nearer the cursor than the god's feet (`unit`, see godOrNearer; selection
 * study R3, 05/12): a click between Thor's feet stays his. An order on a target (`aim`: a right click, a spell, a
 * tap that orders) takes a god by its whole figure again (QA 0.9.225, M2): only a unit whose own model the ray meets
 * inside its box, before the ray leaves it, wins over it.
 */
export function pickAt(
  hits: { e: Entity; seen: boolean; xray?: boolean; proxy?: boolean }[],
  caught: () => Entity | undefined,
  near: () => Entity | undefined,
  occupant: (well: Entity) => Entity | undefined = () => undefined,
  unit: () => Entity | undefined = () => undefined,
  harvest?: () => Entity | undefined,
  aim = false,
): Entity | undefined {
  const i = hits.findIndex(({ e, seen }) => e.def.kind !== 'unit' || seen);
  if (i < 0) return harvest?.() ?? caught() ?? near();
  // A well an extractor stands on is that extractor (its rocks and glow reach past the building's model).
  const first = occupant(hits[i].e) ?? hits[i].e;
  if (first.def.kind === 'resource') return harvest ? first : hits.slice(i + 1).find(({ e, seen }) => e.def.kind === 'unit' && seen)?.e ?? unit() ?? first;
  if (hits[i].proxy && aim) {
    const out = hits.findIndex((h, k) => k > i && h.e === first && h.proxy);
    return hits.slice(i + 1, out < 0 ? undefined : out).find(({ e, seen, proxy }) => e.def.kind === 'unit' && seen && !proxy)?.e ?? first;
  }
  if (hits[i].proxy) {
    const other = hits.slice(i + 1).find(({ e, seen, proxy }) => e !== first && !proxy && (e.def.kind === 'building' || (e.def.kind === 'unit' && seen)));
    // No other model met: the catch zones decide (godOrNearer), a unit nearer the cursor than the god's feet wins.
    return other?.e ?? unit() ?? first;
  }
  if (first.def.kind !== 'building') return first;
  return hits.slice(i + 1).find(({ e, seen, xray }) => e.def.kind === 'unit' && seen && xray)?.e ?? first;
}
