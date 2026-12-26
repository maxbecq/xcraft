/**
 * A socle with the Patte ultramécanique taking a cliff (the user, 26/12: « l'unité entre dedans, il faudrait qu'elle se
 * cabre »): the body rides a slope laid over the cliff's edge, from the ground below, instead of going through the wall;
 * nose up on the way up, nose down on the way down. Drawing only: the simulation walks on as on flat ground.
 */
import { LEVEL_HEIGHT } from '../map';

/** The slope the body rides (rise over run) up to one level, clear of the wall, whose foot leans out; a higher cliff's
 * is steeper, begun no farther from its foot. */
const SLOPE = 2.2;
const RUN = 0.5;
/** How far the rock's rim bulges out of the edge the simulation knows (terrain.ts cliffWall), on the low side. */
const RIM = 0.56;
/** The wall itself, which the feet hold to. */
const WALL = 6;
/** It comes up to the wall a little ahead of its place, takes its time against it and is a little behind over the edge:
 * by how much at most a level climbed (tiles), and round where, before the edge. Else it rose in the air before the wall. */
const DWELL = 0.34;
const AT_WALL = 0.55;
/** A socle's hull, measured in play: half its length; its underside over its feet, its walk crouched (gait.ts CROUCH); and
 * how far its feet bear it, each way: its tilt and its height are read there.
 * `barrel`: the tip of a weapon that reaches the wall long before it, how far ahead and how high; it tilts to clear it too. */
export interface Hull {
  half: number;
  belly: number;
  chord: number;
  barrel?: [number, number];
}
export const HULLS: Record<string, Hull> = {
  hexapode: { half: 1.3, belly: 0.11, chord: 0.65 },
  quadripode: { half: 0.55, belly: 0.2, chord: 0.3, barrel: [1.35, 0.4] },
  octopode: { half: 1.8, belly: 0.13, chord: 0.95 },
};
/** How far the way is looked at, each way: a cliff of two levels and the body's length. */
const LOOK = 3.2;
/** How far it tilts at most (radians), and how fast it comes to its tilt (a second). */
const STEEPEST = 1.35;
const TURN = 9;
/** No faster than this (radians a second); and how far ahead it is looked for (tiles). */
const SPIN = 4.5;
const AHEAD = 0.3;
const STEP = 0.1;
/** A rise between two points looked at that is a cliff, not a ramp nor the ground's swell. */
const CLIFF = 0.35;

export interface Climb {
  hull: Hull;
  /** Where it has been, newest first (x, z). */
  trail: number[];
  /** Its nose up (radians), and how far it is given to the climb, both eased. */
  tilt: number;
  on: number;
  /** The way's profile, from behind (negative) to ahead: distances and heights. */
  /** How far from its place it is drawn along its way (see DWELL). */
  dx: number;
  dz: number;
  far: number[];
  high: number[];
}

export const newClimb = (hull: Hull): Climb => ({ hull, trail: [], tilt: 0, on: 0, dx: 0, dz: 0, far: [], high: [] });

/** The point `d` along a line of points starting at (x, z), its last one past its end. */
function along(x: number, z: number, line: readonly number[], unit: number, d: number): [number, number] {
  for (let i = 0; i + 1 < line.length; i += 2) {
    const [nx, nz] = [line[i] / unit, line[i + 1] / unit];
    const leg = Math.hypot(nx - x, nz - z);
    if (leg >= d) return [x + ((nx - x) * d) / leg, z + ((nz - z) * d) / leg];
    d -= leg;
    [x, z] = [nx, nz];
  }
  return [x, z];
}

/** The profile's envelope at `u`, no steeper than `slope`: the ground, and a slope up to each edge over it. */
export function envelope(c: Climb, u: number, slope: number): number {
  const { far, high } = c;
  let y = -Infinity;
  for (let i = 0; i < far.length; i++) {
    y = Math.max(y, high[i] - slope * Math.abs(far[i] - u));
    // between two points of the ground, on the line from one to the other: it would dip there
    if (i && far[i] >= u && far[i - 1] <= u && Math.abs(high[i] - high[i - 1]) < CLIFF) y = Math.max(y, high[i - 1] + ((high[i] - high[i - 1]) * (u - far[i - 1])) / (far[i] - far[i - 1] || 1));
  }
  return y;
}

/** The envelope the body rides, worked out once a frame every GRID over the hull's length. */
const GRID = 0.05;
const RIDE = new Float64Array(2 * Math.ceil(Math.max(...Object.values(HULLS).map((h) => h.half + h.belly)) / GRID) + 3);
const MID = (RIDE.length - 1) / 2;
const ride = (u: number): number => {
  const i = Math.floor(u / GRID), k = u / GRID - i;
  return RIDE[MID + i] * (1 - k) + RIDE[MID + i + 1] * k;
};

/** How high the body has to be, tilted by `tilt`, for its underside to clear all it rides. */
function clear(tilt: number, { half, belly }: Hull): number {
  const [sin, cos] = [Math.sin(tilt), Math.cos(tilt)];
  let y = -Infinity;
  for (let i = -10; i <= 10; i++) {
    const u = (i / 10) * half;
    y = Math.max(y, ride(u * cos - belly * sin) - u * sin - belly * cos);
  }
  return y;
}

/** The height a foot stands at, `u` ahead of the body: on the ground, or against the wall. */
export const footing = (c: Climb, u: number): number => envelope(c, u, WALL);

/**
 * One frame of a climber at (x, z), its way on `path` (in `unit`s a tile), `ground` the height drawn without a climb;
 * `at` the ground's height. Returns the height to draw it at; its tilt is left in `c`.
 */
export function climbCliff(c: Climb, x: number, z: number, path: readonly number[], unit: number, moving: boolean, ground: number, dt: number, at: (x: number, z: number) => number): number {
  const t = c.trail;
  if (t.length && Math.hypot(t[0] - x, t[1] - z) > 1) t.length = 0; // put somewhere else, not walked there
  if (!t.length || Math.hypot(t[0] - x, t[1] - z) > 0.05) t.unshift(x, z);
  if (t.length > 150) t.length = 150;
  c.far.length = c.high.length = 0;
  let cliff = false;
  let slope = SLOPE;
  let [edge, tall, dx, dz] = [0, 0, 0, 0];
  if (moving) {
    const height = (u: number) => at(...(u < 0 ? along(x, z, t, 1, -u) : along(x, z, path, unit, u)));
    let [u0, h0] = [-LOOK, height(-LOOK)];
    c.far.push(u0);
    c.high.push(h0);
    for (let i = 1; i <= Math.round((2 * LOOK) / STEP); i++) {
      const u = -LOOK + i * STEP;
      const h = height(u);
      if (Math.abs(h - h0) > CLIFF) {
        // the edge itself, not the nearest point looked at: the body would shake as those go by
        let [lo, hi] = [u0, u];
        for (let k = 0; k < 7; k++) {
          const m = (lo + hi) / 2;
          if (Math.abs(height(m) - h0) < Math.abs(height(m) - h)) lo = m;
          else hi = m;
        }
        if (Math.abs(h - h0) > tall) [edge, tall] = [(lo + hi) / 2 + (h > h0 ? 0 : 2 * AT_WALL), Math.abs(h - h0)];
        c.far.push((lo + hi) / 2 + (h > h0 ? -RIM : RIM));
        c.high.push(Math.max(h, h0));
        cliff = true;
        slope = Math.max(slope, Math.abs(h - h0) / RUN);
      }
      c.far.push(u);
      c.high.push(h);
      [u0, h0] = [u, h];
    }
  }
  if (cliff) {
    const t = -edge + AT_WALL;
    const off = -Math.min(0.46, (DWELL * tall) / LEVEL_HEIGHT) * t * Math.exp((1 - t * t) / 2);
    const [ax, az] = along(x, z, path, unit, 0.3);
    const [bx, bz] = along(x, z, c.trail, 1, 0.3);
    const way = Math.hypot(ax - bx, az - bz) || 1;
    [dx, dz] = [((ax - bx) / way) * off, ((az - bz) / way) * off];
    for (let i = 0; i < c.far.length; i++) c.far[i] -= off;
  }
  c.dx += (dx - c.dx) * Math.min(1, dt * 14);
  c.dz += (dz - c.dz) * Math.min(1, dt * 14);
  c.on += ((cliff ? 1 : 0) - c.on) * Math.min(1, dt * 12);
  if (!cliff) {
    c.tilt -= c.tilt * Math.min(1, dt * TURN);
    return ground;
  }
  const lay = (by: number) => {
    for (let i = 0; i < RIDE.length; i++) RIDE[i] = envelope(c, (i - MID) * GRID + by, slope);
  };
  // Its tilt is sought a little ahead of it, the time it takes to come to it.
  lay(AHEAD);
  // On its feet, and tilted as they are; more, nose up or down, when it would have to be lifted off them to clear the edge.
  const { chord, barrel } = c.hull;
  const bear = () => (ride(chord) + ride(-chord)) / 2;
  const stand = bear();
  const lean = Math.atan((ride(chord) - ride(-chord)) / (2 * chord));
  let [want, least] = [lean, Infinity];
  for (let i = -32; i <= 32; i++) {
    const tilt = lean + i * 0.04;
    if (Math.abs(tilt) > STEEPEST) continue;
    const [sin, cos] = [Math.sin(tilt), Math.cos(tilt)];
    const tip = barrel ? ride(barrel[0] * cos - barrel[1] * sin) - barrel[0] * sin - barrel[1] * cos : -Infinity;
    const cost = Math.max(0, clear(tilt, c.hull) - stand, tip - stand) + 0.12 * Math.abs(tilt - lean);
    if (cost < least) [want, least] = [tilt, cost];
  }
  const by = (want - c.tilt) * Math.min(1, dt * TURN);
  c.tilt += Math.max(-SPIN * dt, Math.min(SPIN * dt, by));
  lay(0);
  const y = Math.max(bear(), clear(c.tilt, c.hull));
  return ground + (y - ground) * c.on;
}
