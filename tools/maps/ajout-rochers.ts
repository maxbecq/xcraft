/**
 * More big stones against a map's cliffs (the user, 24/12: « Rajoute des gros rochers contre les parois. Sur des cartes qui
 * ont des plateaux ou des gouffres innateignables, tu peux aussi les réduire et mettre des gros rochers sur l'espace
 * gagné. »): the map files' `stones`, laid out once (tools/maps/ajout-rochers.mjs), then theirs to keep or change by hand.
 * - at a cliff's foot, by the same rule as the scenery's own (gros-rochers.ts `refused`);
 * - in notches cut into the plateaus nobody reaches: the stone covers all the ground gained, so what walks and what may be
 *   built on stays the same tile for tile (checked here).
 */
import { ground, rocksFor } from './gros-rochers'; // first: it loads the terrain before the planets
import { BIOMES } from '../../src/render/biome';
import { cutCorner, type Stone } from '../../src/map';
import { type MapFile, type Shape, type StoneSpot } from '../../src/maps';
import { isBig, tilesOf } from '../../src/render/decor';
import { Grid } from '../../src/sim/grid';

/** Tiles between two groups, at least; how many groups a part takes along the cliffs' feet; the share of a plateau that may go. */
const APART = 3.6;
const FEET = 16;
const FEET_EDGE = 4;
/** A way this wide or less takes none (tiles). */
const FEET_NARROW = 8;
const SHARE = 0.26;
/** Between two notches in one plateau. */
const NOTCHES = 6;
/** A notch's width and height: the wider first. */
const NOTCH = [[3, 3], [4, 2], [2, 4], [3, 2], [2, 3]];

/** A number in [0, 1), the same each run. */
function dice(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let h = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    h = (h + Math.imul(h ^ (h >>> 7), 61 | h)) ^ h;
    return ((h ^ (h >>> 14)) >>> 0) / 4294967296;
  };
}
/** Whether units stand on a tile, and step out of it each way, alike on both. */
const same = (a: Grid, b: Grid, x: number, y: number): boolean => a.stands(x, y) === b.stands(x, y) && a.pinched(y * a.width + x) === b.pinched(y * a.width + x)
  && [-1, 0, 1].every((dy) => [-1, 0, 1].every((dx) => (!dx && !dy) || a.canStep(x, y, x + dx, y + dy) === b.canStep(x, y, x + dx, y + dy)));
const round = (v: number) => Math.round(v * 100) / 100;

export function addedTo(def: MapFile, players: number, cut: boolean): { stones: StoneSpot[]; terrain: Shape[]; feet: number; notches: number } {
  const bare: MapFile = { ...def, rocks: undefined, rocks4: undefined, stones: undefined, stones4: undefined };
  const roll = dice(players * 7919 + def.size * 31 + def.terrain.length);
  const small = BIOMES[def.biome].mixed ? 0.75 : 1; // the violet gardens' stones are smaller
  // [kind, size] of a group's great stone, and of those at its side: angular, as the cliffs are.
  const great = (): [string, number] => [roll() < 0.35 ? 'gres_pointes' : 'gres_bloc', (0.78 + roll() * 0.27) * small];
  const side = (): [string, number] => {
    const r = roll();
    return r < 0.45 ? ['gres_tas', (0.55 + roll() * 0.25) * small] : r < 0.75 ? ['gres_bloc', (0.42 + roll() * 0.16) * small] : ['gres_groupe', 1 + roll() * 0.2];
  };
  const stones: Stone[] = [];

  // 1. The notches, on the plateaus no base reaches.
  let terrain: Shape[] = [];
  let g = ground(bare, players);
  const W = g.W;
  // A map alike on both sides of its diagonal (Carrefour) stays so: each notch and stone with its reflection.
  const mirrored = g.map.level.every((v, i) => v === g.map.level[(i % W) * W + Math.floor(i / W)]) && g.map.ramp.every((r, i) => !r === !g.map.ramp[(i % W) * W + Math.floor(i / W)]);
  const both = (s: Stone): Stone[] => (mirrored ? [s, { ...s, x: s.z, z: s.x, yaw: round(-s.yaw - Math.PI / 2) }] : [s]);
  const mine = (x: number, z: number) => g.turns.every((q) => { const [a, b] = g.turn([x, z], q); return a > x || (a === x && b >= z); });
  let notches = 0;
  if (cut) {
    const before = g;
    const was = before.from.map((f) => f);
    const free = (i: number) => Number.isFinite(was[0][i]);
    // Each plateau out of reach that stands over ground within reach.
    const seen = new Uint8Array(W * W);
    const stood = new Grid(before.map);
    const cuts = Uint8Array.from({ length: W * W }, (_, i) => Number(cutCorner(before.map, i % W, Math.floor(i / W)) >= 0));
    for (let k = 0; k < W * W; k++) {
      if (seen[k] || free(k) || before.map.chasm?.[k] || before.map.ramp[k]) continue;
      const own: number[] = [k];
      seen[k] = 1;
      for (let n = 0; n < own.length; n++) for (const d of [1, -1, W, -W]) {
        const j = own[n] + d;
        if (j < 0 || j >= W * W || Math.abs((j % W) - (own[n] % W)) > 1 || seen[j] || free(j) || before.map.level[j] !== before.map.level[k] || before.map.chasm?.[j]) continue;
        seen[j] = 1;
        own.push(j);
      }
      if (own.length < 40) continue;
      const top = new Set(own);
      let left = Math.floor(own.length * SHARE);
      const at: [number, number][] = [];
      const rimOf = (w: number, h: number) => [...Array.from({ length: h }, (_, n) => [[-1, n], [w, n]]).flat(), ...Array.from({ length: w }, (_, n) => [[n, -1], [n, h]]).flat()];
      const lowOf = (i: number, w: number, h: number) => rimOf(w, h).filter(([a, b]) => { const j = i + b * W + a; return free(j) && !before.map.ramp[j] && before.map.level[j] < before.map.level[i]; });
      // The most open first, at the plateau's corners: a stone deep in a notch would not be seen.
      const spots = own.flatMap((i) => NOTCH.map(([w, h]) => [lowOf(i, w, h).length / (w + h) + w * h * 0.04 + roll() * 0.25, i, w, h])).sort((a, b) => b[0] - a[0]);
      for (const [, i, w, h] of spots) {
        const [x, y] = [i % W, Math.floor(i / W)];
        const [cx, cy] = [x + w / 2, y + h / 2];
        if (x + w > W || y + h > W || left < w * h || !mine(cx, cy)) continue;
        const gained = Array.from({ length: w * h }, (_, n) => i + (n % w) + Math.floor(n / w) * W);
        if (gained.some((j) => !top.has(j) || before.nearField[j]) || at.some(([a, b]) => Math.hypot(a - cx, b - cy) < NOTCHES) || (mirrored && (Math.hypot(cy - cx, cx - cy) < NOTCHES || left < 2 * w * h))) continue;
        // Open on one side at least, down to ground within reach; the plateau goes on behind it.
        const low = lowOf(i, w, h);
        const levels = new Set(low.map(([a, b]) => before.map.level[i + b * W + a]));
        if (low.length < 3 || low.length > 2 * (w + h) - 3 || levels.size > 1) continue;
        if ((low.some(([a]) => a < 0) && low.some(([a]) => a >= w)) || (low.some(([, b]) => b < 0) && low.some(([, b]) => b >= h))) continue; // never through it: a way across, but for the stones
        const level = [...levels][0] as 0 | 1 | 2;
        const next: Shape[] = [...terrain, { shape: 'rect', from: [x, y], to: [x + w - 1, y + h - 1], level, notch: true }];
        if (mirrored) next.push({ shape: 'rect', from: [y, x], to: [y + h - 1, x + w - 1], level, notch: true });
        const g2 = ground({ ...bare, terrain: [...def.terrain, ...next] }, players);
        // Towards the open side, out of the rock's foot.
        const [ox, oy] = [low.reduce((s, [a]) => s + (a < 0 ? -1 : a >= w ? 1 : 0), 0) / low.length, low.reduce((s, [, b]) => s + (b < 0 ? -1 : b >= h ? 1 : 0), 0) / low.length];
        let group: Stone[] | undefined;
        for (let n = 0; n < 1500 && !group; n++) {
          const tried: Stone[] = [];
          const shift = 0.6 * roll();
          for (let k = 0; k < 3 + Math.floor(n / 500); k++) {
            const [type, size] = k ? side() : great();
            // The great one at the back, over the plateau's edge; the others in front of it.
            const back = k ? -shift : 0.5 * roll();
            tried.push({ type, x: round(x + 0.6 + roll() * (w - 1.2) - ox * back), z: round(y + 0.6 + roll() * (h - 1.2) - oy * back), yaw: round(roll() * 6), size: round(k ? size * 1.15 : size * 1.4) });
          }
          if (tried.some((s, k) => !isBig(s.type, s.size) || tried.some((o, l) => l < k && Math.hypot(o.x - s.x, o.z - s.z) < 0.8))) continue;
          const under = new Set(tried.flatMap((s) => tilesOf(s, g2.map)));
          if (under.size === gained.length && gained.every((j) => under.has(j))) group = tried;
        }
        if (!group) continue;
        group = group.flatMap(both);
        // The same for all who walk and build: reach, lengths and the slanted corners.
        const shut = new Uint8Array(W * W);
        for (const o of [...stones, ...group]) for (const j of g2.everywhere(tilesOf(o, g2.map))) shut[j] = 1;
        const now = g2.fieldFrom(shut);
        if (now.some((f, d) => f.some((v, j) => v !== was[d][j]))) continue;
        if (cuts.some((c, j) => free(j) && c !== Number(cutCorner(g2.map, j % W, Math.floor(j / W)) >= 0))) continue;
        const grid = new Grid({ ...g2.map, rocks: shut });
        if (cuts.some((_, j) => free(j) && !same(stood, grid, j % W, Math.floor(j / W)))) continue;
        terrain = next;
        g = g2;
        stones.push(...group);
        notches++;
        left -= w * h * (mirrored ? 2 : 1);
        for (const q of g.turns) { const [a, b] = g.turn([cx, cy], q); at.push([a, b]); if (mirrored) at.push([b, a]); }
      }
    }
  }

  // 2. The cliffs' feet, by the rule: a great stone leaning on the wall, one or two at its side.
  const spots = (): StoneSpot[] => stones.map((s) => [s.type, s.x, s.z, s.yaw, s.size]);
  const own = def.symmetry === 'auto' && players > 2 ? 'stones4' : 'stones';
  const file: MapFile = { ...bare, terrain: [...def.terrain, ...terrain], [own]: spots() };
  g = ground(file, players);
  const { map } = g;
  const shut = new Uint8Array(W * W);
  for (const s of stones) for (const i of g.everywhere(tilesOf(s, map))) shut[i] = 1;
  // The scenery's own, kept.
  const kept: [number, number][] = [...rocksFor(file, players).tiles, ...stones.map((s): [number, number] => [s.x - 0.5, s.z - 0.5])].flatMap(([x, y]) => g.turns.map((q) => g.turn([x + 0.5, y + 0.5], q)));
  const place = (x: number, y: number, dx: number, dy: number, along: number, [type, size]: [string, number], group: Set<number>): boolean => {
    const first = !group.size;
    // Its long side along the wall, a third of it in the rock's foot.
    const yaw = Math.atan2(-dy, dx) + (roll() - 0.5) * (first ? 0.9 : 3);
    const off = first ? 0.1 : 0.1 - roll() * 0.5;
    const s: Stone = { type, x: round(x + 0.5 + dx * off - dy * along), z: round(y + 0.5 + dy * off + dx * along), yaw: round(yaw), size: round(size) };
    if (!isBig(s.type, s.size) || Math.min(s.x, s.z) < 0 || Math.max(s.x, s.z) > W || !mine(s.x, s.z)) return false;
    const pair = both(s);
    const under = pair.flatMap((o) => tilesOf(o, map));
    if (under.some((i) => shut[i] && !group.has(i)) || pair.some((o) => g.refused(o, tilesOf(o, map), FEET_NARROW))) return false;
    const all = g.everywhere(under);
    if (first && all.length < under.length * g.turns.length) return false; // on its own turned copy
    const fresh = all.filter((i) => !shut[i]);
    for (const i of fresh) shut[i] = 1;
    if (!g.harmless(shut)) {
      for (const i of fresh) shut[i] = 0;
      return false;
    }
    for (const i of all) group.add(i);
    stones.push(...pair);
    return true;
  };
  // Where the cliffs take too few, the map's edge, last.
  const feet: { r: number; x: number; y: number; dx: number; dy: number }[] = [];
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const [i, j] = [y * W + x, (y + dy) * W + x + dx];
    if (Math.min(x + dx, y + dy) < 0 || Math.max(x + dx, y + dy) >= W) {
      if (Number.isFinite(g.from[0][i]) && !map.ramp[i]) feet.push({ r: 1 + roll(), x, y, dx, dy });
      continue;
    }
    if (Number.isFinite(g.from[0][i]) && map.level[j] > map.level[i] && !map.ramp[i] && !map.ramp[j] && !map.chasm?.[j]) feet.push({ r: roll(), x, y, dx, dy });
  }
  feet.sort((a, b) => a.r - b.r);
  let n = 0;
  for (const { r, x, y, dx, dy } of feet) {
    if (n >= (r < 1 ? FEET : FEET_EDGE)) break;
    if (kept.some(([a, b]) => Math.hypot(a - x - 0.5, b - y - 0.5) < APART)) continue;
    const group = new Set<number>(); // its ground: its stones may lean on each other
    if (![0, 0.3, -0.3].some((along) => place(x, y, dx, dy, along, great(), group))) continue;
    n++;
    const hand = roll() < 0.5 ? 1 : -1;
    for (const w of [hand, -hand]) for (let k = 0; k < 4; k++) if (place(x, y, dx, dy, w * (1.1 + roll() * 0.8), side(), group)) break;
    for (const q of g.turns) for (const p of mirrored ? [[x, y], [y, x]] : [[x, y]]) kept.push(g.turn([p[0] + 0.5, p[1] + 0.5], q));
  }
  return { stones: spots(), terrain, feet: n, notches };
}
