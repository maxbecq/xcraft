import { CLIFF_FOOT, type GameMap, SUB, cornerLevels, cutCorner } from '../map';
import { FP, idiv, isqrt, tileOf } from './fixed';

/** Ground passability: cliffs from the map plus tiles blocked by buildings. */
export class Grid {
  readonly width: number;
  readonly height: number;
  /** Count of blockers per tile (buildings, resources). */
  readonly blocked: Uint8Array;
  /** How many times `blocked` changed (a building put or gone, an energy wall up or down): what was worked out from
   * the grid (a road found, a tile found open) holds while this stays the same. Counted where `blocked` is written. */
  changes = 0;
  private readonly corners: Int8Array;
  /** Tiles drawn with a diagonal cliff cut: walkable, but not buildable. The corner cut away + 1 (cutCorner), 0 for none. */
  private readonly cut: Uint8Array;
  /** Chasms, and the ground under the scenery's big stones (map.rocks): never walkable nor buildable. */
  private readonly chasm: Uint8Array;
  /** Tiles a parapet stands on (map.unbuilt): walkable, but not buildable. */
  private readonly unbuilt?: Uint8Array;
  /** The chasms alone: a cliff's foot goes on under a big stone (footOf). */
  private readonly pit?: Uint8Array;
  /**
   * Per tile, the sides a ground unit may cross on terrain alone (bits 1 N, 2 E, 4 S, 8 W): the neighbour is on the
   * map, not a chasm, and their shared edge's corners are level. The terrain never changes in a game, so canStep's
   * terrain test is worked out once here (it was half the cost of a long path's search); buildings stay checked live.
   */
  private readonly sides: Uint8Array;
  /**
   * Per tile, the eight steps (bit d: DX[d], DY[d]) that terrain alone allows (canStep through buildings): findPath
   * then only checks the tiles a step crosses for buildings, the very test canStep makes.
   */
  private readonly steps: Uint8Array;
  /**
   * Per tile, the sides at a cliff's foot (bits 1 N, 2 E, 4 S, 8 W: the ground beyond rises half a level or more) and
   * the corners under a plateau across the diagonal (bits 16 NW, 32 NE, 64 SE, 128 SW): see keepOff.
   */
  private readonly feet: Uint8Array;
  /**
   * Tiles with two opposite corners' feet (two plateaux touching them diagonally): 1 the north-east and south-west
   * ones, 2 the north-west and south-east ones, 3 all four. A body may stand in either half the two feet leave, but
   * none crosses between them (each holds it FOOT and at least 0.3 tile off, the corners 1.41 tile apart): a path or a
   * straight line leaves one by the half it came in by (Codex, 2026-11-30: a Serf's path went across, keepOff held it,
   * its order was given up three tiles short, at a tick that turned with the map). Not closed like `narrow`: stepping
   * in, standing, mining or building beside it as before.
   */
  private readonly pinch: Uint8Array;

  private anyPinch = false;

  /** The half of pinched tile `t` a step (dx, dy) out of it leaves by (see pinch): 0 or 1, -1 none. */
  private half(t: number, dx: number, dy: number): number {
    const p = this.pinch[t];
    if (p === 3) return -1;
    const v = p === 1 ? dx + dy : dx - dy;
    return v < 0 ? 0 : v > 0 ? 1 : -1;
  }

  /** A tile two plateaux touch diagonally (see pinch). */
  pinched(t: number): boolean {
    return this.pinch[t] !== 0;
  }
  /**
   * The same for a socle with the Patte ultramécanique (équilibreur 22/11), which climbs cliffs up or down like a
   * Colossus: any step onto a tile of the map that is not a chasm, whatever the levels.
   */
  private readonly climbs: Uint8Array;
  /**
   * The level each tile is seen at, worked out once: vision asks it for every tile it reveals. Its lowest corner
   * (level()), but a ramp's tiles below its top one at the ramp's foot: units on a ramp are seen from the ground below
   * it, only those at its very top not (Adrien 13/12, point 359).
   */
  readonly lowest: Int8Array;

  constructor(map: GameMap) {
    this.width = map.width;
    this.height = map.height;
    this.blocked = new Uint8Array(map.width * map.height);
    this.corners = new Int8Array(map.width * map.height * 4);
    this.cut = new Uint8Array(map.width * map.height);
    this.pit = map.chasm;
    this.unbuilt = map.unbuilt;
    this.chasm = map.rocks ? map.rocks.map((r, i) => r | (map.chasm?.[i] ?? 0)) : (map.chasm ?? new Uint8Array(map.width * map.height));
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        this.corners.set(cornerLevels(map, x, y), (y * map.width + x) * 4);
        this.cut[y * map.width + x] = cutCorner(map, x, y) + 1;
      }
    }
    this.lowest = new Int8Array(map.width * map.height);
    for (let i = 0; i < this.lowest.length; i++) this.lowest[i] = map.ramp[i] && map.rampStep[i] > 0 ? map.level[i] * SUB : Math.min(this.corners[i * 4], this.corners[i * 4 + 1], this.corners[i * 4 + 2], this.corners[i * 4 + 3]);
    this.feet = new Uint8Array(map.width * map.height);
    for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) this.feet[y * map.width + x] = this.footOf(x, y);
    this.pinch = new Uint8Array(map.width * map.height);
    for (let i = 0; i < this.pinch.length; i++) {
      const f = this.feet[i];
      this.pinch[i] = ((f & 160) === 160 ? 1 : 0) | ((f & 80) === 80 ? 2 : 0);
      if (this.pinch[i]) this.anyPinch = true;
    }
    this.sides = new Uint8Array(map.width * map.height);
    for (let y = 0; y < map.height; y++)
      for (let x = 0; x < map.width; x++)
        for (const [bit, dx, dy] of SIDES) if (this.terrainStep(x, y, x + dx, y + dy, true)) this.sides[y * map.width + x] |= bit;
    this.steps = new Uint8Array(map.width * map.height);
    for (let y = 0; y < map.height; y++)
      for (let x = 0; x < map.width; x++)
        for (let d = 0; d < 8; d++) if (this.canStep(x, y, x + DX[d], y + DY[d], true)) this.steps[y * map.width + x] |= 1 << d;
    this.climbs = new Uint8Array(map.width * map.height);
    for (let y = 0; y < map.height; y++)
      for (let x = 0; x < map.width; x++)
        for (let d = 0; d < 8; d++) if (this.climbStep(x, y, x + DX[d], y + DY[d], true)) this.climbs[y * map.width + x] |= 1 << d;
  }

  /** A climber's step (Patte ultramécanique): onto a tile of the map, no chasm, free (or `through`); a diagonal too
   * through its two sides, as canStep. */
  private climbStep(ax: number, ay: number, bx: number, by: number, through: boolean): boolean {
    const ok = (x: number, y: number) => this.inside(x, y) && this.chasm[y * this.width + x] === 0 && (through || this.blocked[y * this.width + x] === 0);
    if (!ok(bx, by) || Math.abs(bx - ax) > 1 || Math.abs(by - ay) > 1) return false;
    return ax === bx || ay === by || (ok(bx, ay) && ok(ax, by));
  }

  inside(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  open(x: number, y: number): boolean {
    return this.inside(x, y) && this.blocked[y * this.width + x] === 0 && this.chasm[y * this.width + x] === 0;
  }

  /** Open, and a ground unit's body fits there: not between two cliff feet (narrow), which no step enters. */
  stands(x: number, y: number): boolean {
    return this.open(x, y) && !this.narrow(x, y);
  }

  /** The cliff feet of a tile (see `feet`): sides and corners where the ground beyond stands higher. */
  private footOf(x: number, y: number): number {
    if (!this.inside(x, y) || this.pit?.[y * this.width + x] || this.cut[y * this.width + x]) return 0;
    const c = this.corners;
    const at = (tx: number, ty: number, k: number) => c[(ty * this.width + tx) * 4 + k];
    const beyond = (tx: number, ty: number) => this.inside(tx, ty) && !this.pit?.[ty * this.width + tx];
    // A diagonal cliff's cut corner is drawn as low ground, its wall without a band: no foot beside it.
    const cutAt = (tx: number, ty: number, k: number) => this.cut[ty * this.width + tx] === k + 1;
    let f = 0;
    // A side: the two corners beyond it both as high or higher, half a level higher between them.
    for (const [bit, dx, dy, a1, a2, b1, b2] of FOOT_SIDES) {
      const [nx, ny] = [x + dx, y + dy];
      if (!beyond(nx, ny) || cutAt(nx, ny, b1) || cutAt(nx, ny, b2)) continue;
      const [p, q, u, v] = [at(x, y, a1), at(x, y, a2), at(nx, ny, b1), at(nx, ny, b2)];
      if (u >= p && v >= q && u + v - p - q >= SUB) f |= bit;
    }
    // A corner: the diagonal tile's corner there half a level higher than this tile's.
    for (const [bit, dx, dy, a, b] of FOOT_CORNERS) if (beyond(x + dx, y + dy) && !cutAt(x + dx, y + dy, b) && 2 * (at(x + dx, y + dy, b) - at(x, y, a)) >= SUB) f |= bit;
    return f;
  }

  /** A tile between two cliff feet facing each other: no ground unit's body fits there, so no path goes through it. */
  private narrow(x: number, y: number): boolean {
    const f = this.inside(x, y) ? this.feet[y * this.width + x] : 0;
    return (f & 5) === 5 || (f & 10) === 10;
  }

  /**
   * A body of radius `r` (fixed point) at (x, y), moved inside its own tile so it stays clear of the cliffs: at a cliff's
   * foot it keeps out of the band CLIFF_FOOT wide where the rock's slope is drawn (équilibreur 22/11, units sunk in the
   * cliffs), and off any other side no ground unit crosses (a cliff's top, a chasm, the map's edge) and a plateau's
   * corner across the diagonal; on a diagonal cliff's tile and beside it, off its cut corner (offCut). Only the centre
   * is tested against the terrain when moving. `r` counts up to just under half a tile (gods included), so a pass three
   * tiles wide stays open to every unit. Buildings are not counted.
   * Returns the same array at every call (it runs at every step of every unit): read it before calling again.
   */
  keepOff(x: number, y: number, r: number): [number, number] {
    if (x % FP !== 0 && y % FP !== 0) return this.keep(x, y, r);
    // On a tile's edge (a building of even size turned into a unit stands on a corner): the point is of no tile more
    // than another, and taking the one after it (floor) kept a scene and its mirror off different cliffs. As a point
    // a unit inside each tile it touches: the one moved least; none, where two are moved as little to different
    // places.
    const [ox, oy] = [x, y];
    let best = -1;
    let tie = false;
    let [bx, by] = [x, y];
    for (const qx of x % FP === 0 ? [x - 1, x + 1] : [x]) {
      for (const qy of y % FP === 0 ? [y - 1, y + 1] : [y]) {
        const [kx, ky] = this.keep(qx, qy, r);
        const d = (kx - ox) * (kx - ox) + (ky - oy) * (ky - oy);
        if (best < 0 || d < best) [best, tie, bx, by] = [d, false, kx, ky];
        else if (d === best && (kx !== bx || ky !== by)) tie = true;
      }
    }
    const out = this.kept;
    // Moved by the one unit into a tile only: where it was.
    [out[0], out[1]] = tie || best <= 2 ? [ox, oy] : [bx, by];
    return out;
  }

  private keep(x: number, y: number, r: number, again = false): [number, number] {
    const out = this.kept;
    out[0] = x;
    out[1] = y;
    const tx = tileOf(x);
    const ty = tileOf(y);
    if (r <= 0 || !this.inside(tx, ty)) return out;
    const c = Math.min(r, KEEP_OFF);
    const i = ty * this.width + tx;
    const x0 = tx * FP;
    const y0 = ty * FP;
    if (this.cut[i]) {
      this.offCut(tx, ty, c, x0, y0);
      return out;
    }
    const s = this.sides[i];
    const f = this.feet[i];
    // Open ground (most tiles): every side and diagonal step free, no foot, so nothing to keep off.
    if (s === 15 && f === 0 && this.steps[i] === 255) return out;
    const oN = f & 1 ? FOOT + c : s & 1 ? 0 : c;
    const oE = f & 2 ? FOOT + c : s & 2 ? 0 : c;
    const oS = f & 4 ? FOOT + c : s & 4 ? 0 : c;
    const oW = f & 8 ? FOOT + c : s & 8 ? 0 : c;
    // What a foot across the tile leaves off its low or high side along x at height `v` (feet of the side and of its
    // two corners): the rule of `axis`, at a corner too. A drop's side or corner facing it holds the body off no more
    // than that: it overhangs the drop, the rock is not walked into. Held off both, no body went in or out of a passage
    // one tile wide between a drop and a plateau, which the path takes (point 759).
    const reach = FOOT + c;
    const room = (side: number, k: number, l: number, v: number): number => {
      // (a tile between two feet, no path's: as it was)
      if ((f & 5) === 5 || (f & 10) === 10) return FP;
      let least = f & side ? FP - reach : FP;
      if (f & (16 << k) && v < reach) least = Math.min(least, FP - 1 - isqrt(reach * reach - v * v));
      if (f & (16 << l) && FP - v < reach) least = Math.min(least, FP - 1 - isqrt(reach * reach - (FP - v) * (FP - v)));
      return Math.max(0, least);
    };
    const [fN, fE, fS, fW] = [(f & 1) !== 0, (f & 2) !== 0, (f & 4) !== 0, (f & 8) !== 0];
    // Along x with the point's y, along y with its x: of the same point both, so the turned map gives the turned point.
    const alongX = (v: number, at: number): number => (f < 16 ? axis(v, x0, oW, oE, fW, fE) : axis(v, x0, fW ? oW : Math.min(oW, room(2, 1, 2, at - y0)), fE ? oE : Math.min(oE, room(8, 0, 3, at - y0)), fW, fE));
    const alongY = (v: number, at: number): number => (f < 16 ? axis(v, y0, oN, oS, fN, fS) : axis(v, y0, fN ? oN : Math.min(oN, room(4, 3, 2, at - x0)), fS ? oS : Math.min(oS, room(1, 0, 1, at - x0)), fN, fS));
    // How far corner k holds the body at (x, y).
    const off = (k: number): number => {
      const m = this.corner(i, k, c);
      if (!m || !f || f & (16 << k)) return m;
      return Math.min(m, CORNERS[k][0] < 0 ? room(2, 1, 2, y - y0) : room(8, 0, 3, y - y0), CORNERS[k][1] < 0 ? room(4, 3, 2, x - x0) : room(1, 0, 1, x - x0));
    };
    // Each limit in turn, again until none moves the point: one may bring it back within another's reach, and such a
    // point given as a waypoint was one no step reached, its order never done (Codex, 2026-11-26). A point already
    // where it may stand takes one round; where a tile leaves no room at all, the last round stands.
    for (let round = 0; round < ROUNDS; round++) {
      const px = x;
      const py = y;
      // Beside a diagonal cliff's tile, on its plateau's side: off the same diagonal, so the limit runs on from one
      // tile into the next and a body entering the cut tile is already where it may stand (no leap at its edge).
      out[0] = x;
      out[1] = y;
      for (let d = 0; d < 4; d++) {
        const nx = tx + DX[d];
        const ny = ty + DY[d];
        const k = this.inside(nx, ny) ? this.cut[ny * this.width + nx] : 0;
        if (k && (DX[d] !== 0 ? CORNERS[k - 1][0] === DX[d] : CORNERS[k - 1][1] === DY[d])) this.offCut(nx, ny, c, x0, y0);
      }
      x = alongX(out[0], out[1]);
      y = alongY(out[1], out[0]);
      // Corners, once off the sides: under a plateau (its foot's band), or a plateau's corner across the diagonal
      // (both own sides open, the diagonal step not): pushed straight away from it, then kept off the sides again. The
      // one reached deepest first, not in the corners' fixed order: two pushes do not commute, and the map turned
      // round must give the turned point (a scene and its mirror).
      let pushes: [number, number, number, number][] | null = null;
      for (let k = 0; k < 4; k++) {
        const m = off(k);
        if (!m) continue;
        const cx = CORNERS[k][0] < 0 ? x0 : x0 + FP;
        const cy = CORNERS[k][1] < 0 ? y0 : y0 + FP;
        const d = isqrt((x - cx) * (x - cx) + (y - cy) * (y - cy));
        if (d < m) (pushes ??= []).push([m - d, k, cx, cy]);
      }
      if (pushes) {
        pushes.sort((p, q) => q[0] - p[0] || p[1] - q[1]);
        // As deep, together: each from the same point, the moves added (Codex, 2026-11-30: the corners' order settled
        // two pushes alike, and a body between two opposite corners was sent to one with the turn).
        for (let a = 0; a < pushes.length; ) {
          let b = a + 1;
          while (b < pushes.length && pushes[b][0] === pushes[a][0]) b++;
          let [mx, my] = [0, 0];
          for (const [, k, cx, cy] of pushes.slice(a, b)) {
            const m = off(k);
            const d = isqrt((x - cx) * (x - cx) + (y - cy) * (y - cy));
            if (d >= m) continue;
            const [px, py] = d === 0 ? [cx - CORNERS[k][0] * m, cy - CORNERS[k][1] * m] : [cx + idiv((x - cx) * m, d), cy + idiv((y - cy) * m, d)];
            [mx, my] = [mx + px - x, my + py - y];
          }
          [x, y] = [x + mx, y + my];
          a = b;
        }
        [x, y] = [alongX(x, y), alongY(y, x)];
        // A side holds the point within a corner's reach still (pushed straight away from the corner, the side
        // brings it back): along that side then, as far as the corner asks, where the tile has the room.
        for (const [, k, cx, cy] of pushes) {
          // (A unit or two short is the division's rounding: left as it is.)
          const m = off(k);
          if (isqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)) >= m - 2) continue;
          const sx = cx - CORNERS[k][0] * (isqrt(Math.max(0, m * m - (y - cy) * (y - cy))) + 1);
          const sy = cy - CORNERS[k][1] * (isqrt(Math.max(0, m * m - (x - cx) * (x - cx))) + 1);
          const okX = alongX(sx, y) === sx;
          const okY = alongY(sy, x) === sy;
          if (okX && (!okY || Math.abs(sx - x) <= Math.abs(sy - y))) x = sx;
          else if (okY) y = sy;
        }
      }
      if (Math.abs(x - px) + Math.abs(y - py) <= 2) break;
      // Never settled (two corners handing the point to each other): from the tile's middle instead, which the
      // pushes take towards the tile's open part.
      if (round === ROUNDS - 1 && !again) return this.keep(x0 + FP / 2, y0 + FP / 2, r, true);
    }
    out[0] = x;
    out[1] = y;
    return out;
  }

  /** How far keepOff holds a body of clearance `c` from corner `k` of tile `i` (see keepOff), 0 if not at all. */
  private corner(i: number, k: number, c: number): number {
    const dx = CORNERS[k][0];
    const dy = CORNERS[k][1];
    if (this.feet[i] & (16 << k)) return FOOT + c;
    const s = this.sides[i];
    return !(s & (dx < 0 ? 8 : 2)) || !(s & (dy < 0 ? 1 : 4)) || this.steps[i] & (1 << DIR[(dy + 1) * 3 + dx + 1]) ? 0 : c;
  }
  private readonly kept: [number, number] = [0, 0];

  /**
   * keepOff's point (in `kept`, of the tile at x0, y0) kept `c` off the diagonal of the cut tile (tx, ty), on the
   * plateau's side. A diagonal cliff's cut corner is drawn as low ground, at the cliff's foot, though it is the
   * plateau's tile (the user, 2026-11-24: a unit walked down there and stood stuck, with no way on but back up): the
   * body keeps to the plateau's side, as off any cliff's top. Measured from the cut corner along each axis (a, b): the
   * diagonal is a + b = FP, and c off it is c * sqrt(2) more. Only beside the diagonal itself: past its ends, in the
   * tiles next to it, the corner's own push holds the body (keepOff), and the two limits meet.
   */
  private offCut(tx: number, ty: number, c: number, x0: number, y0: number): void {
    const out = this.kept;
    const dx = CORNERS[this.cut[ty * this.width + tx] - 1][0];
    const dy = CORNERS[this.cut[ty * this.width + tx] - 1][1];
    const a = dx < 0 ? out[0] - tx * FP : (tx + 1) * FP - out[0];
    const b = dy < 0 ? out[1] - ty * FP : (ty + 1) * FP - out[1];
    const t = FP + idiv(c * SQRT2, 1024) - a - b;
    if (t <= 0 || a - b < -FP || b - a < -FP) return;
    // Straight away from the diagonal, within the body's own tile: what one axis cannot take at the tile's edge goes
    // to the other, so the point ends off the diagonal all the same (held short, it was a waypoint no step reached).
    const h = (t + 1) >> 1;
    const nx = out[0] + (dx < 0 ? h : -h);
    const ny = out[1] + (dy < 0 ? h : -h);
    const cx = Math.min(Math.max(nx, x0 + 1), x0 + FP - 1);
    const cy = Math.min(Math.max(ny, y0 + 1), y0 + FP - 1);
    out[0] = Math.min(Math.max(cx + (dx < 0 ? 1 : -1) * Math.abs(ny - cy), x0 + 1), x0 + FP - 1);
    out[1] = Math.min(Math.max(cy + (dy < 0 ? 1 : -1) * Math.abs(nx - cx), y0 + 1), y0 + FP - 1);
  }

  /** Whether a parapet stands on a tile. */
  parapet(x: number, y: number): boolean {
    return !!this.unbuilt?.[y * this.width + x];
  }

  /** Level of a flat, buildable tile, or -1 for a ramp, a cut cliff corner or a parapet. */
  flatLevel(x: number, y: number): number {
    return this.parapet(x, y) ? -1 : this.evenLevel(x, y);
  }

  /** The same for walking: a parapet's tile is flat ground like the next. */
  evenLevel(x: number, y: number): number {
    if (this.cut[y * this.width + x]) return -1;
    const c = (y * this.width + x) * 4;
    const l = this.corners[c];
    return this.corners[c + 1] === l && this.corners[c + 2] === l && this.corners[c + 3] === l ? l : -1;
  }

  /** Highest corner level of a tile: a cliff rising from its neighbour shows there. */
  topLevel(x: number, y: number): number {
    const c = (y * this.width + x) * 4;
    return Math.max(this.corners[c], this.corners[c + 1], this.corners[c + 2], this.corners[c + 3]);
  }

  /** Lowest corner level of a tile, for line-of-sight and fog. */
  level(x: number, y: number): number {
    const c = (y * this.width + x) * 4;
    return Math.min(this.corners[c], this.corners[c + 1], this.corners[c + 2], this.corners[c + 3]);
  }

  /**
   * Can a ground unit step between two adjacent tiles (8-neighbourhood, no corner cutting)?
   * `throughBuildings` ignores buildings (to walk out from under one) but never cliffs.
   */
  canStep(ax: number, ay: number, bx: number, by: number, throughBuildings = false, climb = false): boolean {
    if (climb) return this.climbStep(ax, ay, bx, by, throughBuildings);
    const dx = bx - ax;
    const dy = by - ay;
    if (dx < -1 || dx > 1 || dy < -1 || dy > 1 || (dx === 0 && dy === 0) || !this.inside(ax, ay)) return this.terrainStep(ax, ay, bx, by, throughBuildings);
    const t = throughBuildings;
    if (dx === 0 || dy === 0) return this.side(ax, ay, dx, dy, t);
    return this.side(ax, ay, dx, 0, t) && this.side(bx, ay, 0, dy, t) && this.side(ax, ay, 0, dy, t) && this.side(ax, by, dx, 0, t);
  }

  /** One orthogonal step from an inside tile: its side open on terrain, and the tile beyond free (or `through`). */
  private side(x: number, y: number, dx: number, dy: number, through: boolean): boolean {
    const bit = dy === -1 ? 1 : dx === 1 ? 2 : dy === 1 ? 4 : 8;
    return (this.sides[y * this.width + x] & bit) !== 0 && (through || this.blocked[(y + dy) * this.width + x + dx] === 0);
  }

  /** canStep worked out from the tiles themselves (what `sides` holds; also any odd pair of tiles). */
  private terrainStep(ax: number, ay: number, bx: number, by: number, throughBuildings = false): boolean {
    // Leaving a blocked tile is allowed, so units caught under a new building can walk out.
    if (!this.inside(ax, ay) || !this.inside(bx, by) || this.chasm[by * this.width + bx] || (!throughBuildings && !this.open(bx, by))) return false;
    // Between two cliff feet facing each other no body fits (keepOff): never stepped into.
    if (this.narrow(bx, by)) return false;
    const dx = bx - ax;
    const dy = by - ay;
    if (dx !== 0 && dy !== 0) {
      const t = throughBuildings;
      return this.terrainStep(ax, ay, bx, ay, t) && this.terrainStep(bx, ay, bx, by, t) && this.terrainStep(ax, ay, ax, by, t) && this.terrainStep(ax, by, bx, by, t);
    }
    // Feet on opposite sides of the two tiles (plateaux a knight's move apart): keepOff holds the body half a tile and
    // more off each, the same line from both sides, so it never crosses their shared edge (point 148: plateaux (7,9) and
    // (5,10), a path south from (6,9) where the Serf stood stuck with its order, the road of one side of the mirror).
    // Out of a narrow tile as before: a body caught there walks out.
    const fa = this.feet[ay * this.width + ax];
    const fb = this.feet[by * this.width + bx];
    if (!this.narrow(ax, ay) && (dx === 0 ? ((fa & 2) && (fb & 8)) || ((fa & 8) && (fb & 2)) : ((fa & 1) && (fb & 4)) || ((fa & 4) && (fb & 1)))) return false;
    // Tiles connect when the corners along their shared edge are at the same level.
    const a = (ay * this.width + ax) * 4;
    const b = (by * this.width + bx) * 4;
    const c = this.corners;
    if (dy === -1) return c[a] === c[b + 3] && c[a + 1] === c[b + 2];
    if (dy === 1) return c[a + 3] === c[b] && c[a + 2] === c[b + 1];
    if (dx === 1) return c[a + 1] === c[b] && c[a + 2] === c[b + 3];
    if (dx === -1) return c[a] === c[b + 1] && c[a + 3] === c[b + 2];
    return true;
  }

  /** Can a unit walk in a straight line between two fixed-point points? */
  lineWalkable(ax: number, ay: number, bx: number, by: number, climb = false): boolean {
    // A climber's lines are not kept (few walk so).
    if (climb) return this.line(ax, ay, bx, by, true);
    // Between two tile centres the answer is kept while the grid stays as it was (`changes`): smoothing a path asks
    // for the same lines again and again, from each waypoint to every one after it, and every unit of a group sent
    // along one path asked for them all over (15 ms of a tick for a dozen units). The same answer, only not worked out twice.
    const half = FP / 2;
    // Only inside the map: a centre past its right or bottom edge would share its key with a tile of the next row.
    const [mx, my] = [this.width * FP, this.height * FP];
    if (ax % FP !== half || ay % FP !== half || bx % FP !== half || by % FP !== half || ax < 0 || ay < 0 || bx < 0 || by < 0 || ax >= mx || ay >= my || bx >= mx || by >= my) return this.line(ax, ay, bx, by);
    if (this.linesAt !== this.changes || this.lines.size > 400_000) {
      this.linesAt = this.changes;
      this.lines.clear();
    }
    const n = this.width * this.height;
    const key = (Math.floor(ay / FP) * this.width + Math.floor(ax / FP)) * n + Math.floor(by / FP) * this.width + Math.floor(bx / FP);
    let ok = this.lines.get(key);
    if (ok === undefined) this.lines.set(key, (ok = this.line(ax, ay, bx, by)));
    return ok;
  }
  /**
   * lineWalkable between two waypoints of a path, each its tile's middle kept off the cliffs for a body of clearance
   * `c` (keepOff, settled by the terrain alone): kept as between two middles. Near a cliff one waypoint in five is
   * moved so, and every unit of a group asked for its lines anew (audit 29/11, point 1).
   */
  lineKept(ta: number, tb: number, c: number, ax: number, ay: number, bx: number, by: number): boolean {
    if (this.linesAt !== this.changes || this.lines.size > 400_000) {
      this.linesAt = this.changes;
      this.lines.clear();
    }
    const n = this.width * this.height;
    const key = ((c + 1) * n + ta) * n + tb;
    let ok = this.lines.get(key);
    if (ok === undefined) this.lines.set(key, (ok = this.line(ax, ay, bx, by)));
    return ok;
  }
  private lines = new Map<number, boolean>();
  private linesAt = -1;
  /**
   * Runs `f` with lines worked out and kept apart from the grid's own, which it leaves as they were: a detour plans on
   * tiles counted shut for a while (movement.ts detour), lines no other plan may borrow.
   */
  apart<T>(f: () => T): T {
    const [lines, at] = [this.lines, this.linesAt];
    [this.lines, this.linesAt] = [new Map(), this.changes];
    try {
      return f();
    } finally {
      [this.lines, this.linesAt] = [lines, at];
    }
  }

  private line(ax: number, ay: number, bx: number, by: number, climb = false): boolean {
    // A start on a tile edge lies in the tile ahead along that axis, or, not moving along it, in both (both must do).
    const starts = (a: number, b: number) => (a % FP !== 0 ? [tileOf(a)] : b > a ? [a / FP] : b < a ? [a / FP - 1] : [a / FP - 1, a / FP]);
    // On an edge, the tile ahead is walked into at once: a building's there stops the line (point 122a: from a building's
    // corner, smoothing sent a body straight into it, pressed there a second before replanning).
    const edge = ax % FP === 0 || ay % FP === 0;
    for (const tx of starts(ax, bx))
      for (const ty of starts(ay, by)) {
        if (edge && this.inside(tx, ty) && this.blocked[ty * this.width + tx] !== 0) return false;
        if (!this.walkLine(ax, ay, bx, by, tx, ty, climb)) return false;
      }
    return true;
  }

  /**
   * lineWalkable from a start tile. Samples on a tile edge stay in the tile they come from: floor put them beyond it
   * on one side of the map and short of it on the other, and a line and its mirror were judged differently.
   */
  private walkLine(ax: number, ay: number, bx: number, by: number, tx: number, ty: number, climb = false): boolean {
    const len = isqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
    const n = Math.max(1, Math.ceil(len / (FP / 4)));
    const [ddx, ddy, w] = [bx - ax, by - ay, this.width];
    const mask = climb ? this.climbs : this.steps;
    const [x0, y0] = [tx, ty];
    // The half of a pinched tile the line came into it by (see pinch).
    let into = -1;
    // tileOf and idiv written out, and each step tested as findPath does (terrain mask, then buildings): this runs
    // four times a tile along every line a path is smoothed with.
    for (let i = 1; i <= n; i++) {
      const sx = ax + Math.trunc((ddx * i) / n);
      const sy = ay + Math.trunc((ddy * i) / n);
      const nx = sx % FP === 0 ? tx : Math.floor(sx / FP);
      const ny = sy % FP === 0 ? ty : Math.floor(sy / FP);
      if (nx === tx && ny === ty) continue;
      const dx = nx - tx;
      const dy = ny - ty;
      if (dx < -1 || dx > 1 || dy < -1 || dy > 1) return false;
      if (!climb) {
        // Out of a pinched tile by the half it came in by only; into one by a half (see pinch).
        if ((tx !== x0 || ty !== y0) && this.inside(tx, ty) && this.pinch[ty * w + tx] && this.half(ty * w + tx, dx, dy) !== into) return false;
        if (this.inside(nx, ny) && this.pinch[ny * w + nx] && (into = this.half(ny * w + nx, -dx, -dy)) < 0) return false;
      }
      if (tx < 0 || ty < 0 || tx >= w || ty >= this.height) {
        if (!this.canStep(tx, ty, nx, ny, false, climb)) return false;
      } else if (!(mask[ty * w + tx] & (1 << DIR[(dy + 1) * 3 + dx + 1])) || this.blocked[ny * w + nx] !== 0 || (dx !== 0 && dy !== 0 && (this.blocked[ty * w + nx] !== 0 || this.blocked[ny * w + tx] !== 0))) return false;
      tx = nx;
      ty = ny;
    }
    return true;
  }

  /**
   * A* over tiles, from a tile to the reachable tile closest to the goal.
   * Returns tile indices from start (excluded) to the end tile.
   */
  private cost = new Int32Array(0);
  private from = new Int32Array(0);
  private seen = new Int32Array(0);
  private done = new Int32Array(0);
  private search = 0;
  /** Searches run so far (findPathFrom, those that had to look). */
  get searches(): number {
    return this.search;
  }
  private readonly heap = new Heap();
  /**
   * Search nodes taken so far (findPathFrom's, nearestDoors'): the work of the searches, which their count does not tell
   * (a road across a map of winding paths took 12 000, one next door 20), for the ticks' share of it (planIn).
   */
  nodes = 0;
  /** The eight steps (DX, DY) as index offsets, for a map `offsW` wide. */
  private offs = new Int32Array(8);
  private offsW = -1;
  private offsFor(w: number): Int32Array {
    for (let d = 0; d < 8; d++) this.offs[d] = DY[d] * w + DX[d];
    this.offsW = w;
    return this.offs;
  }

  findPath(sx: number, sy: number, gx: number, gy: number, climb = false): number[] {
    const w = this.width;
    return this.findPathFrom([sy * w + sx], [gy * w + gx], 2 * sx + 1, 2 * sy + 1, 2 * gx + 1, 2 * gy + 1, climb);
  }

  /** The start tile the last findPathFrom's path leaves from (one of its `starts`); -1 once a caller lends a path. */
  pathStart = 0;
  /** Whether the last findPathFrom got to a goal, in the goal point's half of a pinched tile (false: as near as it went). */
  pathReached = false;
  /** Whether the last findPathFrom gave up past its `limit`: every way to the goal costs more (its path is []). */
  pathCut = false;

  /** A search spared (a region known otherwise): counted as run, as planIn counts the searches of a plan. */
  spared(): void {
    this.search++;
  }

  /**
   * The tiles the last findPathFrom came to (either half of a pinched one), 1 each. Of a search that neither got to its
   * goal nor gave up (pathCut), every tile its starts lead to: their whole region.
   */
  lastReach(): Uint8Array {
    const n = this.width * this.height;
    const out = new Uint8Array(n);
    const { seen } = this;
    const run = this.search;
    if (seen.length === 2 * n) for (let i = 0; i < n; i++) if (seen[i] === run || seen[i + n] === run) out[i] = 1;
    return out;
  }

  /**
   * The search nodes of tile `s` for point `p` (findPathFrom): itself, or for a pinched tile the half `p` lies in (n
   * more for the second), both on the line between, with no point, a point off the tile, or for a climber.
   */
  halvesOf(s: number, p?: readonly [number, number], climb = false): number[] {
    const n = this.width * this.height;
    if (!this.anyPinch || climb || !this.pinch[s]) return [s];
    if (!p || this.pinch[s] === 3) return [s, s + n];
    const [rx, ry] = [p[0] - (s % this.width) * FP, p[1] - Math.floor(s / this.width) * FP];
    if (rx < 0 || ry < 0 || rx > FP || ry > FP) return [s, s + n];
    const v = this.pinch[s] === 1 ? rx + ry - FP : rx - ry;
    return v < 0 ? [s] : v > 0 ? [s + n] : [s, s + n];
  }

  /**
   * findPath from any of `starts` (all at cost 0) to the first of `goals` reached, or toward the nearest of them: the
   * two or four tiles a point on a tile's edge or corner touches, searched at once (point 122a). The way from
   * (ox, oy) to (tx, ty), in half tiles, settles equal costs; the start it leaves from is then `pathStart`.
   */
  findPathFrom(starts: number[], goals: number[], ox: number, oy: number, tx: number, ty: number, climb = false, at?: readonly [number, number], to?: readonly [number, number], limit = Infinity): number[] {
    const w = this.width;
    this.pathCut = false;
    if (!starts.length) return [];
    // Buffers kept between searches: a tile's cost counts only if it was set in this search (stamp).
    const n = w * this.height;
    // Most maps have a few pinched tiles, some none: their checks skipped then, and for a climber.
    const pinched = this.anyPinch && !climb;
    const pinch = this.pinch;
    const halvesAt = (s: number, p?: readonly [number, number]) => this.halvesOf(s, p, climb);
    // The goal's own half of a pinched tile it lies in (`to`): the other half is another place, its way round long
    // perhaps, never there already (point 148: a Serf sent across a tile two plateaux pinch gave up a tile short).
    const ends = new Set(goals.flatMap((t) => halvesAt(t, to)));
    for (const s of starts)
      if (halvesAt(s, at).some((v) => ends.has(v))) {
        [this.pathStart, this.pathReached] = [s, true];
        return [];
      }
    // A node a tile, or its second half for a pinched one (n more): the half it was come into by (see pinch).
    if (this.cost.length !== 2 * n) [this.cost, this.from, this.seen, this.done] = [new Int32Array(2 * n), new Int32Array(2 * n), new Int32Array(2 * n), new Int32Array(2 * n)];
    const run = ++this.search;
    this.pathReached = false;
    const { cost: g, from, seen, done } = this;
    const heap = this.heap;
    heap.clear();
    const { blocked } = this;
    const steps = climb ? this.climbs : this.steps;
    // Equal costs are settled by the tiles' place relative to the line from start to goal (nearest it, then on its
    // left, then furthest along): the same for a map turned round, where the order of the eight directions was not,
    // and a unit took another road from the mirror of its spot.
    // From a tile's middle to its own (across a pinched tile, point 148) no line: the way from the body's very point to
    // the goal's instead, in FP, else every tie fell to the directions' order and a half turn took the other road.
    const [lx, ly] = tx === ox && ty === oy && at && to ? [to[0] - at[0], to[1] - at[1]] : [tx - ox, ty - oy];
    // By a tile's column and row (a search's every node asks both: worked out once, not by dividing its index each time).
    const tieAt = (x: number, y: number) => {
      const rx = 2 * x + 1 - ox;
      const ry = 2 * y + 1 - oy;
      const cross = lx * ry - ly * rx;
      return (Math.abs(cross) * 2 + (cross < 0 ? 1 : 0)) * 0x4000000 + (0x2000000 - (lx * rx + ly * ry));
    };
    const gxs = goals.map((goal) => goal % w);
    const gys = goals.map((goal) => Math.floor(goal / w));
    const [gx0, gy0] = [gxs[0], gys[0]];
    const octile = (x: number, y: number, gx: number, gy: number) => {
      const dx = Math.abs(x - gx);
      const dy = Math.abs(y - gy);
      return 10 * (dx + dy) - 6 * Math.min(dx, dy); // octile, costs 10 and 14
    };
    const hAt =
      goals.length === 1
        ? (x: number, y: number) => octile(x, y, gx0, gy0)
        : (x: number, y: number) => {
            let m = octile(x, y, gx0, gy0);
            for (let k = 1; k < goals.length; k++) m = Math.min(m, octile(x, y, gxs[k], gys[k]));
            return m;
          };
    let best = -1;
    let bestH = 0;
    // A pinched start from the half the body stands in (`at`), both when it is on the line between or not given.
    for (const s of starts)
      for (const v of halvesAt(s, at)) {
        g[v] = 0;
        seen[v] = run;
        from[v] = -1;
        const t = v >= n ? v - n : v;
        const [x, y] = [t % w, Math.floor(t / w)];
        heap.push(hAt(x, y), v, tieAt(x, y));
      }
    // The loop below as hAt and tieAt, written out: a node's place by one division, its neighbours by offsets, the
    // heuristic for one goal and the tie inline (the frame's largest work at six AIs late on, backlog 152). The same
    // numbers pushed in the same order: the same nodes popped, the same path.
    const one = goals.length === 1;
    const offs = w === this.offsW ? this.offs : this.offsFor(w);
    while (heap.size > 0) {
      const cur = heap.pop();
      this.nodes++;
      if (done[cur] === run) continue;
      done[cur] = run;
      const ct = cur >= n ? cur - n : cur;
      const cy = (ct / w) | 0;
      const cx = ct - cy * w;
      let hc: number;
      if (one) {
        const dx = cx > gx0 ? cx - gx0 : gx0 - cx;
        const dy = cy > gy0 ? cy - gy0 : gy0 - cy;
        hc = 10 * (dx + dy) - 6 * (dx < dy ? dx : dy);
      } else hc = hAt(cx, cy);
      const gc = g[cur];
      // Cheapest left dearer than the limit (h never overestimates): so is any way to the goal (backlog 144).
      if (gc + hc > limit) {
        this.pathCut = true;
        return [];
      }
      if (best < 0 || hc < bestH) {
        best = cur;
        bestH = hc;
      }
      if (hc === 0 && ends.has(cur)) {
        // The goal's half, the other half of the start's tile perhaps (as near by tiles, found first).
        [best, this.pathReached] = [cur, true];
        break;
      }
      const open = steps[ct];
      if (open === 0) continue;
      // Out of a pinched tile by the half it came in by only.
      const out = pinched && pinch[ct] ? (cur >= n ? 1 : 0) : -1;
      for (let d = 0; d < 8; d++) {
        if (!(open & (1 << d))) continue;
        if (out >= 0 && this.half(ct, DX[d], DY[d]) !== out) continue;
        let ni = ct + offs[d];
        // canStep's buildings: the tile stepped onto, and for a diagonal the two it passes between.
        if (blocked[ni] !== 0 || (d >= 4 && (blocked[ct + DX[d]] !== 0 || blocked[ct + offs[d] - DX[d]] !== 0))) continue;
        if (pinched && pinch[ni]) {
          const v = this.half(ni, -DX[d], -DY[d]);
          if (v < 0) continue;
          ni += v * n;
        }
        const ng = gc + (d < 4 ? 10 : 14);
        if (seen[ni] === run && ng >= g[ni]) continue;
        seen[ni] = run;
        g[ni] = ng;
        from[ni] = cur;
        const nx = cx + DX[d];
        const ny = cy + DY[d];
        let h: number;
        if (one) {
          const dx = nx > gx0 ? nx - gx0 : gx0 - nx;
          const dy = ny > gy0 ? ny - gy0 : gy0 - ny;
          h = 10 * (dx + dy) - 6 * (dx < dy ? dx : dy);
        } else h = hAt(nx, ny);
        const rx = 2 * nx + 1 - ox;
        const ry = 2 * ny + 1 - oy;
        const cross = lx * ry - ly * rx;
        heap.push(ng + h, ni, ((cross < 0 ? -cross : cross) * 2 + (cross < 0 ? 1 : 0)) * 0x4000000 + (0x2000000 - (lx * rx + ly * ry)));
      }
    }
    const path: number[] = [];
    let i = best;
    for (; from[i] !== -1; i = from[i]) path.push(i % n);
    this.pathStart = i % n;
    return path.reverse();
  }

  /**
   * Whether no way leads from `starts` to `goals`, told by looking back from the goals over `most` tiles at most: their
   * pocket holds no start. False when it is larger (not known). Either half of a pinched tile will do, as if joined:
   * a pocket shut that way is shut for findPathFrom too.
   */
  enclosed(starts: number[], goals: number[], most: number): boolean {
    const w = this.width;
    // A goal under a building or a body counted shut is reached by none.
    const pocket = goals.filter((t) => this.blocked[t] === 0);
    for (let i = 0; i < pocket.length; i++) {
      if (pocket.length > most || starts.includes(pocket[i])) return false;
      const [x, y] = [pocket[i] % w, Math.floor(pocket[i] / w)];
      for (let d = 0; d < 8; d++) {
        const [nx, ny] = [x + DX[d], y + DY[d]];
        const t = ny * w + nx;
        // The step from there to here: findPath's, taken backwards.
        if (this.inside(nx, ny) && !pocket.includes(t) && this.canStep(nx, ny, x, y)) pocket.push(t);
      }
    }
    return true;
  }

  /**
   * Breadth-first from tiles (all a body on an edge touches), over the steps findPath takes: the tiles `door` accepts among those the fewest steps
   * away, or [] when it reaches none; `flood` then holds every tile it reached (the start's whole region). One search
   * whatever the doors: aiming a path at each in turn flooded that region once per door out of reach.
   */
  nearestDoors(starts: number[], door: (i: number) => boolean, flood?: number[]): number[] {
    const w = this.width;
    const n = w * this.height;
    if (this.seen.length !== 2 * n) [this.cost, this.from, this.seen, this.done] = [new Int32Array(2 * n), new Int32Array(2 * n), new Int32Array(2 * n), new Int32Array(2 * n)];
    const run = ++this.search;
    const { seen, steps, blocked, pinch } = this;
    // Nodes as findPathFrom's: a pinched tile's second half n more, left by the half it was come into by.
    let layer = starts.flatMap((s) => (pinch[s] ? [s, s + n] : [s]));
    for (const s of layer) seen[s] = run;
    while (layer.length) {
      // The layer's tiles in the order first met (a pinched tile's two halves are one), those `door` takes.
      const found: number[] = [];
      for (const v of layer) {
        const t = v >= n ? v - n : v;
        if (!found.includes(t) && door(t)) found.push(t);
      }
      if (found.length) return found;
      // A pinched tile is no one's region alone: kept out of `flood` (World.shut), a unit in its other half still
      // searches (Codex keepOff review 2).
      this.nodes += layer.length;
      if (flood) for (const v of layer) if (!pinch[v % n]) flood.push(v);
      const next: number[] = [];
      for (const cur of layer) {
        const ct = cur % n;
        const cx = ct % w;
        const cy = Math.floor(ct / w);
        for (let d = 0; d < 8; d++) {
          if (!(steps[ct] & (1 << d))) continue;
          if (pinch[ct] && this.half(ct, DX[d], DY[d]) !== (cur >= n ? 1 : 0)) continue;
          const nx = cx + DX[d];
          const ny = cy + DY[d];
          let ni = ny * w + nx;
          if (blocked[ni] !== 0 || (d >= 4 && (blocked[cy * w + nx] !== 0 || blocked[ny * w + cx] !== 0))) continue;
          if (pinch[ni]) {
            const v = this.half(ni, -DX[d], -DY[d]);
            if (v < 0) continue;
            ni += v * n;
          }
          if (seen[ni] === run) continue;
          seen[ni] = run;
          next.push(ni);
        }
      }
      layer = next;
    }
    return [];
  }

  /** Nearest open tile a body fits on (stands) to (x, y), searching outward in rings; prefers tiles at `level` (so a target on a cliff is approached from the top). */
  /**
   * `from` (a tile, or between tiles): of a ring's tiles, the one nearest it, then on the left of the line from it to
   * (x, y), then furthest along it, rather than the first in the scan's fixed order. A unit and the mirror of its spot
   * then pick mirrored tiles; without `from`, the scan's order as ever. Tiles still even after that (`from` on (x, y)
   * itself: a whole ring ties) go to the one nearest `tie`, then on its left, which the caller turns with the scene (Codex, point 122).
   */
  nearestOpen(x: number, y: number, level = -1, from?: [number, number], tie?: [number, number]): [number, number] {
    let fallback: [number, number] | null = null;
    let found: [number, number] | null = null;
    const better = (a: [number, number], b: [number, number] | null) => {
      if (!from || !b) return !b;
      const key = ([px, py]: [number, number]) => {
        const [rx, ry, lx, ly] = [px - from[0], py - from[1], x - from[0], y - from[1]];
        const cross = lx * ry - ly * rx;
        // Nearest `tie`, then on the left of the line from `from` to it (a start on the diagonal leaves two at once).
        const [tx, ty] = tie ? [tie[0] - from[0], tie[1] - from[1]] : [0, 0];
        const near = tie ? (px - tie[0]) * (px - tie[0]) + (py - tie[1]) * (py - tie[1]) : 0;
        return [rx * rx + ry * ry, cross < 0 ? 1 : 0, -(lx * rx + ly * ry), Math.abs(cross), near, tx * ry - ty * rx < 0 ? 0 : 1];
      };
      const [ka, kb] = [key(a), key(b)];
      for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] < kb[i];
      return false;
    };
    for (let r = 0; r < Math.max(this.width, this.height); r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !this.stands(x + dx, y + dy)) continue;
          const t: [number, number] = [x + dx, y + dy];
          if (level < 0 || this.level(x + dx, y + dy) === level) {
            if (!from) return t;
            if (better(t, found)) found = t;
          } else if (better(t, fallback)) fallback = t;
        }
      }
      if (found) return found;
      if (fallback && r >= 6) return fallback;
    }
    return fallback ?? [x, y];
  }
}

/** Most a body is kept off a cliff (keepOff), just under half a tile. */
export const KEEP_OFF = Math.trunc((FP * 45) / 100);
/** keepOff's rounds of corner pushes at most. */
const ROUNDS = 8;
/** sqrt(2) in 1/1024: how far along each axis a point lies from a tile's diagonal, for its distance to it. */
const SQRT2 = 1449;
/**
 * keepOff along one axis, between its low side's clearance `lo` and its high side's `hi`. Where both do not fit: off
 * the foot if only one side is one (the other a cliff's top, a chasm or the map's edge: the body overhangs that, the
 * rock is not walked into), the middle between two feet (a tile no path takes, see narrow).
 */
function axis(v: number, v0: number, lo: number, hi: number, footLo: boolean, footHi: boolean): number {
  if (lo + hi < FP) return Math.min(Math.max(v, v0 + lo), v0 + FP - hi);
  return footLo === footHi ? v0 + FP / 2 : footLo ? v0 + lo : v0 + FP - hi;
}
/** The band at a cliff's foot (CLIFF_FOOT), in fixed point. */
const FOOT = Math.round(CLIFF_FOOT * FP);
/** Corners NW, NE, SE, SW (keepOff's bits 16 << k). */
const CORNERS: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
/** A side's bit, the step across, this tile's two corners on it and the neighbour's matching ones. */
const FOOT_SIDES: [number, number, number, number, number, number, number][] = [[1, 0, -1, 0, 1, 3, 2], [2, 1, 0, 1, 2, 0, 3], [4, 0, 1, 3, 2, 0, 1], [8, -1, 0, 0, 3, 1, 2]];
/** A corner's bit, the diagonal step to the tile across it, this tile's corner there and that tile's. */
const FOOT_CORNERS: [number, number, number, number, number][] = [[16, -1, -1, 0, 2], [32, 1, -1, 1, 3], [64, 1, 1, 2, 0], [128, -1, 1, 3, 1]];
/** canStep's sides: bit, and the step across it. */
const SIDES: [number, number, number][] = [[1, 0, -1], [2, 1, 0], [4, 0, 1], [8, -1, 0]];
const DX = [0, 1, 0, -1, 1, 1, -1, -1];
/** The step index d (DX, DY) of a move by (dx, dy), at (dy + 1) * 3 + dx + 1. */
const DIR = [7, 0, 4, 3, -1, 1, 6, 2, 5];
const DY = [-1, 0, 1, 0, -1, 1, 1, -1];

/**
 * Min-heap of (priority, value); ties pop in insertion order, so results are deterministic. In typed arrays kept from
 * one search to the next (an array per entry made garbage at every push); the same order as ever.
 */
class Heap {
  private pri = new Int32Array(1024);
  private ord = new Float64Array(1024);
  private val = new Int32Array(1024);
  size = 0;
  private seq = 0;

  /** Empty again, insertion order counted from 0, as a new heap. */
  clear(): void {
    this.size = this.seq = 0;
  }

  /** `tie` orders entries of equal priority (lowest first); without it, the order they came in. */
  push(priority: number, value: number, tie = this.seq): void {
    if (this.size === this.pri.length) {
      const grow = <T extends Int32Array | Float64Array>(a: T, make: (n: number) => T) => {
        const b = make(a.length * 2);
        b.set(a);
        return b;
      };
      [this.pri, this.ord, this.val] = [grow(this.pri, (n) => new Int32Array(n)), grow(this.ord, (n) => new Float64Array(n)), grow(this.val, (n) => new Int32Array(n))];
    }
    // Sift up with a hole: the new entry is written once, where it lands.
    const { pri, ord, val } = this;
    const o = tie;
    this.seq++;
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      const pp = pri[p];
      if (!(priority < pp || (priority === pp && o < ord[p]))) break;
      pri[i] = pp;
      ord[i] = ord[p];
      val[i] = val[p];
      i = p;
    }
    pri[i] = priority;
    ord[i] = o;
    val[i] = value;
  }

  pop(): number {
    const top = this.val[0];
    const last = --this.size;
    if (last > 0) {
      // Sift the last entry down from the root, with a hole.
      const { pri, ord, val } = this;
      const lp = pri[last];
      const lo = ord[last];
      const lv = val[last];
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        if (l >= last) break;
        const r = l + 1;
        let m = l;
        if (r < last) {
          const pr = pri[r];
          const pl = pri[l];
          if (pr < pl || (pr === pl && ord[r] < ord[l])) m = r;
        }
        const pm = pri[m];
        if (!(pm < lp || (pm === lp && ord[m] < lo))) break;
        pri[i] = pm;
        ord[i] = ord[m];
        val[i] = val[m];
        i = m;
      }
      pri[i] = lp;
      ord[i] = lo;
      val[i] = lv;
    }
    return top;
  }
}
