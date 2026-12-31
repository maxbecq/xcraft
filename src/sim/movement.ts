/** Movement: paths, following them, pace, stepping aside, separation. */
import { type BuildingDef, DEFS, depthOf, halfOf, isGod, isMelee, KIT, spell, type UnitDef } from '../data';
import { FP, GAME_SPEED, TICK_RATE, dist, idiv, isqrt, ticks, tileOf, toFp } from './fixed';
import { airPath, crosses, inside } from './airway';
import { KEEP_OFF } from './grid';
import { startSite } from './setup';
import { soars, type Entity, type World } from './world';

const REACH = FP / 4;
/** Tiles more than the straight way a walk round to a goal's nearest tile may take, out of sight (pathFor, backlog 144). */
const ROUND_BY = 6;

/** A socle with the Patte ultramécanique (équilibreur 22/11): walks over cliffs, up or down. */
export const climbs = (e: Entity): boolean => !!(e.support & KIT.patte);

/** Distance from a unit's edge to a tile rectangle is within reach, and (on the ground) not across a cliff. */
export function reachRect(this: World, e: Entity, tx: number, ty: number, size: number, depth = size): boolean {
  const nx = Math.max(tx * FP, Math.min(e.x, (tx + size) * FP));
  const ny = Math.max(ty * FP, Math.min(e.y, (ty + depth) * FP));
  if (dist(e.x, e.y, nx, ny) > e.radius + REACH) return false;
  return soars(e) || this.grid.canStep(tileOf(e.x), tileOf(e.y), ...rectTile(tx, ty, size, depth, e.x, e.y), true);
}

/** A tile rectangle's key in World.shut. */
const rectKey = (w: number, tx: number, ty: number, size: number, depth: number): number => ((ty * w + tx) * 8 + size) * 8 + depth;

/** The rectangle's tile nearest to a point. */
function rectTile(tx: number, ty: number, size: number, depth: number, x: number, y: number): [number, number] {
  return [Math.max(tx, Math.min(tileOf(x), tx + size - 1)), Math.max(ty, Math.min(tileOf(y), ty + depth - 1))];
}

/** Walks to the point of a tile rectangle closest to the unit (callers stop once in reach). */
export function goNear(this: World, e: Entity, tx: number, ty: number, size: number, depth = size): void {
  const nx = Math.max(tx * FP, Math.min(e.x, (tx + size) * FP));
  const ny = Math.max(ty * FP, Math.min(e.y, (ty + depth) * FP));
  // Plan to the tile just outside the edge: a point on the left or top edge belongs to the tile inside the
  // rectangle (tiles are floor(x)), on the right or bottom edge to the one outside; aiming inside from one side
  // only made units coming from the west or north take another path than those from the east or south.
  // When that tile is blocked (a neighbouring mineral at a corner), across a cliff, or no path reaches it, aim at the
  // nearest tile beside the rectangle that does (doorstep).
  // One unit past the edge on every side (the left or top edge itself lies inside, the right or bottom one outside,
  // so the same point by both rules left a scene and its mirror a unit apart), one unit inside it when aiming inside.
  // In the tick's turn (planTurn), as goTo's: 200 units sent at a building planned all at once outside it (night
  // review 01/12, point 1). Kept waiting, it has no way of its own yet and stands where it is.
  const planNear = () => {
    const out = (v: number, lo: number, hi: number) => (v === lo ? v - 1 : v === hi ? v + 1 : v);
    const [ox, oy] = [out(nx, tx * FP, (tx + size) * FP), out(ny, ty * FP, (ty + depth) * FP)];
    // ...and only if that tile is at the rectangle's level: below a cliff, the rectangle is reached from the top.
    // A region found shut off from it this tick skips the path that would flood it again (see doorstep).
    const closed = this.shutAt === this.tick ? this.shut.get(rectKey(this.grid.width, tx, ty, size, depth)) : undefined;
    // From every tile the body touches, as doorstep adds them.
    const shut = !!closed && startTiles(this.grid, e).every((t) => closed.has(t));
    // Held so far, held for doorstep's plan too: planned's own plan set the count back (Fable review).
    const blocked = e.blockedTicks;
    if (!(!shut && this.grid.open(tileOf(ox), tileOf(oy)) && this.grid.canStep(tileOf(ox), tileOf(oy), ...rectTile(tx, ty, size, depth, ox, oy), true) && this.planned(e, ox, oy))) {
      e.blockedTicks = blocked;
      this.doorstep(e, tx, ty, size, depth, nx, ny);
    }
  };
  if (!e.goal && !this.planIn(e, planNear)) return;
  if (!this.follow(e)) return;
  // Path done (it ends on the open tile beside the rectangle): step straight at the edge.
  const d = dist(e.x, e.y, nx, ny);
  const s = Math.min(e.speed, d);
  const [x0, y0] = [e.x, e.y];
  // A step that leaves it where it was (held one unit short of a tile edge it may not cross) is blocked too: below a
  // cliff at a field's corner, workers stood there for good, never counted as blocked.
  if (d === 0 || !this.tryMove(e, e.x + idiv((nx - e.x) * s, d), e.y + idiv((ny - e.y) * s, d)) || (e.x === x0 && e.y === y0)) {
    if (++e.blockedTicks > 10) {
      e.goal = null;
      e.stuck++;
    }
  }
}

/** Plans to a point; true if the path gets there (plan ends a path that falls short on a tile's centre instead). */
export function planned(this: World, e: Entity, x: number, y: number): boolean {
  this.plan(e, x, y);
  const n = e.path.length;
  return soars(e) || (n >= 2 && e.path[n - 2] === x && e.path[n - 1] === y);
}

/**
 * Plans to the nearest tile beside a rectangle that steps into it and that a path reaches, on any side. Aiming inside
 * the rectangle, as before, let plan pick the open tile nearest to it at its level: on L'Anneau a lone plateau tile no
 * path reaches, or the unit's own tile whose diagonal step the terrain forbids, and workers stood at a field's corner
 * for good. One breadth-first search finds the doors the fewest steps away; of those, the nearest to the unit, ties
 * broken as Grid.nearestOpen does (a scene and its mirror pick mirrored tiles). A search that reaches none is kept
 * for the tick (World.shut): every unit of that region sent there this tick is spared it. With no door reached, no
 * path: the unit steps straight at the rectangle until held, and goNear counts it stuck.
 */
export function doorstep(this: World, e: Entity, tx: number, ty: number, size: number, depth: number, nx: number, ny: number): void {
  const g = this.grid;
  const w = g.width;
  // From every tile it touches, as pathFor (Codex 122a review 3: from floor's, a worker went round a Forge either way).
  const starts = startTiles(g, e);
  if (this.shutAt !== this.tick) [this.shut, this.shutAt] = [new Map(), this.tick];
  const key = rectKey(w, tx, ty, size, depth);
  let doors: number[] = [];
  const opens = (x: number, y: number) => g.open(x, y) && g.canStep(x, y, ...rectTile(tx, ty, size, depth, x * FP + FP / 2, y * FP + FP / 2), true);
  const ring = (x: number, y: number) => x >= tx - 1 && x <= tx + size && y >= ty - 1 && y <= ty + depth && !(x >= tx && x < tx + size && y >= ty && y < ty + depth);
  // No door at all (every tile round it blocked, or across a cliff): nothing to search for, the region left unflooded.
  let any = false;
  for (let y = ty - 1; y <= ty + depth && !any; y++) for (let x = tx - 1; x <= tx + size && !any; x++) any = ring(x, y) && opens(x, y);
  if (any && !starts.every((t) => this.shut.get(key)?.has(t))) {
    let flood: number[] = [];
    // A region kept (by pathFor, its way to the door just fell short, or here), with no door in it: shut, not flooded
    // again.
    // Nor one found shut off from this rectangle before, a pinched tile of its ring left out of the region (Codex review
    // 2: 41 floods in 41 ticks, 41 copies of the region): that one first, before one astride a cliff that holds it
    // (Codex review 4).
    const rect = `d${key}`;
    const any0 = regionOf(this, starts);
    const kept = this.regions.find((r) => r.failed.includes(rect) && starts.every((t) => r.tiles.has(t))) ?? any0;
    let inside = !kept;
    if (kept && !kept.failed.includes(rect)) for (let y = ty - 1; y <= ty + depth && !inside; y++) for (let x = tx - 1; x <= tx + size && !inside; x++) inside = g.inside(x, y) && ring(x, y) && (kept.tiles.has(y * w + x) || g.pinched(y * w + x)) && opens(x, y);
    if (inside) {
      doors = g.nearestDoors(starts, (i) => ring(i % w, Math.floor(i / w)) && opens(i % w, Math.floor(i / w)), flood);
      // Kept past the tick too (Codex review 1: 200 units let in over three ticks flooded it three times, and again
      // each time it went unused).
      // Into the region kept only if this search covered it all: one kept from a body astride a cliff holds two grounds,
      // and a worker below found shut off would shut it to one on top (Codex review 3).
      const all = kept && flood.length >= kept.list.length && kept.list.every(new Set(flood).has, new Set(flood));
      const r = doors.length ? undefined : all ? kept : keepRegion(this, flood, starts);
      if (r) {
        r.at = this.tick;
        r.failed.push(rect);
      }
    } else {
      kept!.at = this.tick;
      flood = kept!.list;
    }
    // Regions never meet: each one found shut off is added, so units of two regions sent there in turn are all spared.
    if (!doors.length) {
      const shut = this.shut.get(key) ?? new Set<number>();
      for (const t of flood) shut.add(t);
      this.shut.set(key, shut);
    }
  }
  if (!doors.length) {
    e.goal = { x: nx, y: ny };
    e.path = [];
    e.blockedTicks = 0;
    return;
  }
  const lx = (tx * 2 + size) * (FP / 2) - e.x;
  const ly = (ty * 2 + size) * (FP / 2) - e.y;
  const keyOf = (i: number) => {
    const [rx, ry] = [(i % w) * FP + FP / 2 - e.x, Math.floor(i / w) * FP + FP / 2 - e.y];
    const cross = lx * ry - ly * rx;
    return [rx * rx + ry * ry, cross < 0 ? 1 : 0, -(lx * rx + ly * ry), Math.abs(cross)];
  };
  let best = doors[0];
  let bestKey = keyOf(best);
  for (const d of doors.slice(1)) {
    const k = keyOf(d);
    const i = k.findIndex((v, n) => v !== bestKey[n]);
    if (i >= 0 && k[i] < bestKey[i]) [best, bestKey] = [d, k];
  }
  this.plan(e, (best % w) * FP + FP / 2, Math.floor(best / w) * FP + FP / 2);
}

/** Walks to a point; true once arrived. */
export function goTo(this: World, e: Entity, x: number, y: number): boolean {
  if (!e.goal || e.goal.x !== x || e.goal.y !== y) {
    if (!this.planTurn(e, x, y)) {
      // Meanwhile it walks on the way it had (setOrder keeps it from one walk to the next), never replanning that one:
      // a held unit's old way took the turn its new order waited for (Codex review 2 of QA M1: the last of 800 took
      // the new way after 340 ticks, 68 before).
      if (e.goal && e.path.length) this.follow(e, false);
      return false;
    }
    e.still = 0;
  }
  return this.follow(e);
}

/**
 * Plans a way to (x, y) if this tick's count allows it (else false: the unit asks again at the next one). On foot, only
 * so many ways a tick: every unit of a large group planned in the tick of its order, 200 of them 45 to 160 ms and both
 * players of a network game held together (audit 29/11, point 1); a crowd jammed on its way replanned one search a
 * second each, outside any count (Codex review of QA M1: up to 761 for an order to 800). Counted, never timed: the same
 * units wait on every machine, in the entities' order, which a turn of the map leaves as it is.
 */
export function planTurn(this: World, e: Entity, x: number, y: number): boolean {
  return this.planIn(e, () => this.plan(e, x, y));
}

/** Runs `planning` (a way's planning) if this tick's count allows it, counting its searches (see planTurn). */
export function planIn(this: World, e: Entity, planning: () => void): boolean {
  const walks = !soars(e);
  const p = this.planning;
  // The turn of those kept waiting longest comes first: as long as the longest wait of the tick before (WAIT at least).
  if (p.at !== this.tick) [p.at, p.all, p.own, p.late, p.bar, p.most, p.nodes, p.ownNodes, p.lateNodes] = [this.tick, 0, [], 0, Math.max(WAIT, p.at === this.tick - 1 ? p.most : 0), 0, 0, [], 0];
  // A share of its own for each player: one who orders a crowd about at every tick holds up nobody else's units.
  // And one for the units that waited longest, whatever the orders given since: an order given again every other
  // tick sent the whole group back to the end of the line, the last of 200 never setting out (Fable review 1).
  // And whatever the counts, so many search nodes a tick (NODES), then each player's own (OWN_NODES): a search's count
  // does not tell its work, and four roads across a map of winding paths, 12 000 nodes each, held a tick 18 ms
  // (backlog 152). The late ones' share apart (LATE_NODES), its first search always: a unit never waits for good.
  const late = e.waited >= p.bar && p.late < LATE_PLANS && p.lateNodes < LATE_NODES;
  const spent = walks && ((p.all >= PLANS && (p.own[e.owner + 1] ?? 0) >= OWN_PLANS) || (p.nodes >= NODES && (p.ownNodes[e.owner + 1] ?? 0) >= OWN_NODES));
  if (spent && !late) {
    p.most = Math.max(p.most, ++e.waited);
    return false;
  }
  e.waited = 0;
  const before = this.grid.searches;
  const nodes = this.grid.nodes;
  planning();
  if (walks) {
    const cost = 1 + (this.grid.searches - before) * SEARCH_COST;
    if (spent) {
      p.late += cost;
      p.lateNodes += this.grid.nodes - nodes;
    } else {
      p.nodes += this.grid.nodes - nodes;
      p.ownNodes[e.owner + 1] = (p.ownNodes[e.owner + 1] ?? 0) + this.grid.nodes - nodes;
      p.all += cost;
      p.own[e.owner + 1] = (p.own[e.owner + 1] ?? 0) + cost;
    }
  }
  return true;
}

/**
 * Ways planned by goTo, a tick: for all players, then for each once those are spent, then half as many again for the
 * units that waited longest; a search of the map counts as SEARCH_COST ways taken from another unit's (measured: 0.9 ms
 * against 0.09).
 */
const PLANS = 80;
const OWN_PLANS = 20;
const LATE_PLANS = 40;
const SEARCH_COST = 10;
/** Search nodes planned a tick (planIn), past which units wait their turn; each player's own share; the late ones'. */
const NODES = 10_000;
const OWN_NODES = 2_500;
const LATE_NODES = 6_000;
/** Ticks waited before a unit's turn comes first (goTo). */
const WAIT = 4;
/** Ticks a long path stays lent (pathFor), while the grid stays as it was: the units that wait their turn borrow it too. */
const LENT = 2 * TICK_RATE;

/** Long paths searched of late, for the units given the same far order with them (see pathFor). */
const SHARED_MIN = 16;
/** Ticks without getting nearer its waypoint before a unit replans (follow). */
const STILL = TICK_RATE;
/** How far from its last waypoint, past its own width, a unit held still by a crowd is there (follow). */
const CROWD = FP / 2;

/**
 * Tiles from a unit to a goal tile, as Grid.findPath gives them. A group sent far in one order made as many searches
 * in one tick as it has units (18 of them on le-col held a tick 27 to 37 ms): a unit standing within 2 tiles of where
 * a long path searched of late (LENT) starts, headed within 3 tiles of where it ends, takes that path instead, when it can
 * walk straight onto its first tile and from its last to its own goal (cliffs and buildings checked as for any step).
 * `goals`: the tiles that will do (a point on a tile's edge, both), (tx, ty) in half tiles the point that settles ties,
 * `at` the goal's very point.
 */
export function pathFor(this: World, e: Entity, gx: number, gy: number, goals = [gy * this.grid.width + gx], tx = 2 * gx + 1, ty = 2 * gy + 1, at?: readonly [number, number], limit = Infinity): number[] {
  const g = this.grid;
  g.pathCut = false;
  const w = g.width;
  // From every tile the body's point touches, at once (point 122a): on a tile's edge, floor took the one after it, so a
  // scene and its turn started from either side, on a cliff's edge one on top and one at the foot. One search still;
  // the cheaper side wins, equal ones settled by the way from the very point (findPathFrom), both unchanged by a turn.
  const starts = startTiles(g, e);
  // Lent and borrowed by the points in half tiles: within 2 tiles of the start, 3 of the goal, as by tiles before, and
  // half a tile more from an edge (Codex 122a review 3: floor's tile lent at two turns of four).
  const [px, py] = [half(e.x), half(e.y)];
  // The goal's half of a pinched tile asked only from that very tile (point 148: from its other half, the way round);
  // from elsewhere its tile is reached as before, by either half: sought by its half, a goal there out of reach from a
  // region flooded it at every plan (Fable review: 100 chasers of a foe across one, 60 ms ticks).
  const across = goals.some((t) => starts.includes(t) && g.pinched(t));
  // `limit`: at most that many tiles wanted; a search sure to find more gives up early (pathCut), a step costing 14 at most.
  const search = (climb = false) => g.findPathFrom(starts, goals, half(e.x), half(e.y), tx, ty, climb, [e.x, e.y], across ? at : undefined, 14 * limit);
  // A climber (Patte ultramécanique) takes its own road over the cliffs, neither lent nor borrowed.
  if (climbs(e)) return search(true);
  if (this.searched.some((s) => s.changes !== g.changes || this.tick - s.at > LENT)) this.searched = this.searched.filter((s) => s.changes === g.changes && this.tick - s.at <= LENT);
  // A goal outside a region searched of late, from inside it: no way leads there. On to the tile of its edge nearest
  // the goal, a way that ends (and is lent). A search that fails floods the whole region and is never lent: 200 units
  // sent onto a plateau with no ramp flooded it each, 263 searches on a map 160 wide (night review 01/12, point 2).
  // A pinched tile is no one's region (nearestDoors leaves it out): a goal on one is out of reach only once a search from
  // the region fell short of it (Codex review 1: a foe on one sent each chaser to flood the region, and keep it again).
  // In order: the goal tiles' order follows the map's turn (Devstral review).
  const key = [...goals].sort((p, q) => p - q).join();
  const outside = (r: World['regions'][number]) => r.edge.length > 0 && !goals.some((t) => r.tiles.has(t)) && (!goals.some((t) => g.pinched(t)) || r.failed.includes(key));
  const edgeWay = (r: World['regions'][number]) => {
    // Kept while it serves, the grid as it was.
    r.at = this.tick;
    // Nearest the goal's point (in half tiles), then the body's, then on the left of the way to the goal, then
    // furthest along it: unchanged by a turn of the map.
    const [ux, uy] = [half(e.x), half(e.y)];
    const k = (t: number) => {
      const [cx, cy] = [2 * (t % w) + 1, 2 * Math.floor(t / w) + 1];
      const cross = (tx - ux) * (cy - uy) - (ty - uy) * (cx - ux);
      return [(cx - tx) * (cx - tx) + (cy - ty) * (cy - ty), (cx - ux) * (cx - ux) + (cy - uy) * (cy - uy), cross < 0 ? 1 : 0, -((tx - ux) * (cx - ux) + (ty - uy) * (cy - uy))];
    };
    let [to, kt] = [r.edge[0], k(r.edge[0])];
    for (const t of r.edge) {
      const kk = k(t);
      const i = kk.findIndex((v, n) => v !== kt[n]);
      if (i >= 0 && kk[i] < kt[i]) [to, kt] = [t, kk];
    }
    // Out of the body's straight sight (across a cliff): of those as near the goal within a tile, one in sight, the
    // nearest the body, when the way to the nearest goes a long way round (backlog 144: a Serf on Origine sent into a
    // notch a tile off went round the map to its other side, 0.6 tile nearer).
    const inSight = (t: number) => this.grid.lineWalkable(e.x, e.y, (t % w) * FP + FP / 2, Math.floor(t / w) * FP + FP / 2);
    if (!inSight(to)) {
      let near: [number, number[]] | null = null;
      for (const t of r.edge) {
        const kk = k(t);
        if (Math.sqrt(kk[0]) > Math.sqrt(kt[0]) + 2 || !inSight(t)) continue;
        // The body's distance first, then the goal's, then as before.
        const [a, b] = [[kk[1], kk[0], kk[2], kk[3]], near && [near[1][1], near[1][0], near[1][2], near[1][3]]];
        const i = b ? a.findIndex((v, n) => v !== b[n]) : 0;
        if (!b || (i >= 0 && a[i] < b[i])) near = [t, kk];
      }
      if (near) {
        // The long way searched no further than the one in sight is worth (a whole search each, per unit and per plan).
        const t = near[0];
        const most = ROUND_BY + idiv(dist(e.x, e.y, (t % w) * FP + FP / 2, Math.floor(t / w) * FP + FP / 2), FP);
        const way = this.pathFor(e, to % w, Math.floor(to / w), undefined, undefined, undefined, undefined, most);
        if (!g.pathCut && way.length <= most) return way;
        to = t;
      }
    }
    return this.pathFor(e, to % w, Math.floor(to / w));
  };
  const within = regionOf(this, starts);
  if (within && outside(within)) return edgeWay(within);
  const centre = (t: number) => [(t % w) * FP + FP / 2, Math.floor(t / w) * FP + FP / 2] as const;
  g.pathStart = -1; // a lent path: no start of its own
  for (const s of this.searched) {
    if (Math.abs(s.px - px) > 5 || Math.abs(s.py - py) > 5 || Math.abs(s.tx - tx) > 7 || Math.abs(s.ty - ty) > 7) continue;
    let lent = s.tiles;
    // A pinched tile never joins a lent road (Codex keepOff review 2): come into by another half than the lender's,
    // the road would cross it (Grid.pinch).
    if (g.pinched(lent[0])) continue;
    if (!g.lineWalkable(e.x, e.y, ...centre(lent[0]))) {
      // From an edge, by a tile the borrower touches, onto the road's first tile or one the lender touched that steps
      // onto it, past a corner that hides them (Codex 122a reviews 4 and 5): nearest first, of two as near the one on the
      // left of the way onto that first tile, unchanged by a turn.
      const [ax, ay] = centre(lent[0]);
      // Never two alike: as far, on the same side and as far along are one tile (Codex 122a review 6: the touched tiles'
      // order settled what was left).
      const order = (ts: number[], x: number, y: number) => {
        const k = (t: number) => {
          const [cx, cy] = centre(t);
          const cross = (ax - x) * (cy - y) - (ay - y) * (cx - x);
          return [(cx - x) * (cx - x) + (cy - y) * (cy - y), cross < 0 ? 1 : 0, -((ax - x) * (cx - x) + (ay - y) * (cy - y))];
        };
        return [...ts].sort((a, b) => {
          const [ka, kb] = [k(a), k(b)];
          return ka[0] - kb[0] || ka[1] - kb[1] || ka[2] - kb[2];
        });
      };
      const own = e.x % FP === 0 || e.y % FP === 0 ? order(startTiles(g, e).filter((t) => t !== lent[0] && !g.pinched(t)), e.x, e.y) : [];
      let way: number[] | null = null;
      for (const a of [-1, ...own]) {
        const [x, y] = a < 0 ? [e.x, e.y] : centre(a);
        const onto = [lent[0], ...order(s.from.filter((t) => !g.pinched(t)), x, y)].find((t) => g.lineWalkable(x, y, ...centre(t)));
        if (onto === undefined) continue;
        way = [...(a < 0 ? [] : [a]), ...(onto === lent[0] ? [] : [onto])];
        break;
      }
      if (!way) continue;
      lent = [...way, ...lent];
    }
    const last = lent[lent.length - 1];
    // Never into a pinched tile: the lender's half may not be the goal's (Fable review of point 148).
    if (g.pinched(last)) continue;
    if (goals.includes(last)) return lent.slice();
    // On to the goal tile nearest its end, of two as near the one on the left of the way on to the goal's point:
    // unchanged by a turn (Codex 122a review 4: a goal on two tiles borrowed nothing).
    const [lx, ly] = [2 * (last % w) + 1, 2 * Math.floor(last / w) + 1];
    const key = (t: number) => {
      const [ox, oy] = [2 * (t % w) + 1 - lx, 2 * Math.floor(t / w) + 1 - ly];
      return [ox * ox + oy * oy, (tx - lx) * oy - (ty - ly) * ox < 0 ? 1 : 0, -((tx - lx) * ox + (ty - ly) * oy)];
    };
    const first = (a: number, b: number) => {
      const [ka, kb] = [key(a), key(b)];
      return ka[0] - kb[0] || ka[1] - kb[1] || ka[2] - kb[2];
    };
    // To the goal's very point too, which plan puts in that tile's middle's place (Codex 122a reviews 5 and 6: past a
    // Forge's corner, the line to the middle was clear and the one to the point was not), for one goal tile or two.
    const goal = [...goals].sort(first).find((t) => g.lineWalkable(...centre(last), ...centre(t)) && (!at || g.lineWalkable(...centre(last), ...at)));
    if (goal === undefined) continue;
    return [...lent, goal];
  }
  // From one half of its goal's pinched tile to the other, no way round found of late: there as before, without
  // flooding its region again at every plan (Fable review of point 148: 100 chasers of a foe across one, 60 ms ticks).
  const memo = across ? `${starts.flatMap((s) => g.halvesOf(s, [e.x, e.y])).join()}|${key}` : '';
  if (across) {
    if (this.unreached.some((u) => u.changes !== g.changes || this.tick - u.at > LENT)) this.unreached = this.unreached.filter((u) => u.changes === g.changes && this.tick - u.at <= LENT);
    if (this.unreached.some((u) => u.key === memo)) {
      g.pathStart = goals.find((t) => starts.includes(t))!;
      return [];
    }
  }
  const tiles = search();
  // Given up past its limit: the caller goes another way; nothing learnt about the goal, nothing lent.
  if (g.pathCut) return tiles;
  if (across && !g.pathReached) this.unreached.push({ key: memo, at: this.tick, changes: g.changes });
  // Only a path that reached its goal is lent: one that fell short ended on the nearest tile it could. Counted from
  // floor's tile, as before: on an edge, from the cheaper side, it may be shorter (Codex 122a reviews 2, 3 and 5).
  const edge = e.x % FP === 0 || e.y % FP === 0;
  // Two: of 10 and 14 a step, as dear a way may take two steps fewer (Codex 122a review 5: 14 tiles where floor's 16).
  const long = tiles.length + (edge ? 2 : 0) >= SHARED_MIN;
  const first = tiles[0];
  const steps = (t: number) => Math.abs((t % w) - (first % w)) <= 1 && Math.abs(Math.floor(t / w) - Math.floor(first / w)) <= 1 && t !== first;
  const from = edge && tiles.length ? starts.filter((t) => steps(t) && g.canStep(t % w, Math.floor(t / w), first % w, Math.floor(first / w))) : [];
  // Reached (in the goal's half of a pinched tile): its last tile alone does not tell (Fable review of point 148).
  const reached = g.pathReached;
  if (long && reached) this.searched.push({ px, py, tx, ty, tiles, from, at: this.tick, changes: g.changes });
  // Short of its goal (an empty way from a goal tile itself got there: pathStart, Codex review 1): the region it searched
  // kept (keepRegion), found once more breadth-first since the search does not tell its tiles, or the one it is known
  // by. Then on as the next units go, to that edge's tile nearest the goal (above), where the search fell short as near.
  if (!reached) {
    let r = within;
    // From a pinched tile or a blocked one (under an ore field), none: never in a region, and a blocked tile on its edge
    // would be the next units' end (Codex review 2).
    if (!r && starts.length && starts.every((t) => !g.pinched(t) && g.open(t % w, Math.floor(t / w)))) {
      const flood: number[] = [];
      if (!goals.some((t) => g.pinched(t))) {
        // The search just flooded it all, uncut, and got to none of its goals (each one node, none pinched): its tiles
        // are the region, not flooded a second time (23 000 nodes more on a large map, backlog 152). In the tiles'
        // order: the region is a set, its edge searched for the least of keys no two tiles share.
        const reach = g.lastReach();
        for (let t = 0; t < reach.length; t++) if (reach[t] && !g.pinched(t)) flood.push(t);
        g.spared(); // counted as the flood it spares (planIn's count of searches)
        r = keepRegion(this, flood, starts);
      } else {
        const goal = new Set(goals);
        if (!g.nearestDoors(starts, (t) => goal.has(t), flood).length) r = keepRegion(this, flood, starts);
      }
    }
    if (r && !r.failed.includes(key)) r.failed.push(key);
    if (r && outside(r)) return edgeWay(r);
  }
  return tiles;
}

/**
 * The tiles a body's point touches (standsOn) inside the map, as tile indices: the open ones when there are (from a
 * blocked one, a building's corner, a path went through it), else all.
 */
function startTiles(g: World['grid'], e: Entity): number[] {
  const touched = standsOn(e.x, e.y).filter(([x, y]) => g.inside(x, y));
  const free = touched.filter(([x, y]) => g.open(x, y));
  return (free.length ? free : touched).map(([x, y]) => y * g.width + x);
}

/**
 * Keeps the region a breadth-first search flooded in full (nearestDoors, its goal not reached), with its edge: its tiles
 * with a neighbour outside it, where the one nearest a goal outside lies. None if it holds not all the body's tiles.
 */
function keepRegion(w: World, flood: number[], starts: number[]): World['regions'][number] | undefined {
  const g = w.grid;
  const tiles = new Set(flood);
  if (!flood.length || !starts.every((t) => tiles.has(t) && g.open(t % g.width, Math.floor(t / g.width)))) return undefined;
  // Marked in a grid of its own, not asked of the set eight times a tile (3 ms a region of a large map, backlog 152).
  const [gw, gh] = [g.width, g.height];
  const marked = new Uint8Array(gw * gh);
  for (const t of flood) marked[t] = 1;
  const out = (x: number, y: number) => x < 0 || y < 0 || x >= gw || y >= gh || marked[y * gw + x] === 0;
  const edge = flood.filter((t) => {
    const y = Math.floor(t / gw);
    const x = t - y * gw;
    return out(x - 1, y) || out(x + 1, y) || out(x, y - 1) || out(x, y + 1) || out(x - 1, y - 1) || out(x + 1, y - 1) || out(x - 1, y + 1) || out(x + 1, y + 1);
  });
  const r = { tiles, list: flood, edge, failed: [], at: w.tick, changes: g.changes };
  w.regions.push(r);
  return r;
}

/** The region kept of late (World.regions) that holds all these tiles, if any; those of another grid, or idle LENT, dropped. */
function regionOf(w: World, starts: number[]): World['regions'][number] | undefined {
  const g = w.grid;
  if (w.regions.some((s) => s.changes !== g.changes || w.tick - s.at > LENT)) w.regions = w.regions.filter((s) => s.changes === g.changes && w.tick - s.at <= LENT);
  return w.regions.find((s) => starts.every((t) => s.tiles.has(t)));
}

/** A coordinate in half tiles, for findPathFrom's ties: an edge itself, else its tile's middle (as findPath had it). */
const half = (v: number) => (v % FP === 0 ? (2 * v) / FP : 2 * tileOf(v) + 1);

/** Builds a smoothed waypoint path from the entity to a point. */
export function plan(this: World, e: Entity, x: number, y: number): void {
  const g = this.grid;
  // A new goal: its progress counted afresh (follow). Of as many waypoints as the old way (a patrol turned round), it
  // went on from the old one's last distance, and a unit walking on was taken for one held still. Not on a replan to
  // the same goal (Codex review 3 of QA M1: 800 units round a headquarters, 130 ticks later, and a scene turned a
  // quarter round no longer ending the same).
  // A chase's mark goes with it: set again by chase when it is its plan, kept by follow's replan to the same goal
  // (Codex review 2: an ore field on the way replanned it, and a retreat kept that way 178 FP toward the foe).
  // Its way round a body chosen afresh too (roundBody), and the allies it pushed aside as barred stand again (point 367).
  if (!e.goal || e.goal.x !== x || e.goal.y !== y) [e.wn, e.chases, e.side, e.sideStall, e.detourAt, e.squeeze, e.round, e.barredUntil, e.giveWay] = [-1, false, 0, 0, 0, 0, 0, 0, 0];
  // Planned again after its steps were refused a while (follow, goNear): its lines kept to where its body may stand.
  // At 10 too: a blocked replan refused its turn sets it back to 10, and the still-replan may come first (Fable review).
  const held = e.blockedTicks >= 10;
  e.goal = { x, y };
  e.blockedTicks = 0;
  e.wayAt = g.changes;
  if (soars(e)) {
    // Straight on, or round the great gateways (airway.ts).
    e.path = airPath(this.airBlocks, e.radius, e.x, e.y, Math.max(0, Math.min(g.width * FP - 1, x)), Math.max(0, Math.min(g.height * FP - 1, y)), g.width * FP, g.height * FP);
    return;
  }
  const w = g.width;
  // A point past the map's edge (a large group's block set by one: its outer rows fell outside, and those units pressed
  // at the edge for good, their orders never done): the nearest on it. The order's own point stays the goal goTo knows.
  x = Math.max(0, Math.min(w * FP, x));
  y = Math.max(0, Math.min(g.height * FP, y));
  // A goal right on a tile's edge (an even-sized building's middle) is in the tile on the unit's side of it: always the
  // one after it (floor) gave a scene and its mirror goal tiles a tile apart. On the very edge the unit stands on too,
  // both (point 122a): the search takes the nearer (pathFor).
  const goalTiles = (v: number, from: number, n: number) => {
    const ts = v % FP !== 0 ? [tileOf(v)] : from < v ? [v / FP - 1] : from > v ? [v / FP] : [v / FP - 1, v / FP];
    return [...new Set(ts.map((t) => Math.min(n - 1, Math.max(0, t))))];
  };
  const cands = goalTiles(y, e.y, g.height).flatMap((ty) => goalTiles(x, e.x, w).map((tx) => ty * w + tx));
  let goals = cands.filter((t) => g.open(t % w, Math.floor(t / w)));
  // Of several tiles as good (the body's own on an edge, the open tiles a blocked goal's ones lead to): nearest the goal,
  // then the body, the lower, on the right of the way, away from the map's middle, then toward its owner's start; all
  // unchanged by the map turned round (Codex 122a reviews 1 and 2: the scan's or the start's order picked).
  const pick = (ts: number[]) => {
    const C = [(w * FP) / 2, (g.height * FP) / 2];
    const site = startSite(this, e.owner);
    const home = site ? [site[0] * FP + 2 * FP, site[1] * FP + 2 * FP] : C;
    const key = (t: number) => {
      const [cx, cy] = [(t % w) * FP + FP / 2, Math.floor(t / w) * FP + FP / 2];
      const [ox, oy, lx, ly, mx, my, hx, hy] = [cx - e.x, cy - e.y, x - e.x, y - e.y, e.x - C[0], e.y - C[1], home[0] - e.x, home[1] - e.y];
      return [(cx - x) * (cx - x) + (cy - y) * (cy - y), ox * ox + oy * oy, g.level(t % w, Math.floor(t / w)), lx * oy - ly * ox < 0 ? 1 : 0, -(mx * ox + my * oy), mx * oy - my * ox < 0 ? 1 : 0, -(hx * ox + hy * oy), hx * oy - hy * ox < 0 ? 1 : 0];
    };
    let [best, bk] = [ts[0], key(ts[0])];
    for (const t of ts.slice(1)) {
      const k = key(t);
      const i = k.findIndex((v, n) => v !== bk[n]);
      if (i >= 0 && k[i] < bk[i]) [best, bk] = [t, k];
    }
    return best;
  };
  const own = goals.filter((t) => standsOn(e.x, e.y).some(([sx, sy]) => sy * w + sx === t));
  if (own.length > 1) goals = [pick(own)];
  const exact = goals.length > 0;
  let [gx, gy] = [cands[0] % w, Math.floor(cands[0] / w)];
  // A goal on several tiles: the lending keyed by the one nearest the point's lower corner, as floor's would be.
  if (exact) [gx, gy] = [goals[goals.length - 1] % w, Math.floor(goals[goals.length - 1] / w)];
  // None open: the nearest open tile, ties to the body's own point then the goal's (Codex 122a review 1: from floor's
  // tile, itself the goal, a whole ring tied and the scan's order picked); from each tile the goal touches.
  else if (cands.length > 1) {
    const near = pick(cands.map((c) => g.nearestOpen(c % w, Math.floor(c / w), g.level(c % w, Math.floor(c / w)), [e.x / FP - 0.5, e.y / FP - 0.5], [x / FP - 0.5, y / FP - 0.5])).map(([ax, ay]) => ay * w + ax));
    [gx, gy] = [near % w, Math.floor(near / w)];
  } else if (e.x % FP === 0 || e.y % FP === 0) [gx, gy] = g.nearestOpen(gx, gy, g.level(gx, gy), [e.x / FP - 0.5, e.y / FP - 0.5], [x / FP - 0.5, y / FP - 0.5]);
  // Off an edge, from its tile as before.
  else [gx, gy] = g.nearestOpen(gx, gy, g.level(gx, gy), [tileOf(e.x), tileOf(e.y)]);
  // Equal costs settled toward the goal tile's middle, or the very point when it lies on both tiles of an axis.
  const aim = (v: number, ts: number[], t: number) => (ts.length > 1 ? (2 * v) / FP : 2 * t + 1);
  const tiles = exact ? this.pathFor(e, gx, gy, goals, aim(x, goalTiles(x, e.x, w), gx), aim(y, goalTiles(y, e.y, g.height), gy), [x, y]) : this.pathFor(e, gx, gy);
  const reached = tiles.length ? tiles[tiles.length - 1] : g.pathStart;
  // The goal tile the path got to, when it did.
  if (exact && goals.includes(reached)) [gx, gy] = [reached % w, Math.floor(reached / w)];
  const pts: number[] = [];
  // From an edge, the tile the search left from first, dropped by the smoothing below when a line skips it (Codex 122a
  // review 3: a path of one tile, its middle turned into the goal's point, ran along a Conseil's side, pressed on it).
  // Each waypoint's tile, when it is that tile's middle (kept off the cliffs below), for the lines kept (lineKept).
  const of: number[] = [];
  if (tiles.length && g.pathStart >= 0 && (e.x % FP === 0 || e.y % FP === 0)) {
    pts.push((g.pathStart % w) * FP + FP / 2, Math.floor(g.pathStart / w) * FP + FP / 2);
    of.push(g.pathStart);
  }
  for (const t of tiles) {
    pts.push((t % g.width) * FP + FP / 2, Math.floor(t / g.width) * FP + FP / 2);
    of.push(t);
  }
  const end = reached;
  if (exact && end === gy * g.width + gx) {
    pts.splice(-2, 2, x, y); // on an empty path too: it then holds just the point
    of.splice(-1, 1, -1);
  }
  // Every waypoint, the goal too, where the body may stand: out of a cliff's foot (Grid.keepOff).
  if (!climbs(e)) {
    for (let k = 0; k < pts.length; k += 2) {
      // The goal itself on a tile's edge: kept off as a point of its own tile (gx, gy), a unit inside it. As a point
      // of the tile beyond (floor), it was pushed further into that one, at times across a cliff: a waypoint no step
      // reached, and the unit pressed at the wall with its order never done.
      const goal = exact && k === pts.length - 2 && end === gy * g.width + gx;
      // On either edge (Codex, 2026-11-26: the low one alone was a point of two tiles, so the same move turned a
      // quarter round was kept off differently).
      const inside = (v: number, t: number) => (v === (t + 1) * FP ? v - 1 : v === t * FP ? v + 1 : v);
      const qx = goal ? inside(pts[k], gx) : pts[k];
      const qy = goal ? inside(pts[k + 1], gy) : pts[k + 1];
      const [kx, ky] = g.keepOff(qx, qy, e.radius);
      if (kx !== qx || ky !== qy) [pts[k], pts[k + 1]] = [kx, ky];
    }
  }
  // Nowhere to walk (the goal out of reach and its own tile the nearest to it), yet standing where no body may (an
  // old replay, set there by a trigger): out of there.
  if (!pts.length && !climbs(e)) {
    const [kx, ky] = g.keepOff(e.x, e.y, e.radius);
    if (kx !== e.x || ky !== e.y) pts.push(kx, ky);
  }
  // String-pulling: skip waypoints that can be reached in a straight line.
  const smooth: number[] = [];
  let ax = e.x;
  let ay = e.y;
  let i = 0;
  // The tile whose (kept off) middle the line starts from; none for the body's own point.
  let at = -1;
  const clear = Math.min(e.radius, KEEP_OFF);
  // A line is that of a point: one along a ramp's side ran inside the band a body keeps off the cliff beside it, and a
  // worker on L'Anneau, held at the ramp's foot, was given that line again at every plan, its building never raised
  // (Emplacement inaccessible). Once held, a line is seen only if its body may stand all along it, by quarter tiles.
  const keeps = (bx: number, by: number) => {
    const n = Math.max(1, idiv(4 * dist(ax, ay, bx, by) + FP - 1, FP));
    for (let k = 1; k < n; k++) {
      const [px, py] = [ax + idiv((bx - ax) * k, n), ay + idiv((by - ay) * k, n)];
      const [kx, ky] = g.keepOff(px, py, e.radius);
      if (Math.abs(kx - px) + Math.abs(ky - py) > FP / 64) return false;
    }
    return true;
  };
  const sees = (k: number) => (at >= 0 && of[k >> 1] >= 0 && !climbs(e) ? g.lineKept(at, of[k >> 1], clear, ax, ay, pts[k], pts[k + 1]) : g.lineWalkable(ax, ay, pts[k], pts[k + 1], climbs(e))) && (!held || climbs(e) || keeps(pts[k], pts[k + 1]));
  while (i < pts.length) {
    // The last waypoint if in a straight line, else back from it by 1, 2, 4... waypoints to one that is, then halving
    // between it and the last one found hidden. Every waypoint tried in turn from the far end took as many lines as the
    // path has tiles, each as long as the way to the first wall, for every unit of a group: an order to 200 units held
    // a tick 45 to 160 ms, 800 units 0.7 s (audit 29/11, point 1). By indices alone: unchanged by a turn of the map.
    const last = pts.length - 2;
    let j = last;
    if (j > i && !sees(j)) {
      let hidden = last;
      j = i;
      for (let back = 2; last - back > i; back *= 2) {
        if (sees(last - back)) {
          j = last - back;
          break;
        }
        hidden = last - back;
      }
      while (hidden - j > 2) {
        const mid = j + (((hidden - j) >> 2) << 1);
        if (sees(mid)) j = mid;
        else hidden = mid;
      }
    }
    smooth.push(pts[j], pts[j + 1]);
    ax = pts[j];
    ay = pts[j + 1];
    at = of[j >> 1] ?? -1;
    i = j + 2;
  }
  e.path = smooth;
}

/** Advances along the path; true once it is exhausted. `replan`: a unit held still or blocked may plan anew. */
export function follow(this: World, e: Entity, replan = true): boolean {
  // Rooted (a Baliste after its shot, Adrien 20/12): it keeps its way, and waits.
  if (e.rooted > 0) return false;
  if (e.path.length === 0) return true;
  // Two units heading for the same waypoint from either side of it (a group following one path, QA B1): tryMove never
  // fails, separate pushes them back as far as they step, so blockedTicks never rose and they stood there for good. A
  // second without getting nearer its waypoint, or reaching one, and it replans.
  // Only on a move: in a fight (a chase, an attack-move pressing on, a crowd round a building) getting no nearer for
  // a while is the fight itself, and replanning there kept armies from ever finishing a base.
  // An attack-move with nothing to fight yet is a walk too (point 115: three Légionnaires sent at a headquarters on
  // ville-nuit stood for good at one waypoint they pushed each other off).
  const o = e.order;
  const walk = o?.kind === 'move' || (o?.kind === 'attackMove' && !o.target);
  // So is a worker's errand (point 759: an Esprit bound for its Puits divin trembled two minutes against Gaïa idle at a
  // ramp's foot, never found held, while the same move pushed her aside in a second).
  const errand = o?.kind === 'enter' || o?.kind === 'build' || o?.kind === 'construct' || o?.kind === 'repair';
  const near = walk || errand ? dist(e.x, e.y, e.path[0], e.path[1]) : 0;
  // Giving way to an ally met head-on: it stands, pushed back (pushApart).
  if ((walk || errand) && e.giveWay > this.tick) return false;
  // One turn asked at most a call: held still and blocked past both counts in the same tick asked twice, and the wait
  // counted twice (Codex review 3 of QA M1).
  let asked = false;
  if (!(walk || errand) || e.path.length !== e.wn || near < e.wd) {
    e.wn = e.path.length;
    e.wd = near;
    e.still = 0;
  } else if (++e.still > STILL && e.goal && replan) {
    // Held a second with no headway: the allies standing in its way bar it outright, pushed aside a while (point 367:
    // one in a crowd went to and fro between two of them, neither side shut for long).
    e.barredUntil = this.tick + BARRED;
    held.add(e);
    // On its last waypoint and a body or so from it: the crowd round the point is all that holds it (units each sent to
    // the same point pushed one another off it for good, one search a second each, their orders never done: Fable
    // review 122a-6). No other way leads nearer: there.
    if (walk && e.path.length === 2 && near <= 2 * e.radius + CROWD) {
      e.path = [];
      return true;
    }
    // Its turn come, again in a second; else at the next tick, on the way it has meanwhile.
    asked = true;
    if (this.planTurn(e, e.goal.x, e.goal.y)) {
      e.still = 0;
      if (e.path.length === 0) return true;
    } else e.still = STILL;
  }
  // Intermediate waypoints count as reached within half a tile, so a crowd never circles one point.
  // Only skip when the next waypoint is in straight reach, so corners around cliffs are still respected.
  if (e.path.length > 2 && dist(e.x, e.y, e.path[0], e.path[1]) <= FP / 2 && (soars(e) ? this.airBlocks.every((b) => !crosses(b, e.x, e.y, e.path[2], e.path[3])) : this.grid.lineWalkable(e.x, e.y, e.path[2], e.path[3], climbs(e)))) e.path.splice(0, 2);
  const tx = e.path[0];
  const ty = e.path[1];
  const d = dist(e.x, e.y, tx, ty);
  const step = Math.min(this.pace(e), d);
  const nx = d === 0 ? tx : e.x + idiv((tx - e.x) * step, d);
  const ny = d === 0 ? ty : e.y + idiv((ty - e.y) * step, d);
  if (!this.tryMove(e, nx, ny)) {
    // Refused by a wall it was pushed against (not a cliff's limit): along it.
    if (!this.heldOff && this.slide(e, nx, ny)) return false;
    e.vel = 0;
    if (++e.blockedTicks > 10 && e.goal && replan && !asked) {
      const [wx, wy, at] = [e.path[0], e.path[1], e.wayAt];
      // Round the obstacle, its turn come; else again at the next tick (Codex review 2 of QA M1: a pass shut before 80
      // units, 80 searches in one tick, 85 ms).
      if (!this.planTurn(e, e.goal.x, e.goal.y)) {
        e.blockedTicks = 10;
        return false;
      }
      // The ground changed since its way was planned (a pass shut) and the new one sets off the other way about: its
      // progress counted afresh. Of as many waypoints as the way it gave up, it went on from that one's distance, a unit
      // walking off taken for one held still, one search more (Codex review 4 of QA M1). Not in a crowd's push alone,
      // whose units kept walking on as they were.
      if (at !== this.grid.changes && e.path.length && (e.path[0] - e.x) * (wx - e.x) + (e.path[1] - e.y) * (wy - e.y) < 0) e.wn = -1;
      // The same way again, held back by a cliff's limit (not by a step the terrain or a building refuses, which a
      // crowd's pushes may yet undo): no body gets there (a ledge a cliff's foot closes, which the
      // path, found tile by tile, takes for open). As near as it goes: the path is done, not pressed at for good.
      if (this.heldOff && e.path[0] === wx && e.path[1] === wy) {
        e.path = [];
        return true;
      }
    }
    return false;
  }
  if (step === d) e.path.splice(0, 2);
  return e.path.length === 0;
}

/**
 * The part of a refused step that runs along the wall: its longer side first, of two as long the one on the left of the
 * step (unchanged by a turn of the map). A way is smoothed by its middle's line: a body pushed a hair off it by another
 * met the corner of the building the line grazed, pressed there eleven ticks and searched again (Codex 122a review 5,
 * point 4: two Serfs by a Forge's corner). Each such step brings it nearer its waypoint; in a corner, none: false.
 */
export function slide(this: World, e: Entity, nx: number, ny: number): boolean {
  const [x0, y0] = [e.x, e.y];
  const [dx, dy] = [nx - x0, ny - y0];
  if (dx === 0 || dy === 0) return false;
  const along = (x: number, y: number) => this.tryMove(e, x, y) && (e.x !== x0 || e.y !== y0);
  const xFirst = Math.abs(dx) !== Math.abs(dy) ? Math.abs(dx) > Math.abs(dy) : dx * dy < 0;
  const moved = xFirst ? along(nx, y0) || along(x0, ny) : along(x0, ny) || along(nx, y0);
  // tryMove's note for follow, as the refused step left it.
  this.heldOff = false;
  return moved;
}

/** How long `path` is, walked from where `e` stands. */
const wayLeft = (e: Entity, path: number[]) => {
  let left = 0;
  for (let i = 0, x = e.x, y = e.y; i < path.length; x = path[i], y = path[i + 1], i += 2) left += dist(x, y, path[i], path[i + 1]);
  return left;
};

/**
 * Step length this tick. Units with inertia (UnitDef.accel) speed up from a standstill and brake so as to
 * stop on the last waypoint; the others walk at full speed at once.
 */
export function pace(this: World, e: Entity): number {
  const accel = (e.def as UnitDef).accel;
  if (!accel) return e.speed;
  const a = Math.max(1, Math.round((accel * GAME_SPEED * GAME_SPEED * FP) / (TICK_RATE * TICK_RATE)));
  if (e.movedTick !== this.tick - 1) e.vel = 0;
  const left = wayLeft(e, e.path);
  e.vel = Math.min(e.speed, e.vel + a, Math.max(a, isqrt(2 * a * left)));
  e.movedTick = this.tick;
  return e.vel;
}

/**
 * The tiles a point stands on: one, or the two or four it touches on a tile's edge or corner (a building of even size
 * turned into a unit stands on its footprint's middle, a corner). Floor alone took the tile after it, so a scene and
 * its mirror started from different tiles.
 */
export function standsOn(x: number, y: number): [number, number][] {
  if (x % FP !== 0 && y % FP !== 0) return [[tileOf(x), tileOf(y)]]; // off every edge (nearly always): one tile
  const xs = x % FP === 0 ? [x / FP - 1, x / FP] : [tileOf(x)];
  const ys = y % FP === 0 ? [y / FP - 1, y / FP] : [tileOf(y)];
  return xs.flatMap((tx) => ys.map((ty): [number, number] => [tx, ty]));
}

/** On no open tile: caught under a building (or on closed ground). A point on an edge is free if a tile it touches is. */
export function caught(this: World, e: Entity): boolean {
  // Off every edge (nearly always, for every unit at every tick): its one tile, without the lists.
  if (e.x % FP !== 0 && e.y % FP !== 0) return !this.grid.open(tileOf(e.x), tileOf(e.y));
  return !standsOn(e.x, e.y).some(([x, y]) => this.grid.open(x, y));
}

/** Idle units standing on a blocked tile walk off it. */
export function evict(this: World, e: Entity): void {
  if (!this.caught(e)) return;
  const g = this.grid;
  // Ties toward the map's centre: no other direction is known here, and the scan's order did not turn with the map.
  const from: [number, number] = [(g.width - 1) / 2, (g.height - 1) / 2];
  // On an edge, from each tile it touches: the open tile whose middle is nearest the body, then nearest the map's
  // centre, then on the same turning side of it (all unchanged by the map turned round).
  // At the map's very middle all of these tie (Codex, 2026-11-26): then nearest its owner's start, which turns too.
  const C = (g.width * FP) / 2;
  const home = startSite(this, e.owner);
  const [hx, hy] = home ? [home[0] * FP + 2 * FP, home[1] * FP + 2 * FP] : [C, C];
  const key = ([tx, ty]: [number, number]) => {
    const [px, py] = [tx * FP + FP / 2, ty * FP + FP / 2];
    const cross = (e.x - C) * (py - C) - (e.y - C) * (px - C);
    // Last, of two as near the start (one either side of the line from the centre to it), the one on its left: the
    // body on the centre leaves `cross` nothing to tell (Codex, 2026-11-27).
    const side = (hx - C) * (py - C) - (hy - C) * (px - C);
    return [(px - e.x) * (px - e.x) + (py - e.y) * (py - e.y), (px - C) * (px - C) + (py - C) * (py - C), (px - hx) * (px - hx) + (py - hy) * (py - hy), Math.sign(cross), side < 0 ? 0 : 1];
  };
  let best: [number, number] | null = null;
  let bk: number[] = [];
  // The owner's start breaks ties inside the search too: at the map's middle a whole ring ties there, and the scan's
  // order had already picked north before the start was asked (Codex, point 122).
  const tie: [number, number] = [hx / FP - 0.5, hy / FP - 0.5];
  for (const [x, y] of standsOn(e.x, e.y)) {
    if (!g.inside(x, y)) continue;
    const t = g.nearestOpen(x, y, g.level(x, y), from, tie);
    const k = key(t);
    const i = k.findIndex((v, j) => v !== bk[j]);
    if (!best || (i >= 0 && k[i] < bk[i])) [best, bk] = [t, k];
  }
  if (!best) return;
  const [ox, oy] = best;
  const d = dist(e.x, e.y, ox * FP + FP / 2, oy * FP + FP / 2);
  const s = Math.min(e.speed, d);
  if (d > 0) this.tryMove(e, e.x + idiv((ox * FP + FP / 2 - e.x) * s, d), e.y + idiv((oy * FP + FP / 2 - e.y) * s, d), true);
}

export function touchesIdleFriend(this: World, e: Entity): boolean {
  for (const f of this.entities.values()) {
    if (f === e || f.owner !== e.owner || f.order || f.def.kind !== 'unit') continue;
    if (dist(e.x, e.y, f.x, f.y) <= e.radius + f.radius + FP / 16) return true;
  }
  return false;
}

/** Moves if the step crosses no cliff or obstacle (`throughBuildings`: cliffs only). */
/** Along one axis, from `from` to `to` (fixed point): the (tile before, tile after) pairs to check (see tryMove). */
function sides(from: number, to: number): [number, number][] {
  const edge = (v: number) => v % FP === 0;
  if (to === from) return edge(from) ? [[from / FP - 1, from / FP - 1], [from / FP, from / FP]] : [[tileOf(from), tileOf(from)]];
  const up = to > from;
  // An edge point belongs to the tile on the side the unit comes from.
  const a = edge(from) ? (up ? from / FP : from / FP - 1) : tileOf(from);
  const b = edge(to) ? (up ? to / FP - 1 : to / FP) : tileOf(to);
  return [[a, b]];
}

export function tryMove(this: World, e: Entity, nx: number, ny: number, throughBuildings = false): boolean {
  this.heldOff = false;
  if (soars(e)) {
    if (nx < 0 || ny < 0 || nx >= this.grid.width * FP || ny >= this.grid.height * FP) return false;
    // Never into a great gateway (one already in it flies out freely).
    if (this.airBlocks.some((b) => inside(b, nx, ny) && !inside(b, e.x, e.y))) return false;
    e.x = nx;
    e.y = ny;
    return true;
  }
  // Never stopping on a tile edge (one unit short of it, on the side it comes from), and a point on one counting in the
  // tile it comes from, or in both when not moving along that axis: floor alone put it in the tile beyond on one side
  // of the map and short of it on the other, so a scene and its mirror were let through a cliff's corner differently.
  if (nx !== e.x && nx % FP === 0) nx -= Math.sign(nx - e.x);
  if (ny !== e.y && ny % FP === 0) ny -= Math.sign(ny - e.y);
  const xs = sides(e.x, nx);
  const ys = sides(e.y, ny);
  for (const [ax, bx] of xs) {
    for (const [ay, by] of ys) {
      if ((ax !== bx || ay !== by) && (Math.abs(bx - ax) > 1 || Math.abs(by - ay) > 1 || !this.grid.canStep(ax, ay, bx, by, throughBuildings, climbs(e)))) return false;
    }
  }
  // The body, not only its centre, kept off the cliffs and out of their foot (équilibreur 22/11). A climber walks
  // over them.
  if (!climbs(e)) {
    let [kx, ky] = this.grid.keepOff(nx, ny, e.radius);
    if (kx !== nx || ky !== ny) {
      // Moved back no further than the step itself and a tick's walk: a step from free ground is undone in full, and
      // a body already where none may stand (out of a building against the cliff, called back, set there by a
      // trigger, an old replay) walks out at its own pace instead of leaping up to a tile in one tick.
      const most = dist(e.x, e.y, nx, ny) + e.speed;
      const far = dist(nx, ny, kx, ky);
      if (far > most) [kx, ky] = [nx + idiv((kx - nx) * most, far), ny + idiv((ky - ny) * most, far)];
      // Held back to no headway at all (heading straight into the wall): a blocked step, so a walker stuck there
      // replans (blockedTicks) instead of pressing on in place for good. Along the wall or round a corner, it slides.
      if ((kx - e.x) * (nx - e.x) + (ky - e.y) * (ny - e.y) <= 0) {
        // ...unless it stands where no body may itself: then it walks straight out, whatever its heading (held in a
        // band its path runs along or into, it stood there for good).
        [kx, ky] = this.grid.keepOff(e.x, e.y, e.radius);
        const out = dist(e.x, e.y, kx, ky);
        this.heldOff = out <= FP / 64;
        // A corner's push rounds by a unit or two: only a body well inside counts, or one on the limit crept for good.
        if (out <= FP / 64) return false;
        if (out > e.speed) [kx, ky] = [e.x + idiv((kx - e.x) * e.speed, out), e.y + idiv((ky - e.y) * e.speed, out)];
      }
      [nx, ny] = [kx, ky];
    }
  }
  e.x = nx;
  e.y = ny;
  return true;
}

/** The walkers sent round a body that is not pushed in this tick's separate (roundBody), in the order they were, with that body. */
const rounded = new Map<Entity, Entity>();
/** Walkers whose next waypoint lies within a body that is not pushed and the one after out of sight, with that body (roundBody). */
const aimed = new Map<Entity, Entity>();
/** Walkers round a body that is not pushed with no room on the other side this tick (roundBody): kept on theirs (shove). */
const squeezing = new Set<Entity>();
/** The units on the ground, standing, this tick (separate). */
let standing: Entity[] = [];
/** Walkers sent back from bodies not pushed this tick (pushApart), with those bodies. */
const pressed = new Map<Entity, Entity[]>();
/** Walkers sent back from foes this tick (pushApart), with how far in all: no further than their own step (Adrien 25/12). */
const repelled = new Map<Entity, [number, number]>();
const note = (m: Map<Entity, Entity[]>, e: Entity, body: Entity) => (m.get(e) ?? m.set(e, []).get(e)!).push(body);
/** Walkers an ally met head-on gave way to this tick (pushApart), each with every such ally. */
const passing = new Map<Entity, Entity[]>();
/** Walkers that made no headway for a second this tick (follow), for separate. */
const held = new Set<Entity>();
/** Two foes one in the other (set there by an unload or an exit), not merely touching. */
const embedded = (a: Entity, b: Entity, overlap: number) => overlap >= Math.min(a.radius, b.radius);
/**
 * Ticks in a row a walker sent round a body that is not pushed may make under a quarter of its pace before it takes the
 * other side: two of a group on either side of the body, each turned toward the other, stood pressed together for good,
 * each step along its side fine on its own and undone by the other's push (Gaïa summoning against a cliff, 05/12).
 */
const STALL = 8;
/** Ticks after shove found a side shut before the count above starts (separate). */
const GRACE = 60;
/** Ticks after a detour before the next one (separate); four times as many after one that found no way round. */
const DETOUR_GAP = 60;
/** How much longer a melee fighter's way round its allies in the fight may be: never off to another ramp. */
const FLANK = 8 * FP;
/** Ticks an order with no way left past allies told to hold is kept before it is dropped (Adrien 28/12, Q118 a) B). */
const PATIENCE = ticks(2);
/** Tiles looked at round a detour's goal for its being shut in by the bodies (Grid.enclosed). */
const POCKET = 64;
/** Ticks a walker pushes the allies standing in its way once one was found to bar it outright (separate, point 367). */
const BARRED = 60;

/** Pushes overlapping units apart (flying ones among themselves and against the gods on the ground); a walker goes round a unit standing, pushing an ally only once it bars it outright (point 367). Harvesters pass through each other. */
export function separate(this: World): void {
  rounded.clear();
  aimed.clear();
  squeezing.clear();
  pressed.clear();
  passing.clear();
  repelled.clear();
  const index = new Map<number, number>();
  /** Per bucket: its units (indices into units), its widest body, the most any of them has moved so far. */
  const members: number[][] = [];
  const widest: number[] = [];
  const drift: number[] = [];
  const key = (x: number, y: number) => y * 1024 + x;
  const units: Entity[] = [];
  for (const e of this.entities.values()) {
    if (e.def.kind !== 'unit') continue;
    if (e.hp > 0 && !this.fallen.has(e.id) && !this.stranded.has(e.id) && !e.inside && e.order?.kind !== 'gather') units.push(e);
    // Out of the pushes (gathering, inside): no longer going round a body, its count of ticks doing so starts afresh
    // (it ran on from where it was, backlog 189).
    else [e.sideStall, e.squeeze] = [0, 0];
  }
  const n = units.length;
  const x0 = new Int32Array(n);
  const y0 = new Int32Array(n);
  const home = new Int32Array(n);
  const air = new Uint8Array(n);
  /** A god on the ground: as tall as the flyers' height, met by them too (no flyer goes through one, 05/12). */
  const tall = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const e = units[i];
    x0[i] = e.x;
    y0[i] = e.y;
    air[i] = aloft(e) ? 1 : 0;
    tall[i] = !air[i] && isGod(e.def) ? 1 : 0;
    const k = key(tileOf(e.x) >> 1, tileOf(e.y) >> 1);
    let b = index.get(k);
    if (b === undefined) {
      index.set(k, (b = members.length));
      members.push([]);
      widest.push(0);
      drift.push(0);
    }
    members[b].push(i);
    widest[b] = Math.max(widest[b], e.radius);
    home[i] = b;
  }
  const moved = (i: number) => {
    const u = units[i];
    drift[home[i]] = Math.max(drift[home[i]], Math.abs(u.x - x0[i]), Math.abs(u.y - y0[i]));
  };
  /** Margin for e's own moves while its pairs are pushed: past it, the buckets are looked at again. */
  const SLACK = FP / 4;
  // Buckets two tiles wide: look far enough that the two widest bodies (gods, 1.3 tiles) still meet.
  const reach = idiv(2 * units.reduce((m, e) => Math.max(m, e.radius), 0) + SLACK + 2 * FP - 1, 2 * FP);
  // Pairs (i, j) in id order whatever the buckets they lie in: bucket by bucket, the order turned with the map, and a
  // scene and its mirror pushed their units apart in different orders, so not to mirror positions.
  const near: number[] = [];
  const posts = (standing = units.filter((e, i) => !air[i] && !walks(e)));
  // The bodies after `after` (indices) that may touch e, in id order.
  const gather = (e: Entity, i: number, after: number) => {
    const bx = tileOf(e.x) >> 1;
    const by = tileOf(e.y) >> 1;
    near.length = 0;
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const b = index.get(key(bx + dx, by + dy));
        if (b === undefined) continue;
        // Every body of the bucket, even moved by the pushes so far, too far to touch e: none of its pairs would push,
        // so skipping it changes nothing (the same pushes, in the same order).
        const gx = dx > 0 ? 2 * (bx + dx) * FP - e.x : dx < 0 ? e.x - 2 * (bx + dx + 1) * FP : 0;
        const gy = dy > 0 ? 2 * (by + dy) * FP - e.y : dy < 0 ? e.y - 2 * (by + dy + 1) * FP : 0;
        if (Math.max(gx, gy) - drift[b] - SLACK >= e.radius + widest[b]) continue;
        // Units come in id order (entities are kept in spawn order): start past `after`.
        const m = members[b];
        let q = 0;
        for (let hi = m.length; q < hi; ) {
          const mid = (q + hi) >> 1;
          if (m[mid] <= after) q = mid + 1;
          else hi = mid;
        }
        for (; q < m.length; q++) if (air[m[q]] === air[i] || tall[m[q]] || tall[i]) near.push(m[q]);
      }
    }
    if (near.length > 1) near.sort((p, q) => p - q);
  };
  for (let i = 0; i < n; i++) {
    const e = units[i];
    gather(e, i, i);
    // e itself is pushed by its pairs: once it has moved past the margin, a bucket skipped from where it stood may
    // now be in reach (a scene and its mirror, their buckets cut differently, then pushed different pairs), after the
    // last of its list too: what was skipped is not in it.
    let [ex, ey] = [e.x, e.y];
    for (let k = 0; k < near.length; k++) {
      const j = near[k];
      this.pushApart(e, units[j]);
      moved(i);
      moved(j);
      if (Math.max(Math.abs(e.x - ex), Math.abs(e.y - ey)) > SLACK) {
        gather(e, i, j);
        [ex, ey] = [e.x, e.y];
        k = -1;
      }
    }
  }
  // A foe never sends a walker back past where its own step began (Adrien 25/12: a god among six Esprits went backwards),
  // only aside: the part of the push against its step, beyond that step, is given back.
  for (let i = 0; i < n; i++) {
    const e = units[i];
    const by = repelled.get(e);
    if (!by) continue;
    const [sx, sy] = [x0[i] - e.px, y0[i] - e.py];
    // Only what the foes pushed: what an ally did takes it out of him (Thor stood 8 ticks in a Gaïa summoning).
    const back = Math.max((e.x - e.px) * sx + (e.y - e.py) * sy, by[0] * sx + by[1] * sy);
    const len2 = sx * sx + sy * sy;
    if (len2 && back < 0) this.tryMove(e, e.x - idiv(back * sx, len2), e.y - idiv(back * sy, len2));
  }
  // Pressed further into a body not pushed than it stood at the tick's start (two of them in a narrow way, each
  // turning it along itself toward the other, let it through: point 367): back where it stood.
  const depth = (e: Entity, b: Entity, x: number, y: number) => e.radius + b.radius - dist(x, y, b.x, b.y);
  for (const [e, bodies] of pressed) {
    if (bodies.length < 2 || !bodies.some((b) => depth(e, b, e.x, e.y) > Math.max(FP / 16, depth(e, b, e.px, e.py)))) continue;
    [e.x, e.y] = [e.px, e.py];
    // Wedged by a crowd between two told to hold, its step past their middles heading into neither: held there all the
    // same, its order dropped in its turn (it pressed there for good).
    const b = rounded.has(e) ? undefined : bodies.find((b) => bars(this, e, b, posts));
    if (b) rounded.set(e, b);
  }
  // The one giving way could not back out (one told to hold, a building behind it): the other never goes through it, back
  // where it stood. A second so before one that does not move, and it is the one to give way.
  for (const [e, givers] of passing) {
    const b = givers.find((g) => depth(e, g, e.x, e.y) > Math.max(FP / 5, depth(e, g, e.px, e.py)));
    if (!b) continue;
    [e.x, e.y] = [e.px, e.py];
    if (e.still >= STILL && dist(b.px, b.py, b.x, b.y) <= FP / 16) [e.giveWay, b.giveWay] = [this.tick + GIVE, 0];
  }
  // One its own crowd pushed into a foe standing there: once in it, it moved it (Adrien 25/12). The foe it was pushed
  // the deepest into, past where its tick began (the oldest of equals: the buckets' order turns with the map).
  // One walking may press as deep as short of standing in it (embedded): kept as shallow as one standing, a column past a
  // foe in a pass with room enough jammed there for good.
  const allowed = (e: Entity, b: Entity) => Math.max(walks(e) ? Math.min(e.radius, b.radius) - 1 : FP / 16, depth(e, b, e.px, e.py));
  const sunk = (e: Entity): Entity | undefined => {
    let into: Entity | undefined;
    let most = 0;
    const [bx, by] = [tileOf(e.x) >> 1, tileOf(e.y) >> 1];
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const m = index.get(key(bx + dx, by + dy));
        if (m === undefined) continue;
        for (const j of members[m]) {
          const b = units[j];
          if (air[j] || (b.owner === e.owner && !strikes(e, b) && !strikes(b, e))) continue;
          const r = e.radius + b.radius - FP / 16;
          if (Math.abs(b.x - e.x) >= r || Math.abs(b.y - e.y) >= r || walks(b) || !atOdds(this, e, b)) continue;
          const over = depth(e, b, e.x, e.y) - allowed(e, b);
          if (over > most || (over > 0 && over === most && b.id < into!.id)) [into, most] = [b, over];
        }
      }
    }
    return into;
  };
  for (let i = 0; i < n; i++) {
    const e = units[i];
    if (air[i] || (e.x === x0[i] && e.y === y0[i])) continue;
    const b = sunk(e);
    if (!b) continue;
    // Out of it that far, its way along it kept; one standing (an inert unit crept so), no room there, or into another:
    // back where its tick began.
    const d = dist(e.x, e.y, b.x, b.y);
    // (2 more: idiv and dist round down, half of them fell a unit short, still too deep, and went back)
    const out = e.radius + b.radius - allowed(e, b) + 2;
    if (!d || !walks(e) || !this.tryMove(e, b.x + idiv((e.x - b.x) * out, d), b.y + idiv((e.y - b.y) * out, d)) || sunk(e)) [e.x, e.y] = [e.px, e.py];
  }
  // Nobody goes between two allies told to hold with no room there for it, however hard the crowd behind presses (Adrien
  // 28/12, Q121 A), nor on a move between two foes standing (Q127 a) B): back where its tick began.
  const holders = posts.filter(holds);
  if (posts.length > 1)
    for (let i = 0; i < n; i++) {
      const e = units[i];
      if (air[i] || holds(e) || (e.x === e.px && e.y === e.py)) continue;
      // (nor into the body of one of the two, as far as its middle)
      const by = beside(this, e, stopped(this, e) ? posts : holders, e.px, e.py, e.x, e.y);
      if (by.length < 2) continue;
      const into = (b: Entity) => embedded(e, b, depth(e, b, e.x, e.y)) && depth(e, b, e.x, e.y) > depth(e, b, e.px, e.py);
      const b = between(this, e, by)?.[0] ?? by.find((b) => into(b) && by.some((c) => c !== b && narrow(this, e, b, c)));
      if (!b) continue;
      [e.x, e.y] = [e.px, e.py];
      // Held there, heading into neither: another way sought, or its order dropped, in its turn (as above).
      if (walks(e) && !rounded.has(e)) rounded.set(e, b);
    }
  // (one ally told to hold alone, a crowd squeezes by as before)
  const waiting = units.filter((e) => {
    const b = e.barrier ? this.entities.get(e.barrier) : undefined;
    return !!b && b.hp > 0 && !b.inside && bars(this, e, b, posts) && posts.some((c) => c !== b && blocks(this, e, c) && narrow(this, e, b, c));
  });
  // Over the whole tick (its own step, then every push): a walker going round that hardly moved is held on that side.
  for (const e of units) {
    const body = rounded.get(e);
    // (a second with no headway, against an ally that does not move: trembling there, it was never found stalled round it,
    // and pressed for good at one told to hold a narrow passage, point 759)
    const stuck = !aimed.has(e) && held.has(e) && walks(e) ? against(this, e, posts) : undefined;
    const toward = aimed.get(e) ?? stuck;
    // Held there a while, or bound for a waypoint within the body: a way that leaves the body out, if there is one
    // (detour). Not again for a while, longer when there was none (Fable review: one a tick for a crowd stalled at a god
    // summoning in a gap with no way round). None to a goal within the body's reach: no way round reaches it.
    const detour = (b: Entity, held = false) => {
      let found = false;
      // An ally standing in its way, no way past it on either side: it bars the walk outright, and is pushed aside a
      // while (point 367). Not searched round: a crowd arriving round its earliest, a search each, was too many.
      // One told to hold its position never moves for it (Adrien 26/12): a way round is sought, as past a foe.
      // Nor is one fighting pushed at once by a melee fighter: a free spot beyond it is sought first (Adrien 28/12, Q107 B).
      const yields = !fixedInPlace(b) && !holds(b) && !atOdds(this, e, b);
      if (yields && fights(e) && fights(b) && armedClose(this, e) && this.tick >= e.detourAt && e.goal && dist(e.goal.x, e.goal.y, b.x, b.y) > b.radius + e.radius && this.planIn(e, () => (found = this.detour(e, b, FLANK)))) e.detourAt = this.tick + (found ? DETOUR_GAP : 4 * DETOUR_GAP);
      // None: pushed at once (a melee queue on a ramp a tile wide lost its assault, waiting to).
      if (found) return;
      if (yields) e.barredUntil = this.tick + BARRED;
      else if (e.goal && !soars(e) && this.tick >= e.detourAt) {
        // None past one told to hold: past every such ally, or the order is dropped (Adrien 27/12, Q104 B).
        const drops = told(e) && bars(this, e, b, posts);
        // (a climber's way over the cliffs is its own: none but past these)
        if (climbs(e) && !drops) return;
        const beyond = dist(e.goal.x, e.goal.y, b.x, b.y) > b.radius + e.radius;
        if (!(beyond || (held && drops)) || !this.planIn(e, () => (found = drops ? this.pastHolders(e, b, posts) : this.detour(e, b)))) return;
        // Not before 2 s, for the way to open meanwhile (Adrien 28/12, Q118 a) B): pressed there till then (below).
        if (!found && drops) [e.detourAt, e.barrier] = [(e.dropAt ||= this.tick + PATIENCE), b.id];
        else {
          e.detourAt = this.tick + (found ? DETOUR_GAP : 4 * DETOUR_GAP);
          if (found) e.dropAt = e.barrier = 0;
        }
      }
    };
    // Stopped behind one of its side that waits before them, or gave up there: it waits its 2 s too (Adrien 28/12, Q121 A).
    if (waiting.length && !e.dropAt && this.tick >= e.detourAt && walks(e) && told(e) && 4 * dist(e.px, e.py, e.x, e.y) < e.speed) {
      const b = behind(this, e, waiting);
      if (b) [e.dropAt, e.barrier] = [this.tick + PATIENCE, b.id];
    }
    if (e.dropAt) {
      const b = told(e) ? (this.holderAt(e, posts) ?? behind(this, e, waiting)) : undefined;
      // Free of them, in a fight, or where it was going (its foe come within reach: walking again later, its order was
      // dropped at once): nothing bars its order any more.
      if (!b || !e.goal) e.dropAt = e.barrier = 0;
      else if (this.tick >= e.dropAt) {
        let found = false;
        if (!this.planIn(e, () => (found = this.pastHolders(e, b, posts)))) continue;
        [e.dropAt, e.barrier, e.detourAt] = [0, 0, this.tick + DETOUR_GAP];
        const o = e.order!;
        // A patrol turns round, as at its ends (Adrien 28/12, Q118 b) B).
        if (!found && o.kind === 'attackMove' && o.back) [o.x, o.y, o.back, e.goal] = [o.back[0], o.back[1], [o.x, o.y], null];
        else if (!found) {
          this.setOrder(e, null);
          if (!e.order) e.barrier = b.id;
        }
        continue;
      }
    }
    // Its own body, the one it is bound into (Fable review: rounded may hold another, or none).
    if (toward && this.tick >= e.detourAt) {
      detour(toward, !!stuck);
      if (!body) [e.sideStall, e.squeeze] = [0, 0];
      continue;
    }
    if (!body) [e.sideStall, e.squeeze] = [0, 0];
    // Just turned by shove (a side found shut), its slow turn along the body is given time (Fable review: else turned
    // back into the shut side after 8 ticks, and on for good).
    else if (e.sideStall < 0) e.sideStall++;
    else if (4 * dist(e.px, e.py, e.x, e.y) >= e.speed) e.sideStall = 0;
    // Turned to the other side: whether it squeezes there is read afresh (Fable review of 288e810d).
    else if (++e.sideStall >= STALL) {
      [e.side, e.sideStall, e.squeeze] = [-e.side, 0, 0];
      detour(body, true);
    }
  }
  rounded.clear();
  aimed.clear();
  squeezing.clear();
  pressed.clear();
  passing.clear();
  repelled.clear();
  held.clear();
  standing = [];
}

// A god paused (by an order, or waiting for room in the supply) is not summoning: it is pushed as any unit.
// Nor is a Sphinx in stone, by anyone (Adrien 25/12: « Il ne doit plus du tout bouger »).
// Nor is a Z socle evolving, even by its own side (Adrien 30/12); a Jeune Drake in its cocoon still is, as before.
export const evolves = (e: Entity) => e.evolving > 0 && !!(e.def as UnitDef).tiers;
const fixedInPlace = (e: Entity) => evolves(e) || e.burrowed || e.rooted > 0 || e.statue > 0 || (!!(e.def as UnitDef).levels && e.queue.length > 0 && !e.paused && !e.stalled);
/** A god, or a building uprooted to walk (the Orbe plasma, the Yggdrasill): never pushed back by a foe (équilibreur 13/12, point 355). */
const massive = (e: Entity) => isGod(e.def) || e.type.endsWith('mob');

/** The ally standing that is never pushed (told to hold, or fixed in place) which `e` stands against, the nearest one, if any. */
const against = (w: World, e: Entity, posts: Entity[]): Entity | undefined => {
  let best: Entity | undefined;
  let least = FP / 2;
  for (const b of posts) {
    if (b === e || !(holds(b) || fixedInPlace(b)) || atOdds(w, e, b)) continue;
    const gap = dist(e.x, e.y, b.x, b.y) - e.radius - b.radius;
    if (gap < least) [best, least] = [b, gap];
  }
  return best;
};
/** Whether `e` has no room on a tile for `b`: its middle within `reach` of it, or the spot the cliffs leave a body there, by more than `spare`. */
const covers = (g: World['grid'], e: Entity, b: Entity, tx: number, ty: number, reach: number, spare: number): boolean => {
  const [x, y] = [tx * FP + FP / 2, ty * FP + FP / 2];
  if (dist(x, y, b.x, b.y) <= reach) return true;
  if (climbs(e)) return false;
  const [kx, ky] = g.keepOff(x, y, e.radius);
  return dist(kx, ky, b.x, b.y) <= reach - spare;
};

/** On its way: a goal and a way there (a fight's chase too), not standing at a fight or idle. goNear's last straight step counts as standing: as a walk, 1 unit in 800 on Carrefour never got to its slot (Fable review). */
const walks = (e: Entity) => !!e.goal && e.path.length > 0;
/** Goes round an ally standing in its way rather than pushing it (point 367): on the ground, by the way found tile by tile. */
/**
 * Met by the flyers' bodies rather than the walkers': a flyer, and a Transporteur under its Boost (Adrien 20/12: it
 * passes over the units, still walking the ground's ways and not over the gods, which stand as tall as the flyers).
 */
const aloft = (e: Entity) => soars(e) || (e.type === 'transporteur' && e.boost > 0);

/** Told to hold its position, and there. Not a Drone de protection, set so of itself (posedrone) and without legs. */
const holds = (e: Entity) => e.stand && !walks(e) && (e.def as UnitDef).speed > 0;
/** On an order its player gave, not a fight it picked itself (attack-moving included) nor work out of the pushes. */
const told = (e: Entity) => !!e.order && !(e.order.kind === 'build' && (DEFS[e.order.type] as BuildingDef).warp) && !(e.order.kind === 'attack' && e.order.auto) && !(e.order.kind === 'attackMove' && e.order.target) && !(e.order.kind === 'heal' && e.order.auto) && !soars(e);
/** Sent to strike `b`. */
const strikes = (a: Entity, b: Entity) => a.order?.kind === 'attack' && a.order.target === b.id;
/** In a fight: sent to strike, or a foe met on an attack-move. */
const fights = (e: Entity) => e.order?.kind === 'attack' || (e.order?.kind === 'attackMove' && !!e.order.target);
const armedClose = (w: World, e: Entity) => {
  const a = w.weapon(e);
  return !!a && isMelee(a);
};
/** Foes, or one sent to strike the other, its own side's or not: struck by its allies, a unit gives no more ground (Adrien 28/12, Q107 B). */
const atOdds = (w: World, a: Entity, b: Entity) => w.hostile(a.owner, b.owner) || strikes(a, b) || strikes(b, a);
const roundsAllies = (e: Entity) => walks(e) && !soars(e) && !climbs(e);
/**
 * `e` not pushed by `m` (point 367, Q16): by a foe walking, while it stands; a god or an uprooted building by any other
 * foe (point 355), but when it walks into one standing. Two foes standing one in the other (set there by an unload or
 * an exit) split as before (Fable review). By an ally walking round it, while it stands, unless it bars that ally's
 * way outright. By no ally at all when told to hold its position (Adrien 26/12), but one that cannot move either.
 */
const stands = (w: World, e: Entity, m: Entity, foes: boolean) =>
  foes ? (walks(m) && !walks(e)) || (massive(e) && !massive(m) && !(walks(e) && !walks(m))) : holds(e) ? !holds(m) && !fixedInPlace(m) : !walks(e) && roundsAllies(m) && w.tick >= m.barredUntil;

/** What a foe pushed `e` from (x, y) this tick, added up. */
const repel = (e: Entity, x: number, y: number) => {
  const [dx, dy] = repelled.get(e) ?? [0, 0];
  repelled.set(e, [dx + e.x - x, dy + e.y - y]);
};

export function pushApart(this: World, a: Entity, b: Entity): void {
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  let d = isqrt(dx * dx + dy * dy);
  const overlap = a.radius + b.radius - d;
  if (overlap <= 0) return;
  if (d === 0) {
    // Same spot: split along the line from the map's middle, b outward, which turns with the map (a direction from the
    // ids pushed the same way whatever the corner); right in the middle, along one from the ids.
    dx = a.x - idiv(this.map.width * FP, 2);
    dy = a.y - idiv(this.map.height * FP, 2);
    if (!dx && !dy) {
      dx = ((a.id * 7 + b.id * 13) % 17) - 8 || 1;
      dy = ((a.id * 11 + b.id * 5) % 17) - 8;
    }
    d = isqrt(dx * dx + dy * dy);
  }
  // A burrowed Créature, a god summoning or rising a level, is not pushed (équilibreur 24/11); nor a god by a flyer,
  // which goes round it (05/12: a Dirigeable flew through Apollon). A mixed pair (one flying, one not) is always one
  // with a god on the ground: separate pairs no other.
  // Nor a god or an uprooted building by a foe, however many push it in a melee (point 355); two of them against each
  // other push as any pair.
  // A unit is all but never pushed (équilibreur 14/12, Q16, point 367): never by a foe walking into it, a god included,
  // nor by an ally walking, which goes round it, unless it bars that walk outright (found so, separate).
  const over = aloft(a) !== aloft(b);
  const foes = atOdds(this, a, b);
  const ground = !aloft(a) && !aloft(b);
  // Two foes standing, touching: neither is moved for the other, whoever presses behind (Adrien 25/12: « complètement
  // inamovibles pour les ennemis »; split in half before, a Sphinx in stone or a soldier strolled before Créatures).
  if (foes && ground && !walks(a) && !walks(b) && !embedded(a, b, overlap)) return;
  // An inert unit (Bac à sable) is pushed only by another one, placed on the same spot.
  const [ia, ib] = [this.inert(a), this.inert(b)];
  const fa = (ia && !ib) || fixedInPlace(a) || (over && !aloft(a)) || stands(this, a, b, foes);
  const fb = (ib && !ia) || fixedInPlace(b) || (over && !aloft(b)) || stands(this, b, a, foes);
  if (fa && fb) return;
  const met = !foes && ground && !fa && !fb && walks(a) && walks(b) ? headOn(this, a, b) : 0;
  const pa = fa || met > 0 ? 0 : fb || met < 0 ? overlap : a.order && !b.order ? 0 : !a.order && b.order ? overlap : idiv(overlap, 2);
  const pb = overlap - pa;
  // Against a body that is not pushed, a walker heading into it is turned along it as well as sent back: straight back
  // alone, one heading at its middle stood there for good (an Esprit behind Gaïa summoning, 05/12).
  const [ax, ay] = fb ? this.roundBody(a, b, -dx, -dy, d, pa) : [0, 0];
  const [bx, by] = fa ? this.roundBody(b, a, dx, dy, d, pb) : [0, 0];
  if (met) note(passing, met > 0 ? a : b, met > 0 ? b : a);
  const [ax0, ay0, bx0, by0] = [a.x, a.y, b.x, b.y];
  // (a rooted Baliste, a socle evolving, not even kept off a cliff's foot by the shove: they move not at all till they may)
  if (!a.rooted && !evolves(a)) this.shove(a, b, a.x - idiv(dx * pa, d), a.y - idiv(dy * pa, d), ax, ay, fb);
  if (!b.rooted && !evolves(b)) this.shove(b, a, b.x + idiv(dx * pb, d), b.y + idiv(dy * pb, d), bx, by, fa);
  if (fb && walks(a)) note(pressed, a, b);
  if (fa && walks(b)) note(pressed, b, a);
  // (not a unit before a god walking on: he presses it aside as before)
  if (foes && ground && !embedded(a, b, overlap)) {
    if (walks(a) && (!massive(b) || massive(a))) repel(a, ax0, ay0);
    if (walks(b) && (!massive(a) || massive(b))) repel(b, bx0, by0);
  }
}

/** Ticks a walker gives way for, from the last touch of the ally it met. */
const GIVE = 30;
/**
 * Which of two allies walking gives way: the second (1), the first (-1), neither (0). Two that meet head-on where there
 * is no room for both (a passage one tile wide), one held a second (the other may creep on by the rounding), pressed
 * there for good (point 759): the younger stands and is pushed back, and those that press on behind it with it, till the
 * other is past. None goes through another.
 */
function headOn(w: World, a: Entity, b: Entity): number {
  const now = w.tick;
  const [ga, gb] = [a.giveWay > now, b.giveWay > now];
  if (ga && gb) return 0;
  if (!ga && !gb && a.barredUntil <= now && b.barredUntil <= now) return 0;
  const [ax, ay, bx, by] = [a.path[0] - a.x, a.path[1] - a.y, b.path[0] - b.x, b.path[1] - b.y];
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  // Bound past the other, its next waypoint beyond it: two that press to one waypoint from either side of it (a crowd
  // at a corner) do not meet, they go the same way.
  const d2 = dx * dx + dy * dy;
  const [ia, ib] = [ax * dx + ay * dy > d2, -(bx * dx + by * dy) > d2];
  // Their ways 60° apart at most (1), 120° at least (-1).
  const [dot, len] = [2 * (ax * bx + ay * by), dist(0, 0, ax, ay) * dist(0, 0, bx, by)];
  const same = dot > len ? 1 : dot < -len ? -1 : 0;
  // No room past `o` on either side of it.
  const shut = (m: Entity, o: Entity, x: number, y: number) => [1, -1].every((side) => w.flank(m, o, side, x, y, dist(0, 0, x, y) || 1) > ROOM);
  if (!ga && !gb) {
    // Elsewhere the two go round, as ever; nor two of a group, their goals nearer each other than they are to them, whose
    // slots cross.
    if (!ia || !ib || same >= 0) return 0;
    const [p, q] = [a.goal!, b.goal!];
    if (dist(p.x, p.y, q.x, q.y) < Math.max(dist(a.x, a.y, p.x, p.y), dist(b.x, b.y, q.x, q.y)) || !shut(a, b, ax, ay)) return 0;
    const last = a.id > b.id ? a : b;
    last.giveWay = now + GIVE;
    return last === a ? -1 : 1;
  }
  const [giver, other, into] = ga ? [a, b, ib] : [b, a, ia];
  // Behind it, bound the same way: it gives way with it.
  if (into && same > 0 && (other.barredUntil > now || (ga ? shut(b, a, bx, by) : shut(a, b, ax, ay)))) {
    other.giveWay = giver.giveWay;
    return 0;
  }
  if (into && same < 0) giver.giveWay = now + GIVE;
  return ga ? -1 : 1;
}

/**
 * Sends `m` to (qx, qy), out of `body`, turned along it by (sx, sy). That side shut (the step refused by a building or
 * a cliff, or no headway along it, or less far out), the other side from then on (Entity.side), and this tick back and that other way, else back
 * alone: refused in full, the walker was not sent back at all and went through the god (Fable review of 48bfe7b0).
 */
export function shove(this: World, m: Entity, body: Entity, qx: number, qy: number, sx: number, sy: number, held = false): void {
  const [x0, y0] = [m.x, m.y];
  const went = this.tryMove(m, qx + sx, qy + sy);
  // Sent back from a body that is not pushed, by a cliff's foot: the part of the way back the ground leaves (else it
  // walked on through it, between two held in a narrow way, point 367).
  if (!sx && !sy) {
    if (!went && held) this.slide(m, qx, qy);
    return;
  }
  // Along it, and as far out of the body as back alone would have sent it (a cliff's foot gave some of it back).
  if (went && (m.x - x0) * sx + (m.y - y0) * sy > 0 && dist(m.x, m.y, body.x, body.y) >= dist(qx, qy, body.x, body.y)) return;
  // No room on the other side: on along this one, as near the body as the ground holds it, never with its middle in
  // the body's.
  if (squeezing.has(m)) {
    if (went && dist(m.x, m.y, body.x, body.y) >= body.radius) return;
    [m.x, m.y] = [x0, y0];
    this.tryMove(m, qx, qy);
    return;
  }
  // The other side found shut too, a few ticks after (both sides in turn): no way past it there, a way round it sought
  // (separate, detour); none past an ally, it bars the walk outright (point 367).
  if (m.sideStall <= STALL - GRACE) aimed.set(m, body);
  m.side = -m.side;
  m.sideStall = -GRACE;
  // From where it was (held along the side by a cliff's foot, the step it took gave back some of the way out): back
  // and the other way, else back alone, else as far back as the ground leaves.
  [m.x, m.y] = [x0, y0];
  if (!this.tryMove(m, qx - sx, qy - sy) && !this.tryMove(m, qx, qy)) this.slide(m, qx, qy);
}

/** Room enough round a body (roundBody): a spot beside it the ground moves by no more than this. */
const ROOM = FP / 4;
/** No room at all beside a body (flank): off the map, on another level, or a building there. */
const NO_ROOM = Number.MAX_SAFE_INTEGER;
/** flank's spots, in 1/1024: abreast of the body, then cos 30° across and sin 30° along the heading, ahead and behind. */
const ARC: [number, number][] = [
  [1024, 0],
  [887, 512],
  [887, -512],
];
/**
 * How far short of room `m` is beside `body` on side `s` of its heading (hx, hy) of length `hd`, where it goes round
 * it: the spot touching the body there moved that far by the cliffs (keepOff), or no room at all (NO_ROOM) off the map,
 * on another level or under a building. None for a flyer or a climber.
 */
export function flank(this: World, m: Entity, body: Entity, s: number, hx: number, hy: number, hd: number): number {
  if (soars(m) || climbs(m)) return 0;
  const reach = body.radius + m.radius;
  const g = this.grid;
  // On a tile's edge, the level of the tiles it touches if they share one (Fable review: floor's tile turned with the map).
  const levels = [...new Set(standsOn(m.x, m.y).filter(([x, y]) => g.inside(x, y)).map(([x, y]) => g.evenLevel(x, y)))];
  const level = levels.length === 1 ? levels[0] : -1;
  let worst = 0;
  // Abreast of the body, and 30° before and behind that (one spot alone fell beside a building's corner it then met).
  for (const [a, b] of ARC) {
    const px = body.x + idiv((a * s * hy + b * hx) * reach, hd * 1024);
    const py = body.y + idiv((b * hy - a * s * hx) * reach, hd * 1024);
    // On a tile's edge, the worse of the tiles either side (keepOff leaves a point on one where they disagree, and which
    // one it was read in turned with the map).
    for (const qx of px % FP === 0 ? [px - 1, px + 1] : [px])
      for (const qy of py % FP === 0 ? [py - 1, py + 1] : [py]) {
        const [tx, ty] = [tileOf(qx), tileOf(qy)];
        if (!g.inside(tx, ty) || !g.stands(tx, ty)) return NO_ROOM;
        // Two flat tiles of different levels (a cliff between); a ramp's tiles each have their own, and lead on.
        const there = g.evenLevel(tx, ty);
        if (there >= 0 && level >= 0 && there !== level) return NO_ROOM;
        // Across a cliff from the body (beside a ramp, the ground at its side): no way on round it there.
        if (!g.lineWalkable(body.x, body.y, qx, qy)) return NO_ROOM;
        const [kx, ky] = g.keepOff(qx, qy, m.radius);
        worst = Math.max(worst, dist(kx, ky, qx, qy));
      }
  }
  return worst;
}

/**
 * Plans `e`'s way again with the tiles `body` (not pushed) leaves no room on counted shut: the way, found tile by tile,
 * knows no bodies, and one through a gap a god summoning plugs (Thor between the Branche and the Asgaard, replay of
 * 11/12) held an Esprit sent into a Puits divin going round him for 1 000 ticks. Its lines, ways lent and regions kept apart
 * from the grid's own; no way round, or one longer than its own by more than `extra`, the one it had (false).
 */
export function detour(this: World, e: Entity, body: Entity, extra = Infinity): boolean {
  const g = this.grid;
  const w = g.width;
  const own = startTiles(g, e);
  const tiles: number[] = [];
  // With the others not pushed by it beside that one (two or three held across a narrow way, point 367): a way between
  // them is none. Not one its goal lies against, nor one out of the pushes (gathering, fallen, stranded): Fable review.
  const near = body.radius + 2 * FP + e.radius;
  const bodies = [body];
  for (const u of this.entities.values())
    if (u !== body && u !== e && u.def.kind === 'unit' && u.hp > 0 && !u.inside && !soars(u) && u.order?.kind !== 'gather' && !this.fallen.has(u.id) && !this.stranded.has(u.id) && dist(u.x, u.y, body.x, body.y) <= near + u.radius && dist(e.goal!.x, e.goal!.y, u.x, u.y) > u.radius + e.radius && (fixedInPlace(u) || stands(this, u, e, atOdds(this, u, e)))) bodies.push(u);
  for (const b of bodies) {
    const reach = b.radius + e.radius;
    for (let ty = tileOf(b.y - reach); ty <= tileOf(b.y + reach); ty++)
      for (let tx = tileOf(b.x - reach); tx <= tileOf(b.x + reach); tx++)
        if (g.inside(tx, ty) && !own.includes(ty * w + tx) && !tiles.includes(ty * w + tx) && covers(g, e, b, tx, ty, reach, FP / 8)) tiles.push(ty * w + tx);
  }
  const [goal, path, wn, wayAt, blocked] = [e.goal!, e.path, e.wn, e.wayAt, e.blockedTicks];
  // Where its way ended: short of a goal no way reaches (a building's middle), as near as one leads (point 759: Isis bound
  // for a headquarters never took the way round Odin summoning).
  const [ox, oy] = path.length && !atOdds(this, e, body) ? path.slice(-2) : [goal.x, goal.y];
  // The ways lent and regions kept set aside, not wiped (Fable review), and the lines apart.
  const [searched, regions, unreached] = [this.searched, this.regions, this.unreached];
  [this.searched, this.regions, this.unreached] = [[], [], []];
  for (const t of tiles) g.blocked[t]++;
  try {
    // The bodies counted shut leave its goal a few tiles of its own: no way there, known without the search, which went
    // over the whole map to find none (10 000 tiles, 11 ms). Counted as a search all the same (planIn).
    const ends = [...standsOn(goal.x, goal.y), ...standsOn(ox, oy)].filter(([x, y]) => g.inside(x, y));
    if (g.enclosed(own, ends.map(([x, y]) => y * w + x), POCKET)) {
      g.spared();
      return false;
    }
    g.apart(() => this.plan(e, goal.x, goal.y));
  } finally {
    for (const t of tiles) g.blocked[t]--;
    [this.searched, this.regions, this.unreached] = [searched, regions, unreached];
  }
  const n = e.path.length;
  // No way round: as it was. A way round: its progress counted afresh (follow).
  if (n < 2 || ((e.path[n - 2] !== goal.x || e.path[n - 1] !== goal.y) && (e.path[n - 2] !== ox || e.path[n - 1] !== oy)) || wayLeft(e, e.path) > wayLeft(e, path) + extra) {
    [e.path, e.wn, e.wayAt, e.blockedTicks] = [path, wn, wayAt, blocked];
    return false;
  }
  [e.wn, e.still] = [-1, 0];
  return true;
}

/** How near `e` comes to one told to hold: as deep into it as one alone goes through with (separate). */
const touch = (e: Entity, b: Entity) => b.radius + e.radius - FP / 8;
/** No room for `e` between these two, both allies told to hold or both foes. */
const narrow = (w: World, e: Entity, b: Entity, c: Entity) => {
  const r = touch(e, b) + touch(e, c) + FP / 8;
  // (the box first: asked of every unit standing, for each walker turned along one)
  return Math.abs(b.x - c.x) < r && Math.abs(b.y - c.y) < r && dist(b.x, b.y, c.x, c.y) < r && atOdds(w, e, b) === atOdds(w, e, c);
};
/** Stopped by two foes standing with no room between them (Adrien 28/12, Q127 a) B): on a move, or since they made it drop one, the fight it then picks itself included. */
const stopped = (w: World, e: Entity) => {
  if (e.order?.kind === 'move') return true;
  const b = e.barrier ? w.entities.get(e.barrier) : undefined;
  return !!b && atOdds(w, e, b);
};
/** An ally told to hold, or a foe standing in sight of one these stop: an unseen one neither bars nor gives itself away. */
const blocks = (w: World, e: Entity, b: Entity) => (atOdds(w, e, b) ? stopped(w, e) && !walks(b) && w.hostile(e.owner, b.owner) && w.sees(e.owner, b) : holds(b));
/** One that bars `e`'s order: an ally told to hold, or one of two foes in `posts` with no room between them (one alone, a crowd squeezes by). */
const bars = (w: World, e: Entity, b: Entity, posts: Entity[]) => blocks(w, e, b) && (!atOdds(w, e, b) || posts.some((c) => c !== b && narrow(w, e, b, c) && blocks(w, e, c)));
/** Those of `holders` that stop it, near enough to `e` going from (px, py) to (qx, qy) to stand on either side of its way. */
const beside = (w: World, e: Entity, holders: Entity[], px: number, py: number, qx: number, qy: number): Entity[] => {
  const by: Entity[] = [];
  const [mx, my] = [Math.abs(qx - px), Math.abs(qy - py)];
  for (const b of holders) {
    const r = 2 * (b.radius + e.radius);
    if (Math.abs(b.x - px) < r + mx && Math.abs(b.y - py) < r + my && blocks(w, e, b)) by.push(b);
  }
  return by;
};

/**
 * The two allies told to hold, or foes standing (`blocks`), that `e`, going from (px, py) to (qx, qy) (this tick's move), goes between with no room
 * there for it, or through (Adrien 28/12, Q121 A): over the line from one's middle to the other's, or on past its end
 * nearer than it touches.
 */
const between = (w: World, e: Entity, holders: Entity[], px = e.px, py = e.py, qx = e.x, qy = e.y): [Entity, Entity] | undefined => {
  const [mx, my] = [qx - px, qy - py];
  if (!mx && !my) return undefined;
  const by = beside(w, e, holders, px, py, qx, qy);
  for (const [k, b] of by.entries())
    for (const c of by.slice(k + 1)) {
      if (!narrow(w, e, b, c)) continue;
      const [lx, ly] = [c.x - b.x, c.y - b.y];
      const from = lx * (py - b.y) - ly * (px - b.x);
      const to = lx * (qy - b.y) - ly * (qx - b.x);
      if (!from || Math.sign(from) === Math.sign(to)) continue;
      const [x, y] = [px + idiv(mx * from, from - to), py + idiv(my * from, from - to)];
      // (past the end of two foes, one brushing by is going round them: only into the body; a column jammed there for good)
      const past = (h: Entity) => dist(x, y, h.x, h.y) < (atOdds(w, e, h) ? h.radius + e.radius - Math.min(h.radius, e.radius) : touch(e, h));
      if ((x - b.x) * (x - c.x) + (y - b.y) * (y - c.y) <= 0 || past(b) || past(c)) return [b, c];
    }
  return undefined;
};

/** The one that stops one of `waiting` (Entity.barrier) which `e` stands against, if any. */
const behind = (w: World, e: Entity, waiting: Entity[]): Entity | undefined => {
  const u = waiting.find((u) => u !== e && !w.hostile(e.owner, u.owner) && dist(e.x, e.y, u.x, u.y) < e.radius + u.radius + FP / 2);
  const b = u && w.entities.get(u.barrier);
  return b && blocks(w, e, b) ? b : undefined;
};


/** The one that bars its order (`bars`, `posts`: the units standing) that `e` stands against, the nearest one, if any. */
export function holderAt(this: World, e: Entity, posts: Entity[]): Entity | undefined {
  let best: Entity | undefined;
  let least = FP / 2;
  for (const b of this.entities.values()) {
    if (b === e || b.def.kind !== 'unit' || b.hp <= 0 || b.inside || soars(b) || walks(b)) continue;
    const gap = dist(e.x, e.y, b.x, b.y) - e.radius - b.radius;
    if (gap < least && bars(this, e, b, posts)) [best, least] = [b, gap];
  }
  return best;
}

/**
 * A way for `e`, held by `body`, past every ally told to hold its position, whose tiles count as shut for good, and with
 * a foe for `body` past those of `posts` that bar it too (Adrien 28/12, Q127 a) B): taken if there is one. False when its order has no way left to be carried out: nowhere nearer to stand than here.
 */
export function pastHolders(this: World, e: Entity, body: Entity, posts: Entity[], back?: [number, number], spare = FP / 8): boolean {
  const g = this.grid;
  const o = e.order!;
  const t = 'target' in o && o.target ? this.entities.get(o.target) : undefined;
  // What it must stand beside (a building, a site), else the point it goes to, from as far as it acts.
  const range = o.kind === 'attack' ? toFp(this.aimsWith(e)?.range ?? 0) : o.kind === 'cast' ? toFp(spell(o.ability, e.lvl).range ?? 0) : 0;
  const rect = t?.def.kind === 'building' && range < FP ? { tx: t.tx, ty: t.ty, size: (t.def as BuildingDef).size, depth: depthOf(t.def as BuildingDef) } : o.kind === 'build' ? { tx: o.tx, ty: o.ty, size: (DEFS[o.type] as BuildingDef).size, depth: (DEFS[o.type] as BuildingDef).size } : undefined;
  const goal = e.goal!;
  const touch = e.radius + body.radius;
  // A walk onto the holder's own spot ends against it, as in the open (a patrol turns round).
  if (!t && !rect && !range && dist(goal.x, goal.y, body.x, body.y) <= touch) {
    e.path = [];
    return true;
  }
  // To a building, planned from a tile back from the body: from its own, half under it, the way found led on through the
  // body. Not to a point: smoothed from further back, the way led some to press for good between two of them.
  const [x0, y0] = [e.x, e.y];
  const d = dist(x0, y0, body.x, body.y);
  const [bx, by] = d ? [x0 + idiv((x0 - body.x) * FP, d), y0 + idiv((y0 - body.y) * FP, d)] : [x0, y0];
  if (back) [e.x, e.y] = back;
  else if (rect && g.inside(tileOf(bx), tileOf(by)) && g.lineWalkable(x0, y0, bx, by)) [e.x, e.y] = [bx, by];
  const own = startTiles(g, e);
  const shut = new Set<number>();
  // A tile shut only by the little room the cliffs leave there: none of these first, then, no other way, the tight one.
  let tight = false;
  const foes = atOdds(this, e, body) ? posts.filter((b) => atOdds(this, e, b) && bars(this, e, b, posts)) : [];
  const held = [...this.entities.values()].filter((b) => b.def.kind === 'unit' && b.hp > 0 && !b.inside && !soars(b) && holds(b));
  for (const b of [...held.filter((b) => b !== e && !this.hostile(e.owner, b.owner)), ...foes]) {
    const reach = b.radius + e.radius;
    if (!t && !rect && dist(goal.x, goal.y, b.x, b.y) <= reach) continue;
    for (let y = tileOf(b.y - reach); y <= tileOf(b.y + reach); y++)
      for (let x = tileOf(b.x - reach); x <= tileOf(b.x + reach); x++)
        if (g.inside(x, y) && (rect || !own.includes(y * g.width + x)) && covers(g, e, b, x, y, reach, spare)) {
          shut.add(y * g.width + x);
          tight ||= spare < FP / 4 && !covers(g, e, b, x, y, reach, FP / 4);
        }
  }
  const old = [e.goal, e.path, e.wn, e.wayAt, e.blockedTicks] as const;
  const holders = foes.length ? [...held.filter((b) => !atOdds(this, e, b)), ...foes] : held;
  // A crowd: no way found for one of them, none for the next from beside it to a point beside the first's, the same
  // ones holding on the same ground: known without the search.
  const point = !t && !rect && !range && !back && !climbs(e) && holders.some((c) => c !== body && narrow(this, e, body, c));
  const stood = holders.reduce((h, b) => (Math.imul(h, 31) + b.id * 7 + b.x * 3 + b.y) | 0, g.changes);
  if (this.noWay.stood !== stood) this.noWay = { stood, from: [] };
  const open = (ax: number, ay: number, bx: number, by: number) => g.lineWalkable(ax, ay, bx, by) && !between(this, e, holders, ax, ay, bx, by);
  if (point && this.noWay.from.some((f) => f.owner === e.owner && f.radius <= e.radius && open(x0, y0, f.x, f.y) && open(goal.x, goal.y, f.gx, f.gy))) return false;
  const kept = [this.searched, this.regions, this.unreached, this.shut, this.shutAt] as const;
  [this.searched, this.regions, this.unreached, this.shut, this.shutAt] = [[], [], [], new Map(), this.tick];
  for (const i of shut) g.blocked[i]++;
  const [ox, oy] = old[1].length ? old[1].slice(-2) : [goal.x, goal.y];
  // To a point these shut in, with every tile round it (a way ending beside it will do, below): known without the search,
  // which went over the whole map to find none (18 ms on 256 tiles), as detour.
  const round = (x: number, y: number) => [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => [tileOf(x) + dx, tileOf(y) + dy])).flatMap(([x, y]) => (g.inside(x, y) ? [y * g.width + x] : []));
  const lost = !t && !rect && !range && !climbs(e) && g.enclosed(own, [...new Set([...round(goal.x, goal.y), ...round(ox, oy)])], POCKET);
  try {
    if (lost) g.spared();
    else g.apart(() => {
      if (rect) this.doorstep(e, rect.tx, rect.ty, rect.size, rect.depth, Math.max(rect.tx * FP, Math.min(e.x, (rect.tx + rect.size) * FP)), Math.max(rect.ty * FP, Math.min(e.y, (rect.ty + rect.depth) * FP)));
      else this.plan(e, goal.x, goal.y);
    });
  } finally {
    for (const i of shut) g.blocked[i]--;
    [this.searched, this.regions, this.unreached, this.shut, this.shutAt] = kept;
    [e.x, e.y] = [x0, y0];
  }
  const n = e.path.length;
  const [ex, ey] = n ? [e.path[n - 2], e.path[n - 1]] : [e.x, e.y];
  // Where it was going, or as near as it needs; a way that falls short is none (no door: doorstep leaves it no path).
  const near = t || range ? range + e.radius + (t?.def.kind === 'building' ? halfOf(t.def as BuildingDef) * FP : (t?.radius ?? 0)) + FP : 0;
  const there = lost ? false : rect ? n > 0 : dist(ex, ey, goal.x, goal.y) <= near || dist(ex, ey, ox, oy) <= FP;
  // Wedged between two of them, its own tile leads out on their far side too: planned again from a tile back.
  let gap: [Entity, Entity] | undefined;
  if (there && !back) for (let i = 0; i < n && !gap; i += 2) gap = between(this, e, holders, i ? e.path[i - 2] : x0, i ? e.path[i - 1] : y0, e.path[i], e.path[i + 1]);
  if (gap) {
    const [b, c] = gap;
    const [lx, ly] = [c.x - b.x, c.y - b.y];
    const l = (isqrt(lx * lx + ly * ly) || 1) * (lx * (y0 - b.y) - ly * (x0 - b.x) < 0 ? -1 : 1);
    const [qx, qy] = [x0 - idiv(ly * FP, l), y0 + idiv(lx * FP, l)];
    [e.goal, e.path, e.wn, e.wayAt, e.blockedTicks] = old;
    if (g.inside(tileOf(qx), tileOf(qy)) && g.lineWalkable(x0, y0, qx, qy) && this.pastHolders(e, body, posts, [qx, qy], spare)) return true;
  }
  if (there && !gap && dist(ex, ey, e.x, e.y) > (rect ? 0 : FP)) {
    [e.wn, e.still] = [-1, 0];
    return true;
  }
  [e.goal, e.path, e.wn, e.wayAt, e.blockedTicks] = old;
  if (tight) return this.pastHolders(e, body, posts, back, FP / 4);
  if (point) this.noWay.from.push({ owner: e.owner, radius: e.radius, x: x0, y: y0, gx: goal.x, gy: goal.y });
  return false;
}

/**
 * The sideways part of `push` for a walker `m` sent back from `body`, which is not pushed, along (rx, ry) of length `d`
 * (from the body to m): along the body, on the side its way goes, of two as good its left (unchanged by a turn of the
 * map), and on that side till its goal changes or the side is found shut (Entity.side, shove). None when it is not
 * heading into the body, or when its goal lies against the body (it is where it was going).
 */
export function roundBody(this: World, m: Entity, body: Entity, rx: number, ry: number, d: number, push: number): [number, number] {
  // On the body's very middle, (rx, ry) is the line from the map's middle (pushApart), not toward the walker.
  if (!m.goal || push <= 0 || (m.x === body.x && m.y === body.y)) return [0, 0];
  // A waypoint on the way within touch of the body is one no step reaches while it stands there: on to the next, in
  // sight (Fable review: else at a wall, a corner's waypoint dropped). An
  // Esprit sent into a Puits divin round Thor summoning on its way's corner went round him for 1 000 ticks, its order
  // (not a walk) never planned again (replay of 11/12).
  while (m.path.length > 2 && dist(m.path[0], m.path[1], body.x, body.y) < m.radius + body.radius && this.grid.lineWalkable(m.x, m.y, m.path[2], m.path[3])) m.path.splice(0, 2);
  // One the next is not in sight from: planned round the body (separate, detour), it never stalls there going round.
  if (m.path.length > 2 && dist(m.path[0], m.path[1], body.x, body.y) < m.radius + body.radius) aimed.set(m, body);
  const [wx, wy] = m.path.length ? [m.path[0], m.path[1]] : [m.goal.x, m.goal.y];
  const [hx, hy] = [wx - m.x, wy - m.y];
  if (hx * rx + hy * ry >= 0) return [0, 0];
  // Its goal within touch of the body, on this side of it (or on its middle): it is there, a walk ends (sent onto a
  // god, a flyer pressed on him for good, its queued orders never begun: Fable review of a46e779a). On the far side,
  // round first.
  const [gx, gy] = [m.goal.x - body.x, m.goal.y - body.y];
  if (dist(m.goal.x, m.goal.y, body.x, body.y) <= m.radius + body.radius && gx * rx + gy * ry >= 0) {
    const o = m.order;
    if (o?.kind === 'move' || (o?.kind === 'attackMove' && !o.target)) m.path = [];
    // Bound there for a fight (a foe's side, a patient): an ally standing on the spot bars it outright, pushed aside a
    // while (point 367: a Légionnaire behind two striking a headquarters never struck it). Not one told to hold, which
    // never moves: the walker would push the other idle allies aside for nothing.
    else if (!fixedInPlace(body) && !holds(body) && !atOdds(this, m, body)) m.barredUntil = this.tick + BARRED;
    // By one told to hold, it is held there: another spot to do it from, or none (separate, pastHolders).
    else if (holds(body) && !atOdds(this, m, body)) rounded.set(m, body);
    return [0, 0];
  }
  const hd = isqrt(hx * hx + hy * hy) || 1;
  // Of its two ways round, chosen once at its first touch: the one its heading leans to, unless the ground leaves room
  // on the other side only (a god by a cliff: the walker went to the shut side, found it so, and a crowd behind it kept
  // it from coming back round, backlog 189); room on neither, the one with the most. Its heading from its goal when its
  // waypoint is all but reached (a spot beside the body from a heading of a few units is no spot).
  const [fx, fy] = hd < FP / 8 ? [m.goal.x - m.x, m.goal.y - m.y] : [hx, hy];
  const fd = isqrt(fx * fx + fy * fy) || 1;
  const room = (s: number) => this.flank(m, body, s, fx, fy, fd);
  // Chosen for this body: another met on the same walk (a second god by another cliff) is read afresh (Fable review of
  // 288e810d).
  if (m.round !== body.id) [m.side, m.squeeze, m.round] = [0, 0, body.id];
  if (!m.side) {
    const lean = -ry * hx + rx * hy < 0 ? -1 : 1;
    const [near, far] = [room(lean), room(-lean)];
    m.side = near <= ROOM || far >= near ? lean : -lean;
  }
  // One of two foes with no room between them: round it on the side away from the other, never back between the two. One
  // among several has no such side (a god walking on through a mob was sent backwards).
  const others = !aloft(m) && stopped(this, m) && atOdds(this, m, body) && blocks(this, m, body) ? standing.filter((c) => c !== body && narrow(this, m, body, c) && blocks(this, m, c)) : [];
  const c = others.length === 1 ? others[0] : undefined;
  // (the two abreast of its way: one behind the other along it, either side does)
  const abreast = !!c && Math.abs(hx * (c.y - body.y) - hy * (c.x - body.x)) > Math.abs(hx * (c.x - body.x) + hy * (c.y - body.y));
  // (over the line of the two already, on as it goes: past their end, that side turned over and sent it back for good)
  const over = (x: number, y: number) => (abreast ? Math.sign(x * (body.y - c.y) - y * (body.x - c.x)) : 0);
  const away = over(rx, ry) === over(hx, hy) ? 0 : over(rx, ry);
  if (away && m.side !== away) {
    // (that side just found shut, shove: no way past the two there, one round them sought or the order dropped, separate)
    if (m.sideStall < 0) aimed.set(m, body);
    [m.side, m.sideStall] = [away, Math.max(0, m.sideStall)];
  }
  // No room on the other side (or a little held on both): this one is the only way, on along it whatever the cliffs'
  // hold there, never turned to and fro at one spot (shove). Not where the cliffs hold it off by more than its radius,
  // nor on a side with a building or another level (no way, as ever).
  // Found so once, kept so while it goes round that body: the spots read from its heading, which turns as it goes round,
  // were not always the same, and turned it to and fro (Fable review of 9db9dab7).
  if (m.squeeze !== body.id) {
    const [here, there] = [room(m.side), room(-m.side)];
    if ((there > ROOM || (there > 2 && here > 2)) && here <= m.radius) m.squeeze = body.id;
  }
  if (m.squeeze === body.id) squeezing.add(m);
  rounded.set(m, body);
  // Sent the way its heading does not lean for want of room the other or out from between two foes (not by the crowd):
  // its own step along the body against that side undone too, else it walked back round as far as it was turned, pressed
  // at one spot for good (backlog 189).
  const against = idiv((-ry * hx + rx * hy) * m.side, d);
  // (between two foes, only once stopped there: one getting on is never sent backwards, Adrien 25/12)
  const more = against < 0 && ((away && m.sideStall > 0) || squeezing.has(m)) ? idiv(-against * m.speed, hd) : 0;
  return [idiv(-ry * m.side * (push + more), d), idiv(rx * m.side * (push + more), d)];
}
