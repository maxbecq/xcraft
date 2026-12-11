import {
  Box3, BoxGeometry, DodecahedronGeometry, Group, IcosahedronGeometry, CanvasTexture, CatmullRomCurve3, CircleGeometry, Color, CylinderGeometry, DataTexture, DoubleSide, LinearFilter, type Material, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, NormalBlending, Object3D, PlaneGeometry, RepeatWrapping, RingGeometry, SRGBColorSpace, TubeGeometry, Vector3,
} from 'three';
import { type GameMap, LEVEL_HEIGHT, STEP, cutCorner, heightAt, tileAt } from '../map';
import { fogMaterial } from '../terrain';
import { gate as seenThrough } from './xray';
import { Batch, glow, rng } from './biome';
import { GLTFLoader } from './gltf';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { YAW } from '../camera';
import { fbm, isLite, picture } from './textures';
import { FLAME_W, FLAME_H, fireGrains, flameMaterial, ofFire, ownFire } from './ownfire';
import { alive, basin, churning, falling, ofLife } from './waterlife';
import { canvas2d } from './canvas';

/**
 * The ruined sanctuary's own scenery (Biome.sanctuary), all of it render only, never in the way: stairs laid over the
 * ramps, still black water in the chasms with lily pads and mist, braziers at the stairs' heads with their pools of
 * warm light, roots crawling over the walls, hanging vines, broken columns on the fallen walls, a small shrine in the
 * middle, and a low mist drifting over the whole ground.
 */
/** How far (tiles) round a tall piece a flyer is already over it: its hull's half width and a little ahead of it. */
const SKY_REACH = 3;

export class Sanctuary {
  readonly root = new Object3D();
  private readonly flames: MeshBasicMaterial;
  private readonly pools: MeshBasicMaterial;
  private readonly mists: CanvasTexture[] = [];
  private water: MeshBasicMaterial | null = null;
  /** The still water's ripples (a normal map drifting). */
  private ripples: CanvasTexture | null = null;
  /** The basins' clock: the lily pads, the ripples, the falls, their foam and drops (render/waterlife.ts). */
  private readonly lifeTime = { value: 0 };
  private time = 0;
  /** The flames' clock (render/ownfire.ts). */
  private readonly fireTime = { value: 0 };
  /** The top of the tallest stonework over each tile (world height), widened by SKY_REACH tiles: see skyline(). */
  private sky: Float32Array;
  private readonly width: number;
  private readonly height: number;

  constructor(map: GameMap, fog: DataTexture, floorY: number) {
    this.width = map.width;
    this.height = map.height;
    this.sky = new Float32Array(map.width * map.height).fill(-Infinity);
    this.root.userData.noPick = true;
    const W = map.width;
    const H = map.height;
    const rand = rng(2468);
    const chasm = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && !!map.chasm?.[y * W + x];
    const level = (x: number, y: number) => tileAt(map, x, y)?.level ?? -1;
    const ramp = (x: number, y: number) => tileAt(map, x, y)?.ramp ?? null;
    const h = (x: number, z: number) => heightAt(map, x, z);

    const b = new Batch();
    /** The scenery tall enough to hide units on the ways (the shrine, the colonnades): seen through as a gateway is. */
    const hiding = new Batch();
    /** Where pillar() builds: the colonnades' go to `hiding`. */
    let into = b;
    // Dressed blocks painted (public/textures/sanctuaire-blocs.jpg, cut from a Codex picture), with their relief.
    const [blockMap, blockRelief] = [picture('sanctuaire-blocs', true), picture('sanctuaire-blocs-n', false)];
    const stoneMat = (c: number) => new MeshStandardMaterial({ color: c, roughness: 0.95, map: blockMap, normalMap: blockRelief });
    const stones = [0x6c8a88, 0x5f7c7b, 0x7a9593].map(stoneMat);
    const darkStone = stoneMat(0x4b6566);
    const bronze = new MeshStandardMaterial({ color: 0x3a3226, roughness: 0.55, metalness: 0.6 });
    const ember = new MeshBasicMaterial({ map: coalTexture() });
    const wood = new MeshStandardMaterial({ color: 0x2f2a1f, roughness: 1, flatShading: true });
    const leaves = new MeshStandardMaterial({ color: 0x46703a, map: vineTexture(), alphaTest: 0.45, side: DoubleSide, roughness: 1 });
    // lily pads, painted, turning slowly on the water, a few in flower (the user, backlog 243)
    const pad = alive(new MeshStandardMaterial({ color: 0x739e5e, map: padTexture(), roughness: 0.6 }), this.lifeTime, 'pad');
    const lotus = alive(new MeshStandardMaterial({ color: 0xf4d6e0, emissive: 0x3c1c28, roughness: 0.6, side: DoubleSide }), this.lifeTime, 'pad');
    const heart = alive(new MeshBasicMaterial({ color: 0xf2d46a }), this.lifeTime, 'pad');
    const lifeRand = rng(97531); // the flowers' own draw: the rest of the scenery does not move
    /** A lily pad afloat at (x, y, z) turned by yaw, now and then in flower. */
    const lily = (r: number, x: number, y: number, z: number, yaw: number) => {
      b.add(ofLife(new CircleGeometry(r, 12, 0.4, Math.PI * 2 - 0.4), x, y, z), pad, x, y, z, yaw, -Math.PI / 2);
      if (lifeRand() > 0.22) return;
      const s = 0.8 + lifeRand() * 0.5;
      const [fx, fz] = [x + Math.cos(yaw) * r * 0.2, z - Math.sin(yaw) * r * 0.2];
      b.add(ofLife(new CylinderGeometry(0.085 * s, 0.03 * s, 0.07 * s, 8, 1, true), x, y, z), lotus, fx, y + 0.04 * s, fz, yaw);
      b.add(ofLife(new CylinderGeometry(0.05 * s, 0.02 * s, 0.09 * s, 6, 1, true), x, y, z), lotus, fx, y + 0.05 * s, fz, yaw + 0.5);
      b.add(ofLife(new CylinderGeometry(0.018 * s, 0.018 * s, 0.03 * s, 6), x, y, z), heart, fx, y + 0.08 * s, fz);
    };
    this.flames = flameMaterial(this.fireTime);
    this.pools = ownFire(glow(0xff7a22, 0.38), this.fireTime);
    this.pools.fog = false;

    // --- stairs over the ramps: two steps a tile, each a slab laid flat at the slope's height, a few fallen or chipped
    /** Braziers: where, and the height they stand on when it is not the ground's (a building's top). */
    const fires: [number, number, number?][] = [];
    for (let ty = 0; ty < H; ty++) {
      for (let tx = 0; tx < W; tx++) {
        const d = ramp(tx, ty);
        if (!d) continue;
        const [dx, dy] = STEP[d];
        for (let k = 0; k < 2; k++) {
          // Along the ramp, from its low end (s = 0) to its high end (s = 1) across this tile.
          const s0 = k / 2;
          const s1 = (k + 1) / 2;
          const at = (s: number) => [tx + 0.5 + dx * (s - 0.5), ty + 0.5 + dy * (s - 0.5)] as const;
          const [ax, az] = at(s0);
          const [cx, cz] = at(s1);
          const top = h(cx, cz) + 0.02;
          const bottom = h(ax, az) - 0.25;
          const r = rand();
          const chip = r < 0.08 ? 0.15 + rand() * 0.25 : 0; // a broken end
          const sunk = r > 0.9 ? 0.06 : 0;
          const across = 1 - chip;
          const off = (rand() < 0.5 ? -1 : 1) * chip * 0.5;
          const g = bigBlocks(dx ? 0.5 : across, top - bottom, dx ? across : 0.5);
          const mx = (ax + cx) / 2 + (dy ? off : 0);
          const mz = (az + cz) / 2 + (dx ? off : 0);
          b.add(g, stones[Math.floor(rand() * stones.length)], mx, (top + bottom) / 2 - sunk, mz);
        }
        // Braziers beside the stairs' head (the high end), on the higher ground either side.
        const step = map.rampStep[ty * W + tx];
        if (step === 0) {
          for (const side of [-1, 1]) {
            const [px, py] = [tx + dy * side, ty + dx * side];
            if (ramp(px, py) || chasm(px, py)) continue;
            const [fx, fy] = [tx + dx + dy * side, ty + dy + dx * side];
            if (!ramp(fx, fy) && !chasm(fx, fy) && level(fx, fy) >= 0) fires.push([fx + 0.5 - dy * side * 0.1, fy + 0.5 - dx * side * 0.1]);
          }
        }
      }
    }

    // --- the ground nobody can reach: ruined temples, statues, giant stumps and their roots
    const patina = new MeshStandardMaterial({ color: 0x5d8574, roughness: 0.8, metalness: 0.2 });
    // Where units can go: from every base, over level ground and up or down the ramps.
    const walked = new Uint8Array(W * H);
    const todo: number[] = [];
    for (const st of map.sites ?? []) {
      const i = (st.hq[1] + 2) * W + st.hq[0] + 2;
      if (!walked[i]) (walked[i] = 1), todo.push(i);
    }
    while (todo.length) {
      const i = todo.pop()!;
      const [x, y] = [i % W, Math.floor(i / W)];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [nx, ny] = [x + dx, y + dy];
        const j = ny * W + nx;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || walked[j] || chasm(nx, ny)) continue;
        const [lo, hi] = [level(x, y), level(nx, ny)];
        if (lo === hi || (ramp(x, y) && hi === lo + 1) || (ramp(nx, ny) && lo === hi + 1)) (walked[j] = 1), todo.push(j);
      }
    }
    const seen = new Uint8Array(W * H);
    /** The ground nobody reaches, each piece with the room its temple or stump keeps round its heart. */
    const wild: { tiles: [number, number][]; cx: number; cz: number; keep: number; depth: Map<number, number> }[] = [];
    /** Rooms kept clear of the scatter (x0, z0, x1, z1): the basins. */
    const clear: [number, number, number, number][] = [];
    /** Raised basins to fill once the water's material is made: centre, width, depth. */
    const tanks: [number, number, number, number][] = [];
    let raised = 0;
    let big = 0;
    /** Work for the buildings that needs the scatter's trees and rocks, done once those are made. */
    const later: (() => void)[] = [];
    /** The pyramids to place once their model is loaded: centre x, ground height, centre z, half its footprint. */
    const pyramids: [number, number, number, number][] = [];
    /** Round basins' water: centre, height, radius. */
    const rounds: [number, number, number, number][] = [];
    const off = (x: number, y: number) => x < 0 || y < 0 || x >= W || y >= H || walked[y * W + x] || chasm(x, y) || ramp(x, y);
    const isle = (inside: Set<number>) => inside.has(Math.floor(H / 2) * W + Math.floor(W / 2)) && level(Math.floor(W / 2), Math.floor(H / 2)) === 2;
    for (let ty = 0; ty < H; ty++) {
      for (let tx = 0; tx < W; tx++) {
        if (seen[ty * W + tx] || off(tx, ty)) continue;
        const lv = level(tx, ty);
        const tiles: [number, number][] = [];
        const stack: [number, number][] = [[tx, ty]];
        seen[ty * W + tx] = 1;
        while (stack.length) {
          const [x, y] = stack.pop()!;
          tiles.push([x, y]);
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const [nx, ny] = [x + dx, y + dy];
            if (off(nx, ny) || seen[ny * W + nx] || level(nx, ny) !== lv) continue;
            seen[ny * W + nx] = 1;
            stack.push([nx, ny]);
          }
        }
        // its heart: the tile deepest inside, peeled ring by ring from the rim
        const inside = new Set(tiles.map(([x, y]) => y * W + x));
        const depth = new Map<number, number>();
        let front = [...inside].filter((k) => [1, -1, W, -W].some((o) => !inside.has(k + o)));
        for (const k of front) depth.set(k, 1);
        for (let d = 2; front.length; d++) {
          const next: number[] = [];
          for (const k of front) for (const o of [1, -1, W, -W]) if (inside.has(k + o) && !depth.has(k + o)) depth.set(k + o, d), next.push(k + o);
          front = next;
        }
        let [heart, far] = [front[0] ?? tiles[0][1] * W + tiles[0][0], 0];
        for (const [k, d] of depth) if (d > far) [heart, far] = [k, d];
        const [cx, cz] = [(heart % W) + 0.5, Math.floor(heart / W) + 0.5];
        wild.push({ tiles, cx, cz, keep: far >= 5 ? Math.min(far - 0.5, 6) : far >= 3 ? 1.6 : 0, depth });
        // the big pieces each a building, in turn a stepped pyramid, a palace in terraces, a pyramid, a temple; the
        // small ones a basin or a dead giant
        const r = Math.min(far - 1.8, 5);
        // the island in the middle keeps its own shrine (below), uncluttered
        if (isle(inside)) {
          wild.pop();
          continue;
        }
        if (far >= 5) [pyramid, nave, temple, pyramid, palace, gate, rounded, palace][big++ % 8](cx, cz, r, fires);
        else if (far >= 3 && raised++ % 2) tank(cx, cz, 2 * far - 2.4, 2 * far - 2.8);
        else if (far >= 3) {
          stump(cx - 0.6, cz - 0.4, far - 1);
          statue(cx + far * 0.25, cz + far * 0.3, 0.8);
        }
      }
    }

    // --- the wild high ground: thick with boulders, trees, bushes and the tops of half-buried ruins, round its temple
    const rockMat = new MeshStandardMaterial({ color: 0x4c554f, roughness: 1, flatShading: true });
    const boulder = (x: number, z: number, s: number) => {
      const geo = new DodecahedronGeometry(s, 0);
      geo.scale(1, 0.55 + rand() * 0.4, 0.8 + rand() * 0.4);
      b.add(geo, rockMat, x, h(x, z) + s * 0.25, z, rand() * 6, rand() * 0.5, rand() * 0.5);
    };
    /**
     * An old gnarled tree, as painted (public/textures/sanctuaire-arbre-N.png, cut from a Codex picture): an upright card
     * turned to the fixed camera and leaning back a little, its foot on the ground.
     */
    const treeCards = [0, 1, 2].map((n) => {
      const t = picture(`sanctuaire-arbre-${n}`, true, 1, 'png');
      return new MeshStandardMaterial({ map: t, color: 0xe6eee8, alphaTest: 0.5, side: DoubleSide, roughness: 1 });
    });
    const treeAspect = [448 / 512, 487 / 512, 483 / 512];
    // Few and apart (the user, 2026-12-06: too many trunks): a scattered tree only where no other stands within 6 tiles.
    const planted: [number, number][] = [];
    const room = (x: number, z: number) => !planted.some(([a, c]) => Math.hypot(a - x, c - z) < 6);
    const oldTree = (x: number, z: number, s: number, kind = Math.floor(rand() * 3)) => {
      planted.push([x, z]);
      const hgt = 4.6 * s;
      const g = new PlaneGeometry(hgt * treeAspect[kind], hgt).translate(0, hgt / 2 - 0.12 * s, 0);
      if (rand() < 0.5) g.scale(-1, 1, 1);
      b.add(g, treeCards[kind], x, h(x, z), z, YAW, -0.3);
    };
    const shrub = new MeshStandardMaterial({ color: 0x33492e, roughness: 1, flatShading: true });
    // A fern clump: three crossed cards of fronds, a dark tuft at their foot.
    const fern = new MeshStandardMaterial({ map: fernTexture(), color: 0x7a9c62, alphaTest: 0.5, side: DoubleSide, roughness: 1 });
    const bush = (x: number, z: number, s: number) => {
      const y = h(x, z);
      const a0 = rand() * 3;
      for (let k = 0; k < 3; k++) b.add(new PlaneGeometry(s * 3.2, s * 1.9).translate(0, s * 0.85, 0), fern, x, y, z, a0 + (k * Math.PI) / 3, (rand() - 0.5) * 0.25);
      b.add(new IcosahedronGeometry(s * 0.45, 0).scale(1, 0.5, 1), shrub, x, y + s * 0.1, z, rand() * 6);
    };
    // Basins in the forest of the big pieces, on their flat deep ground, away from the building and from each other.
    for (const piece of wild) {
      if (piece.tiles.length < 30) continue;
      // near the rim first (the depth map goes outward in), where the ways see them
      let left = Math.min(14, 1 + Math.floor(piece.tiles.length / 110));
      for (const [k, d] of piece.depth) {
        if (!left || d < 3 || rand() > 0.3) continue;
        const [x, z] = [(k % W) + 0.5, Math.floor(k / W) + 0.5];
        if (Math.max(Math.abs(x - piece.cx), Math.abs(z - piece.cz)) < piece.keep + d + 1) continue;
        if (clear.some(([a, c, e, f]) => x > a - 4 && x < e + 4 && z > c - 4 && z < f + 4)) continue;
        const [w, dd] = [Math.min(2 * d - 1.8, 5.2), Math.min(2 * d - 2.4, 4.4)];
        tank(x, z, w, dd);
        left--;
      }
    }
    for (const piece of wild) {
      for (const [x, y] of piece.tiles) {
        const [px, pz] = [x + 0.2 + rand() * 0.6, y + 0.2 + rand() * 0.6];
        if (Math.max(Math.abs(px - piece.cx), Math.abs(pz - piece.cz)) < piece.keep) continue;
        if (clear.some(([a, c, e, f]) => px > a - 0.5 && px < e + 0.5 && pz > c - 0.5 && pz < f + 0.5)) continue;
        const r = rand();
        // few stones: bushes and ferns mostly, an old tree now and then, the tops of ruins; clumps rather than an even field
        if (r < 0.02 && room(px, pz)) oldTree(px, pz, 0.75 + rand() * 0.5);
        else if (r < 0.1) boulder(px, pz, 0.25 + rand() * 0.4);
        else if (r < 0.36 && fbm(px / W, pz / H, 3, 6, 151) > 0.45) bush(px, pz, 0.2 + rand() * 0.3);
        else if (r < 0.44) {
          // The top of a ruin showing through: a leaning column drum, a corner of wall.
          const tall = 0.5 + rand() * 0.8;
          if (rand() < 0.5) b.add(new CylinderGeometry(0.22, 0.25, tall, 8), stones[Math.floor(rand() * 3)], px, h(px, pz) + tall * 0.35, pz, 0, (rand() - 0.5) * 0.5, (rand() - 0.5) * 0.5);
          else b.add(bigBlocks(0.9, tall, 0.3), darkStone, px, h(px, pz) + tall * 0.35, pz, rand() * 3, (rand() - 0.5) * 0.2, 0);
        }
      }
    }

    const nearBase = (x: number, y: number) => (map.sites ?? []).some((st) => Math.abs(st.hq[0] + 2 - x) < 9 && Math.abs(st.hq[1] + 2 - y) < 9);
    for (const job of later) job();

    // --- strange colonnades along the ways: on the wild ground's rim above a path, a pillar every third tile, square and
    // widening upward, banded, a stepped capital; some broken, pairs of whole ones joined by a lintel into a portico
    const hash = (x: number, y: number) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0;
    // whole only four in ten; the rest beheaded, broken to a stump or fallen beside its stump
    const whole = (x: number, y: number) => hash(x, y) % 100 >= 60;
    const ruin = (x: number, y: number) => (hash(x, y) % 100 >= 60 ? 0 : hash(x, y) % 100 >= 35 ? 1 : hash(x, y) % 100 >= 15 ? 2 : 3);
    const rimOf = (x: number, y: number, dx: number, dy: number) => {
      const [nx, ny] = [x + dx, y + dy];
      return !off(x, y) && nx >= 0 && ny >= 0 && nx < W && ny < H && walked[ny * W + nx] && !ramp(nx, ny) && level(x, y) > level(nx, ny);
    };
    into = hiding;
    for (const piece of wild) {
      for (const [x, y] of piece.tiles) {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const along = dx ? y : x;
          if (along % 3 || !rimOf(x, y, dx, dy) || nearBase(x, y)) continue;
          const hv = hash(x * 3 + dx, y * 5 + dy);
          // gaps in the row, a statue or a fern in a pillar's place now and then, the place shifted along the rim
          if (hv % 10 < 2) continue;
          const slip = ((hv >> 8) % 7 - 3) * 0.12;
          const [px, pz] = [x + 0.5 + dx * 0.22 + Math.abs(dy) * slip, y + 0.5 + dy * 0.22 + Math.abs(dx) * slip];
          const foot = h(px, pz);
          // a brazier between two pillars now and then, warm over the cold way, at no regular step
          if ((hv >> 4) % 9 === 0 && rimOf(x + Math.abs(dy) * 2, y + Math.abs(dx) * 2, dx, dy)) fires.push([px + Math.abs(dy) * 1.5 + dx * 0.05, pz + Math.abs(dx) * 1.5 + dy * 0.05, h(px + Math.abs(dy) * 1.5, pz + Math.abs(dx) * 1.5)]);
          if (hv % 10 === 2) {
            statue(px, pz, 0.55 + rand() * 0.2);
            continue;
          }
          if (hv % 10 === 3) {
            bush(px, pz, 0.3 + rand() * 0.15);
            continue;
          }
          const ok = whole(x, y);
          pillar(px, pz, foot, ok ? 2.3 : 1.2 + rand() * 1.0, ok, (hv >> 12) % 3, ruin(x, y), dx ? Math.PI / 2 : 0);
          // a lintel to the next one along, both whole and on one level: a portico
          const [qx, qy] = [x + Math.abs(dy) * 3, y + Math.abs(dx) * 3];
          if (ok && whole(qx, qy) && hash(qx * 3 + dx, qy * 5 + dy) % 10 >= 4 && [1, 2, 3].every((t) => rimOf(x + Math.abs(dy) * t, y + Math.abs(dx) * t, dx, dy)) && level(qx, qy) === level(x, y) && !nearBase(qx, qy) && ((x * 7 + y * 13) % 5) < 3) {
            const [mx, mz] = [px + Math.abs(dy) * 1.5, pz + Math.abs(dx) * 1.5];
            hiding.add(bigBlocks(dy ? 3.5 : 0.62, 0.34, dx ? 3.5 : 0.62), stones[1], mx, foot + 2.3 + 0.62, mz);
            hiding.add(bigBlocks(dy ? 2.4 : 0.5, 0.16, dx ? 2.4 : 0.5), darkStone, mx, foot + 2.3 + 0.87, mz);
          }
        }
      }
    }
    into = b;

    // --- along the ways: at every wall's foot (where no body walks: map.ts CLIFF_FOOT), stones, bushes and ferns; at the
    // map's edges trees and boulders; none near a base's headquarters
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (chasm(x, y) || ramp(x, y) || nearBase(x, y)) continue;
        const lv = level(x, y);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (level(x + dx, y + dy) <= lv || ramp(x + dx, y + dy) || rand() > 0.55) continue;
          const along = (rand() - 0.5) * 0.8;
          const [px, pz] = [x + 0.5 + dx * 0.3 + dy * along, y + 0.5 + dy * 0.3 + dx * along];
          const r = rand();
          if (r < 0.15) boulder(px, pz, 0.15 + rand() * 0.22);
          else if (r < 0.75) bush(px, pz, 0.14 + rand() * 0.16);
          else b.add(bigBlocks(0.4, 0.22, 0.3), stones[Math.floor(rand() * 3)], px, h(px, pz) + 0.1, pz, rand() * 6, 0.3, 0.2);
        }
        if ((x < 2 || y < 2 || x >= W - 2 || y >= H - 2) && rand() < 0.3) {
          const [px, pz] = [x + rand(), y + rand()];
          if (rand() < 0.05 && room(px, pz)) oldTree(px, pz, 0.6 + rand() * 0.4);
          else boulder(px, pz, 0.3 + rand() * 0.4);
        }
      }
    }

    // --- the ground by height over the paving: bare up top, moss and rubble on the shelves, earth and mud below, grass
    // by the water; the paving left bare round the bases
    const zone = (hex: number, kind: number) => new MeshStandardMaterial({ map: zoneTexture(kind), color: hex, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 - kind });
    const grass = zone(0x46603a, 1);
    const near = (x: number, y: number, r: number, f: (x: number, y: number) => boolean) => {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (f(x + dx, y + dy)) return true;
      return false;
    };
    for (let y = 0; y < H; y += 2) {
      for (let x = 0; x < W; x += 2) {
        if (chasm(x, y) || ramp(x, y) || nearBase(x - 2, y - 2) && nearBase(x + 2, y + 2)) continue;
        const n = fbm(x / W, y / H, 4, 5, 141);
        const m = fbm(x / W, y / H, 3, 9, 143);
        const wet = near(x, y, 3, chasm);
        // one ground a height: the paving whole up top, broken and mossed on the shelves, earth and mud below; the wild
        // ground a forest floor
        const lv = level(x, y);
        // paving almost everywhere: moss only at the walls' feet and by the water, a little rubble; the wild ground
        // half overgrown
        const foot = near(x, y, 1, (a, c) => level(a, c) > lv || chasm(a, c));
        const mat = !walked[y * W + x] ? (n < 0.4 ? grass : null)
          : (wet || foot) && m > 0.4 ? grass
          : null;
        if (!mat) continue;
        const s = (walked[y * W + x] ? 2.6 : 4.5) + rand() * 1.6;
        b.add(new PlaneGeometry(s, s), mat, x + 1, h(x + 1, y + 1) + 0.012, y + 1, rand() * 6.28, -Math.PI / 2);
      }
    }

    // --- the start plateaus: statues, braziers and broken columns on their cut corners (drawn cut, never built on), a
    // mosaic laid in the paving away from the headquarters, moss between the flagstones
    const mosaic = new MeshStandardMaterial({ map: mosaicTexture(), transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 });
    const moss = new MeshStandardMaterial({ map: mossTexture(), color: 0x6f8f48, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 });
    for (const site of map.sites ?? []) {
      if (!site.start) continue;
      const [hx, hz] = [site.hq[0] + 2, site.hq[1] + 2];
      const lv = level(Math.floor(hx), Math.floor(hz));
      const inside = new Set<number>();
      const stack: [number, number][] = [[Math.floor(hx), Math.floor(hz)]];
      inside.add(stack[0][1] * W + stack[0][0]);
      while (stack.length) {
        const [x, y] = stack.pop()!;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const [nx, ny] = [x + dx, y + dy];
          const k = ny * W + nx;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H || inside.has(k) || level(nx, ny) !== lv || ramp(nx, ny) || Math.max(Math.abs(nx - hx), Math.abs(ny - hz)) > 20) continue;
          inside.add(k);
          stack.push([nx, ny]);
        }
      }
      const tiles = [...inside].map((k): [number, number] => [k % W, Math.floor(k / W)]);
      // Its cut corners, by the cliff's run; none at a stair's head (its own braziers are there).
      const cuts = tiles.filter(([x, y]) => cutCorner(map, x, y) >= 0).sort((a, c) => Math.atan2(a[1] - hz, a[0] - hx) - Math.atan2(c[1] - hz, c[0] - hx));
      cuts.forEach(([x, y]) => {
        let nearRamp = false;
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (ramp(x + dx, y + dy)) nearRamp = true;
        if (nearRamp) return;
        const [cdx, cdz] = [[-1, -1], [1, -1], [1, 1], [-1, 1]][cutCorner(map, x, y)];
        const [px, pz] = [x + 0.5 - cdx * 0.22, y + 0.5 - cdz * 0.22];
        // in no set order (the user, 2026-12-06: too repetitive): a statue, a brazier, a pillar whole or ruined, a fern,
        // or nothing
        const r = rand();
        if (r < 0.17) statue(px, pz, 0.55 + rand() * 0.15);
        else if (r < 0.37) fires.push([px, pz]);
        else if (r < 0.67) {
          const st = rand() < 0.3 ? 0 : 1 + Math.floor(rand() * 3);
          pillar(px, pz, h(px, pz), 1.6 + rand() * 0.6, st === 0, Math.floor(rand() * 3), st, rand() * 6);
        }
        else if (r < 0.82) bush(px, pz, 0.25 + rand() * 0.15);
      });
      // The mosaic: inside the plateau, well off the headquarters, nearest the plateau's middle.
      const [mx, mz] = [tiles.reduce((a, t) => a + t[0], 0) / tiles.length, tiles.reduce((a, t) => a + t[1], 0) / tiles.length];
      const room = ([x, y]: [number, number]) => {
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (!inside.has((y + dy) * W + x + dx)) return false;
        return Math.max(Math.abs(x + 0.5 - hx), Math.abs(y + 0.5 - hz)) >= 6.5;
      };
      const spot = tiles.filter(room).sort((a, c) => Math.hypot(a[0] - mx, a[1] - mz) - Math.hypot(c[0] - mx, c[1] - mz))[0];
      if (spot) b.add(new PlaneGeometry(5.5, 5.5), mosaic, spot[0] + 0.5, h(spot[0] + 0.5, spot[1] + 0.5) + 0.02, spot[1] + 0.5, rand() * 6.28, -Math.PI / 2);
      for (let n = 0; n < 10; n++) {
        const [x, y] = tiles[Math.floor(rand() * tiles.length)];
        const s = 1.4 + rand() * 2.2;
        b.add(new PlaneGeometry(s, s), moss, x + rand(), h(x + 0.5, y + 0.5) + 0.015, y + rand(), rand() * 6.28, -Math.PI / 2);
      }
    }

    /**
     * A pillar of the old cult: square, widening upward, two bands, a stepped capital; or ruined (`state`): 1 beheaded,
     * its top broken off aslant and its capital lying at its foot; 2 broken to a stump, rubble round it; 3 fallen, a
     * stump and its drums lying in a row beside it along `fall`.
     */
    function pillar(x: number, z: number, y: number, tall: number, whole: boolean, kind = 0, state = whole ? 0 : 2, fall = 0): void {
      into.add(bigBlocks(0.66, 0.24, 0.66), darkStone, x, y + 0.12, z);
      const stand = state === 0 ? tall : state === 1 ? tall * 0.75 : state === 2 ? 0.5 + rand() * 0.6 : 0.35 + rand() * 0.3;
      const lean = state === 0 && rand() < 0.25 ? (rand() - 0.5) * 0.16 : 0;
      if (kind === 1) {
        // drums stacked, thick and thin in turn, like scales
        for (let k = 0, t = 0; t < stand - 0.05; k++, t += 0.34) into.add(new CylinderGeometry(k % 2 ? 0.22 : 0.3, k % 2 ? 0.3 : 0.24, Math.min(0.34, stand - t), 8), stones[k % 3], x, y + 0.24 + t + Math.min(0.34, stand - t) / 2, z, 0, lean, lean * 0.5);
      } else if (kind === 2) {
        // a slender pier with a pinnacle
        into.add(bigBlocks(0.28, stand, 0.28), stones[Math.floor(rand() * 3)], x, y + 0.24 + stand / 2, z, 0, lean);
        if (state === 0) into.add(new CylinderGeometry(0, 0.22, 0.7, 4), darkStone, x, y + 0.24 + stand + 0.35, z, Math.PI / 4);
      } else {
        const shaft = new CylinderGeometry(0.3, 0.2, stand, 4, 1);
        shaft.rotateY(Math.PI / 4);
        into.add(shaft, stones[Math.floor(rand() * 3)], x, y + 0.24 + stand / 2, z, 0, lean, lean * 0.5);
      }
      for (const f of [0.33, 0.66]) if (kind !== 1 && stand > tall * f) into.add(bigBlocks(0.42, 0.1, 0.42), darkStone, x, y + 0.24 + tall * f, z);
      if (state === 0) {
        into.add(bigBlocks(0.56, 0.14, 0.56), darkStone, x, y + 0.31 + stand, z, 0, lean);
        into.add(bigBlocks(0.72, 0.16, 0.72), stones[2], x, y + 0.46 + stand, z, 0, lean);
        return;
      }
      // the break: a jagged block tilted on the top
      into.add(bigBlocks(0.34, 0.22, 0.3), stones[Math.floor(rand() * 3)], x + (rand() - 0.5) * 0.08, y + 0.24 + stand + 0.02, z, rand() * 6, 0.45, 0.3);
      if (state === 1) into.add(bigBlocks(0.72, 0.16, 0.72), stones[2], x + 0.7 + rand() * 0.3, y + 0.1, z + (rand() - 0.5) * 0.8, rand() * 6, 0.35, 0.1);
      if (state === 3) {
        // its drums down along the rim, rolled a little apart
        const [ux, uz] = [Math.cos(fall), -Math.sin(fall)];
        for (let k = 0, d = 0.75; k < 3; k++, d += 0.62 + rand() * 0.25) into.add(new CylinderGeometry(0.24, 0.26, 0.55, 8), stones[k % 3], x + ux * d + (rand() - 0.5) * 0.15, y + 0.25, z + uz * d + (rand() - 0.5) * 0.15, fall + (rand() - 0.5) * 0.4, 0, Math.PI / 2);
      }
      for (let n = 0; n < 2; n++) into.add(bigBlocks(0.3, 0.26, 0.3), stones[Math.floor(rand() * 3)], x + (rand() - 0.5) * 1.2, y + 0.11, z + (rand() - 0.5) * 1.2, rand() * 6, rand(), rand());
    }

    /** A building's terrace: a sloped (talud) mass, square in plan, and its band (tablero) on top. */
    function terrace(cx: number, cz: number, hw: number, hd: number, y: number, tall: number, mat: MeshStandardMaterial): void {
      const g = new CylinderGeometry(Math.SQRT1_2, Math.SQRT1_2 * 1.18, 1, 4, 1);
      g.rotateY(Math.PI / 4);
      g.scale(hw * 2 * 0.85, tall, hd * 2 * 0.85);
      b.add(g, mat, cx, y + tall / 2, cz);
      b.add(bigBlocks(hw * 2 * 0.86, 0.16, hd * 2 * 0.86), darkStone, cx, y + tall + 0.08, cz);
    }

    /** A stair up a building's front (+z, towards the camera): from the ground at z0 up to `rise` at z1. */
    function stair(x: number, z0: number, z1: number, y: number, rise: number, width: number, step = 0.24): void {
      const n = Math.max(2, Math.round(rise / step));
      const dz = (z0 - z1) / n;
      for (let i = 0; i < n; i++) {
        const top = (rise * (i + 1)) / n;
        const z = z0 - dz * (i + 0.5);
        b.add(bigBlocks(width + 0.5, top - 0.06, dz), darkStone, x, y + (top - 0.06) / 2, z);
        b.add(bigBlocks(width, 0.1, dz * 1.02), stones[0], x, y + top - 0.05, z);
      }
    }

    /** A little shrine on a building's top: thick walls, a dark doorway to the front, a roof in steps and a crest. */
    function shrine(cx: number, cz: number, y: number, s: number): void {
      const wall = (w: number, hh: number, d: number, x: number, z: number) => b.add(bigBlocks(w, hh, d), stones[Math.floor(rand() * 3)], x, y + hh / 2, z);
      wall(2 * s, 1.5, 0.35, cx, cz - s + 0.17);
      wall(0.35, 1.5, 2 * s, cx - s + 0.17, cz);
      wall(0.35, 1.5, 2 * s, cx + s - 0.17, cz);
      wall(s * 0.7, 1.5, 0.35, cx - s * 0.65, cz + s - 0.17);
      wall(s * 0.7, 1.5, 0.35, cx + s * 0.65, cz + s - 0.17);
      b.add(bigBlocks(2 * s + 0.3, 0.24, 2 * s + 0.3), darkStone, cx, y + 1.62, cz);
      b.add(bigBlocks(2 * s - 0.3, 0.3, 2 * s - 0.3), stones[1], cx, y + 1.89, cz);
      for (let t = -s + 0.4; t <= s - 0.3; t += 0.55) b.add(bigBlocks(0.22, 0.34, 0.22), stones[2], cx + t, y + 2.2, cz);
    }

    /**
     * A stepped pyramid: the model made with Rodin from a Codex picture (public/models/sanctuaire-pyramide.glb, placed
     * once loaded, its stair to the front, +z), braziers and statues at its stair's foot, a corner's blocks fallen.
     */
    function pyramid(cx: number, cz: number, r: number, fires: [number, number, number?][]): void {
      const y0 = h(cx, cz);
      pyramids.push([cx, y0, cz, r]);
      // the draws the drawn pyramid made (its shrine's walls), kept so the scenery after it stays where it was
      for (let n = 0; n < 5; n++) rand();
      fires.push([cx - 2.2, cz + r - 0.3], [cx + 2.2, cz + r - 0.3]);
      statue(cx - 1.6, cz + r + 0.5, 0.6);
      statue(cx + 1.6, cz + r + 0.5, 0.6);
      for (let n = 0; n < 6; n++) b.add(bigBlocks(0.5, 0.35, 0.4), stones[Math.floor(rand() * 3)], cx + r * 0.8 + rand() * 0.8, y0 + 0.18, cz - r * 0.8 + rand() * 0.8, rand() * 6, rand() * 0.5, rand() * 0.5);
    }

    /** A palace in terraces: three platforms at three heights, stairs between them, a portico on the second, a shrine up top. */
    function palace(cx: number, cz: number, r: number, fires: [number, number, number?][]): void {
      const y0 = h(cx, cz);
      const parts: [number, number, number, number, number][] = [
        [cx - r * 0.3, cz + r * 0.25, r * 0.7, r * 0.6, 0.8],
        [cx + r * 0.3, cz - r * 0.2, r * 0.6, r * 0.55, 1.7],
        [cx - r * 0.15, cz - r * 0.45, r * 0.4, r * 0.3, 2.6],
      ];
      parts.forEach(([x, z, hw, hd, tall], i) => {
        terrace(x, z, hw, hd, y0, tall, stones[i]);
        // a parapet in merlons round its top
        for (let t = -hw * 0.8; t <= hw * 0.8; t += 0.7) if (rand() < 0.75) b.add(bigBlocks(0.4, 0.3, 0.25), darkStone, x + t, y0 + tall + 0.31, z - hd * 0.82);
        for (let t = -hd * 0.8; t <= hd * 0.8; t += 0.7) if (rand() < 0.75) b.add(bigBlocks(0.25, 0.3, 0.4), darkStone, x + hw * 0.82, y0 + tall + 0.31, z + t);
      });
      const [a, c, d] = parts;
      stair(a[0], a[1] + a[3] + 0.1, a[1] + a[3] * 0.5, y0, a[4] + 0.16, 1.2);
      stair(c[0] + c[2] * 0.4, c[1] + c[3] + 0.05, c[1] + c[3] * 0.6, y0 + 0.01, c[4] + 0.16, 1);
      for (let t = -c[2] * 0.6; t <= c[2] * 0.6 + 0.01; t += 1.2) pillar(c[0] + t, c[1] + c[3] * 0.45, y0 + c[4] + 0.16, 1.5, true);
      b.add(bigBlocks(c[2] * 1.3 + 0.6, 0.3, 0.6), stones[1], c[0], y0 + c[4] + 0.16 + 2.12, c[1] + c[3] * 0.45);
      shrine(d[0], d[1], y0 + d[4] + 0.16, Math.min(d[2], d[3]) * 0.8);
      fires.push([a[0] - 1, a[1] + a[3] * 0.4, y0 + a[4] + 0.16], [a[0] + 1, a[1] + a[3] * 0.4, y0 + a[4] + 0.16]);
    }

    /** A raised basin: a stone tank, its rim on posts, black water inside with lily pads (filled with the chasms' water). */
    function tank(x: number, z: number, w: number, d: number): void {
      const y = h(x, z);
      clear.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2]);
      tanks.push([x, z, w, d]);
      for (const [ox, oz, ww, dd] of [[0, -d / 2, w, 0.32], [0, d / 2, w, 0.32], [-w / 2, 0, 0.32, d], [w / 2, 0, 0.32, d]]) b.add(bigBlocks(ww, 0.42, dd), stones[Math.floor(rand() * 3)], x + ox, y + 0.21, z + oz);
      for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.add(bigBlocks(0.48, 0.7, 0.48), darkStone, x + (ox * w) / 2, y + 0.35, z + (oz * d) / 2);
      if (rand() < 0.5) statue(x - w / 2 - 0.1, z - d / 2 - 0.1, 0.55);
      else fires.push([x + w / 2 + 0.05, z + d / 2 + 0.05, y + 0.7]);
    }

    /** A round basin: a dais in rings stepping up, black water in its bowl, standing stones round it, a stair at the front. */
    function rounded(cx: number, cz: number, r: number, fires: [number, number, number?][]): void {
      const y = h(cx, cz);
      const R = Math.min(r, 4.6);
      for (let i = 0; i < 3; i++) b.add(new CylinderGeometry(R - i * 0.6, R - i * 0.6 + 0.05, 0.24 * (i + 1), 28), [darkStone, stones[0], stones[2]][i], cx, y + 0.12 * (i + 1), cz);
      const top = y + 0.72;
      b.add(new CylinderGeometry(R - 1.6, R - 1.6, 0.3, 28, 1, true), darkStone, cx, top + 0.1, cz);
      rounds.push([cx, cz, top + 0.18, R - 1.65]);
      clear.push([cx - R, cz - R, cx + R, cz + R]);
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2 + 0.31;
        if (Math.abs(a - Math.PI / 2) < 0.4) continue; // the stair's gap, at the front
        const [sx, sz] = [cx + Math.cos(a) * (R + 0.5), cz + Math.sin(a) * (R + 0.5)];
        const tall = k % 3 ? 1.2 + rand() * 0.6 : 0.5;
        b.add(bigBlocks(0.4, tall, 0.26), stones[k % 3], sx, h(sx, sz) + tall / 2, sz, -a, (rand() - 0.5) * 0.12, 0);
      }
      stair(cx, cz + R + 0.3, cz + R - 0.9, y, 0.72, 1.4);
      fires.push([cx - 1.2, cz + R + 0.6], [cx + 1.2, cz + R + 0.6]);
    }

    /** A roofless nave: two rows of slender piers under pointed arches, an end wall with a tall window, a tree grown inside. */
    function nave(cx: number, cz: number, r: number, _fires: unknown): void {
      const y = h(cx, cz);
      const [L, Wd] = [Math.min(2 * r - 0.6, 8), Math.min(r * 1.1, 4)];
      b.add(bigBlocks(L + 0.6, 0.2, Wd + 0.6), darkStone, cx, y + 0.1, cz);
      const span = L / Math.max(2, Math.round(L / 1.7));
      for (const side of [-1, 1]) {
        for (let t = -L / 2, k = 0; t <= L / 2 + 0.01; t += span, k++) {
          const broken = (k * 5 + (side > 0 ? 3 : 0)) % 7 === 0;
          const tall = broken ? 1 + rand() * 1.2 : 4.4;
          const [px, pz] = [cx + t, cz + (side * Wd) / 2];
          b.add(bigBlocks(0.36, tall, 0.36), stones[k % 3], px, y + 0.2 + tall / 2, pz);
          if (broken) continue;
          b.add(new CylinderGeometry(0, 0.24, 0.8, 4), darkStone, px, y + 0.2 + tall + 0.4, pz, Math.PI / 4);
          // the pointed arch to the next pier: two leaning stones meeting
          if (t + span <= L / 2 + 0.01 && (k * 3 + side) % 4 !== 0) {
            const half = span / 2;
            for (const sgn of [-1, 1]) b.add(bigBlocks(half * 1.12, 0.2, 0.24), stones[1], px + half + sgn * half * 0.48, y + 0.2 + tall - 0.35 + 0.28, pz, 0, 0, -sgn * 0.62);
          }
        }
      }
      // the end wall at the back, its window a tall pointed slot
      for (const sgn of [-1, 1]) b.add(bigBlocks(0.3, 4.4, Wd * 0.36), stones[2], cx - L / 2 - 0.2, y + 2.4, cz + sgn * Wd * 0.32);
      for (const sgn of [-1, 1]) b.add(bigBlocks(0.3, 0.9, 0.24), stones[1], cx - L / 2 - 0.2, y + 4.3, cz + sgn * 0.3, 0, -sgn * 0.6, 0);
      statue(cx + L / 2 + 0.5, cz - Wd * 0.35, 0.7);
      statue(cx + L / 2 + 0.5, cz + Wd * 0.35, 0.7);
      later.push(() => oldTree(cx + 0.3, cz, 1.3, 1));
      fires.push([cx + L / 2 + 0.3, cz - 0.6], [cx + L / 2 + 0.3, cz + 0.6]);
    }

    /** A gate to nowhere: two giant columns, a broken lintel, stones hanging in the air between them, a stair up to it. */
    function gate(cx: number, cz: number, r: number, fires: [number, number, number?][]): void {
      const y = h(cx, cz);
      const gap = Math.min(r * 0.7, 2.4);
      b.add(bigBlocks(2 * gap + 2.2, 0.5, 2.4), darkStone, cx, y + 0.25, cz - 0.4);
      for (const sgn of [-1, 1]) {
        b.add(bigBlocks(1.5, 0.6, 1.5), stones[0], cx + sgn * gap, y + 0.8, cz - 0.4);
        b.add(new CylinderGeometry(0.5, 0.62, 5.6, 12), stones[sgn > 0 ? 2 : 1], cx + sgn * gap, y + 3.9, cz - 0.4);
        b.add(bigBlocks(1.3, 0.4, 1.3), darkStone, cx + sgn * gap, y + 6.9, cz - 0.4);
      }
      b.add(bigBlocks(gap * 1.2, 0.55, 0.9), stones[1], cx - gap * 0.45, y + 7.35, cz - 0.4, 0, 0, 0.05);
      stair(cx, cz + Math.min(r, 4) + 0.2, cz + 0.8, y, 0.5, 2 * gap - 1);
      later.push(() => {
        for (let k = 0; k < 4; k++) {
          const geo = new DodecahedronGeometry(0.35 + rand() * 0.4, 0);
          geo.scale(1, 1.4, 0.9);
          b.add(geo, rockMat, cx + (rand() - 0.5) * gap, y + 2.2 + k * 1.1 + rand() * 0.4, cz - 0.4 + (rand() - 0.5) * 0.6, rand() * 6, rand(), rand());
        }
      });
      fires.push([cx - gap - 1, cz + 1.4], [cx + gap + 1, cz + 1.4]);
    }

    /** A ruined temple: stepped terrace, a colonnade round it (columns broken or fallen), a roofless cella, a statue, two braziers. */
    function temple(cx: number, cz: number, r: number, fires: [number, number, number?][]): void {
      const y = h(cx, cz);
      b.add(bigBlocks(2 * r + 0.6, 0.3, 2 * r + 0.6), darkStone, cx, y + 0.15, cz);
      b.add(bigBlocks(2 * r - 0.4, 0.3, 2 * r - 0.4), stones[0], cx, y + 0.45, cz);
      const top = y + 0.6;
      const ring = r - 0.6;
      for (let t = -ring; t <= ring + 0.01; t += 1.3) {
        for (const [px, pz] of [[cx + t, cz - ring], [cx + t, cz + ring], [cx - ring, cz + t], [cx + ring, cz + t]]) {
          const k = rand();
          if (k < 0.15) continue; // gone
          if (k < 0.27) {
            // Fallen: lying beside its base.
            b.add(new CylinderGeometry(0.2, 0.22, 1.8, 8), stones[1], px + 0.5, top + 0.2, pz + 0.4, rand() * 6.28, 0, Math.PI / 2);
            b.add(bigBlocks(0.55, 0.2, 0.55), darkStone, px, top + 0.1, pz);
            continue;
          }
          const tall = k < 0.5 ? 0.6 + rand() * 1.2 : 2.6;
          b.add(bigBlocks(0.55, 0.2, 0.55), darkStone, px, top + 0.1, pz);
          b.add(new CylinderGeometry(0.19, 0.22, tall, 8), stones[Math.floor(rand() * 3)], px, top + 0.2 + tall / 2, pz);
          if (tall > 2) b.add(bigBlocks(0.6, 0.2, 0.6), stones[2], px, top + 0.3 + tall, pz);
        }
      }
      // Architraves still resting on the back row.
      for (let t = -ring; t < ring - 1; t += 2.6) if (rand() < 0.6) b.add(bigBlocks(2.6, 0.3, 0.5), stones[1], cx + t + 1.3, top + 3.05, cz - ring);
      // The cella: thick walls, the front (towards the camera) open on a doorway, broken to uneven heights; half a roof.
      const c = r * 0.45;
      const wall = (w: number, hh: number, d: number, x: number, z: number) => b.add(bigBlocks(w, hh, d), stones[Math.floor(rand() * 3)], x, top + hh / 2, z);
      wall(2 * c, 2.8, 0.45, cx, cz - c);
      wall(0.45, 2.2 + rand() * 0.6, 2 * c, cx - c, cz);
      wall(0.45, 1.2 + rand() * 1.4, 2 * c, cx + c, cz);
      wall(c * 0.6, 2.4, 0.45, cx - c * 0.7, cz + c);
      wall(c * 0.6, 1.1, 0.45, cx + c * 0.7, cz + c);
      b.add(bigBlocks(2 * c + 0.6, 0.3, c + 0.4), darkStone, cx, top + 2.95, cz - c * 0.5, 0, 0.06, 0.05);
      b.add(bigBlocks(c, 0.3, c * 0.7), darkStone, cx + c * 0.6, top + 0.6, cz + c * 0.2, 0.5, 0.4, 0.2); // a slab of roof fallen in
      statue(cx, cz - c * 0.3, 1);
      fires.push([cx - c * 0.9, cz + r + 0.9], [cx + c * 0.9, cz + r + 0.9]);
    }

    /** A guardian statue, robed, a staff in hand; now and then headless, its head at its feet. */
    function statue(x: number, z: number, s: number): void {
      const y = h(x, z);
      const top = y + 0.6 * s;
      b.add(bigBlocks(1 * s, 0.6 * s, 1 * s), darkStone, x, y + 0.3 * s, z);
      b.add(new CylinderGeometry(0.28 * s, 0.42 * s, 1.7 * s, 8), patina, x, top + 0.85 * s, z);
      b.add(bigBlocks(0.8 * s, 0.25 * s, 0.4 * s), patina, x, top + 1.75 * s, z);
      b.add(new CylinderGeometry(0.035 * s, 0.035 * s, 2.4 * s, 5), patina, x + 0.42 * s, top + 1.1 * s, z + 0.1 * s);
      const head = new CylinderGeometry(0.17 * s, 0.2 * s, 0.38 * s, 7);
      if (rand() < 0.35) b.add(head, patina, x + 0.6 * s, y + 0.15 * s, z + 0.5 * s, 0, 0.3, Math.PI / 2);
      else b.add(head, patina, x, top + 2.07 * s, z);
    }

    /** The stump of a giant tree, long dead, its roots spreading over the high ground and down its walls. */
    function stump(x: number, z: number, reach: number): void {
      const y = h(x, z);
      b.add(new CylinderGeometry(0.7, 1.1, 1.4, 9), wood, x, y + 0.7, z, rand());
      for (let n = 0; n < 7; n++) {
        const a = (n / 7) * Math.PI * 2 + rand() * 0.5;
        const pts = [new Vector3(x + Math.cos(a) * 0.7, y + 0.9, z + Math.sin(a) * 0.7)];
        for (let k = 1; k <= 5; k++) {
          const d = 0.9 + ((reach + 1.6) * k) / 5;
          const px = x + Math.cos(a + Math.sin(k + n) * 0.2) * d;
          const pz = z + Math.sin(a + Math.sin(k + n) * 0.2) * d;
          const ground = level(Math.floor(px), Math.floor(pz)) === 2 ? h(px, pz) : Math.min(h(px, pz) + 0.6, y);
          pts.push(new Vector3(px, ground + 0.08, pz));
        }
        b.add(root(pts, 0.32, rand), wood, 0, 0, 0);
      }
    }

    // --- water in the chasms, lily pads on it, a denser mist over it
    const waterY = floorY * 0.15 + 0.05;
    const water = new Batch();
    // Its surface stirs: a normal map of small ripples drifting (update), so the sky's sheen moves on it.
    this.ripples = rippleTexture();
    this.ripples.repeat.set(0.42, 0.42);
    // How far each tile is from a bank (tiles, over 4): deep and dark in the middle, clear by the walls.
    const far = new Uint8Array(W * H * 4);
    {
      const d = new Float32Array(W * H).fill(4);
      const q: number[] = [];
      for (let i = 0; i < W * H; i++) if (chasm(i % W, Math.floor(i / W))) d[i] = 9;
      for (let i = 0; i < W * H; i++) {
        if (d[i] !== 9) continue;
        const [x, y] = [i % W, Math.floor(i / W)];
        if ([[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].some(([ex, ey]) => !chasm(x + ex, y + ey))) (d[i] = 1), q.push(i);
      }
      for (let k = 0; k < q.length; k++) {
        const [x, y] = [q[k] % W, Math.floor(q[k] / W)];
        for (const [ex, ey] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const j = (y + ey) * W + x + ex;
          if (chasm(x + ex, y + ey) && d[j] === 9) (d[j] = Math.min(4, d[q[k]] + 1)), q.push(j);
        }
      }
      for (let i = 0; i < W * H; i++) far[i * 4] = chasm(i % W, Math.floor(i / W)) ? Math.round((Math.min(4, d[i]) / 4) * 255) : 0;
    }
    const depth = new DataTexture(far, W, H);
    depth.magFilter = depth.minFilter = LinearFilter;
    depth.needsUpdate = true;
    const surface = () => new MeshStandardMaterial({ color: 0x0b2421, roughness: 0.1, metalness: 0.1, emissive: 0x020807, envMapIntensity: 1.3, normalMap: this.ripples });
    const waterMat = basin(surface(), this.lifeTime, blockMap, depth, [W, H]);
    const smallWater = basin(surface(), this.lifeTime, blockMap, null, [W, H]);
    for (const m of [waterMat, smallWater]) m.normalScale.set(0.13, 0.13);
    let basins: [number, number, number, number] | null = null;
    for (let ty = 0; ty < H; ty++) {
      for (let tx = 0; tx < W; tx++) {
        if (!chasm(tx, ty)) continue;
        water.add(worldUv(new PlaneGeometry(1, 1), 1, 1, tx, ty), waterMat, tx + 0.5, waterY, ty + 0.5, 0, -Math.PI / 2);
        basins = basins ? [Math.min(basins[0], tx), Math.min(basins[1], ty), Math.max(basins[2], tx), Math.max(basins[3], ty)] : [tx, ty, tx, ty];
        const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ex, ey]) => !chasm(tx + ex, ty + ey));
        if (rand() < (edge ? 0.35 : 0.12)) {
          for (let n = 0; n < 1 + Math.floor(rand() * 3); n++) {
            const r = 0.12 + rand() * 0.16;
            lily(r, tx + 0.2 + rand() * 0.6, waterY + 0.015, ty + 0.2 + rand() * 0.6, rand() * 6.28);
          }
        }
      }
    }
    // Ruins standing in the wider basins, out of everyone's reach: columns, a sunken statue, blocks breaking the surface.
    const wet = new Uint8Array(W * H);
    for (let ty = 0; ty < H; ty++) {
      for (let tx = 0; tx < W; tx++) {
        if (wet[ty * W + tx] || !chasm(tx, ty)) continue;
        const tiles: [number, number][] = [];
        const stack: [number, number][] = [[tx, ty]];
        wet[ty * W + tx] = 1;
        while (stack.length) {
          const [x, y] = stack.pop()!;
          tiles.push([x, y]);
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            if (!chasm(x + dx, y + dy) || wet[(y + dy) * W + x + dx]) continue;
            wet[(y + dy) * W + x + dx] = 1;
            stack.push([x + dx, y + dy]);
          }
        }
        // Inner tiles only (two tiles from any bank).
        const inner = tiles.filter(([x, y]) => [-2, 0, 2].every((dx) => [-2, 0, 2].every((dy) => chasm(x + dx, y + dy))));
        if (inner.length < 6) continue;
        const pick = () => inner[Math.floor(rand() * inner.length)];
        for (let n = 0; n < Math.min(5, 1 + Math.floor(inner.length / 12)); n++) {
          const [x, y] = pick();
          const tall = rand() < 0.5 ? 2.6 + rand() : 0.8 + rand() * 1.2;
          b.add(new CylinderGeometry(0.22, 0.26, tall, 8), stones[Math.floor(rand() * 3)], x + 0.5, waterY + tall / 2 - 0.3, y + 0.5, 0, (rand() - 0.5) * 0.15, (rand() - 0.5) * 0.15);
          if (tall > 2.5) b.add(bigBlocks(0.62, 0.2, 0.62), stones[2], x + 0.5, waterY + tall - 0.2, y + 0.5);
        }
        if (inner.length >= 20) {
          const [x, y] = pick();
          const s2 = 1.5;
          // A great column fallen into it (the user, 07/12: the green statue that stood here read as nothing): its drums
          // lying in a broken line half under the water, its capital tipped at the end, its base still standing.
          const yaw = (x * 7 + y * 13) % 4 < 2 ? 0 : Math.PI / 2;
          const [lx, lz] = [Math.cos(yaw), Math.sin(yaw)];
          b.add(new CylinderGeometry(0.42 * s2, 0.46 * s2, 0.7, 10), stones[1], x + 0.5 - lx * 1.1, waterY + 0.15, y + 0.5 - lz * 1.1);
          for (let k = 0; k < 3; k++) {
            const along = -0.35 + k * 0.78;
            b.add(new CylinderGeometry(0.36 * s2, 0.36 * s2, 0.72, 10), stones[k % 3], x + 0.5 + lx * along, waterY + 0.08 - k * 0.07, y + 0.5 + lz * along + (k % 2 ? 0.06 : -0.04), -yaw + (k - 1) * 0.12, 0, Math.PI / 2 + (k - 1) * 0.06);
          }
          b.add(bigBlocks(0.62 * s2, 0.34 * s2, 0.62 * s2), stones[2], x + 0.5 + lx * 1.85, waterY + 0.12, y + 0.5 + lz * 1.85, 0.4, 0.62, 0.3);
        }
        for (let n = 0; n < Math.floor(inner.length / 18); n++) {
          const [x, y] = pick();
          const sz = 0.4 + rand() * 0.5;
          b.add(bigBlocks(sz * 1.5, sz, sz), stones[Math.floor(rand() * 3)], x + rand(), waterY - sz * 0.15, y + rand(), rand() * 6.28, (rand() - 0.5) * 0.5, (rand() - 0.5) * 0.5);
        }
      }
    }
    // --- the raised basins' water and lily pads
    for (const [x, z, y, r] of rounds) {
      water.add(worldUv(new CircleGeometry(r, 28), 2 * r, 2 * r, x - r, z - r), smallWater, x, y, z, 0, -Math.PI / 2);
      for (let n = 0; n < Math.round(r * r); n++) {
        const [a, d] = [rand() * 6.28, rand() * (r - 0.4)];
        lily(0.12 + rand() * 0.16, x + Math.cos(a) * d, y + 0.015, z + Math.sin(a) * d, rand() * 6.28);
      }
    }
    for (const [x, z, w, d] of tanks) {
      const y = h(x, z);
      water.add(worldUv(new PlaneGeometry(w - 0.3, d - 0.3), w - 0.3, d - 0.3, x - w / 2, z - d / 2), smallWater, x, y + 0.3, z, 0, -Math.PI / 2);
      for (let n = 0; n < Math.round(w * d * 0.5); n++) {
        lily(0.12 + rand() * 0.16, x + (rand() - 0.5) * (w - 0.8), y + 0.315, z + (rand() - 0.5) * (d - 0.8), rand() * 6.28);
      }
    }

    const waterGroup = water.into(new Group());
    this.root.add(waterGroup);

    const centre = [W / 2, H / 2];
    // --- roots over the cliff tops and down the walls; vines hanging on the walls the camera sees
    const roots = new Batch();
    for (let ty = 1; ty < H - 1; ty++) {
      for (let tx = 1; tx < W - 1; tx++) {
        const lv = level(tx, ty);
        if (chasm(tx, ty) || ramp(tx, ty)) continue;
        for (const [ex, ey] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const down = chasm(tx + ex, ty + ey) ? -1 : level(tx + ex, ty + ey);
          if (down < 0 && !chasm(tx + ex, ty + ey)) continue;
          if (down >= lv || ramp(tx + ex, ty + ey)) continue;
          const foot = chasm(tx + ex, ty + ey) ? waterY : h(tx + ex + 0.5 + ex * 0.4, ty + ey + 0.5 + ey * 0.4);
          const r = rand();
          // A root: from inland on the top, over the lip, down the wall to its foot.
          if (r < 0.13) {
            const along = 0.2 + rand() * 0.6;
            const sx = ex ? 0 : along;
            const sz = ey ? 0 : along;
            const lip = [tx + 0.5 + ex * 0.5 + (ex ? 0 : sx - 0.5), ty + 0.5 + ey * 0.5 + (ey ? 0 : sz - 0.5)];
            const top = h(tx + 0.5, ty + 0.5);
            const pts = [
              new Vector3(lip[0] - ex * (1.6 + rand()), top + 0.02, lip[1] - ey * (1.6 + rand())),
              new Vector3(lip[0] - ex * 0.7 + (rand() - 0.5) * 0.4, top + 0.06, lip[1] - ey * 0.7 + (rand() - 0.5) * 0.4),
              new Vector3(lip[0] + ex * 0.08, top - 0.05, lip[1] + ey * 0.08),
              new Vector3(lip[0] + ex * 0.12 + (rand() - 0.5) * 0.3, (top + foot) / 2, lip[1] + ey * 0.12 + (rand() - 0.5) * 0.3),
              new Vector3(lip[0] + ex * 0.35, foot + 0.02, lip[1] + ey * 0.35),
            ];
            roots.add(root(pts, 0.1 + rand() * 0.08, rand), wood, 0, 0, 0);
            // A thinner branch off it, along the top.
            const bx = pts[1].x + (ex ? 0 : (rand() - 0.5) * 1.6);
            const bz = pts[1].z + (ey ? 0 : (rand() - 0.5) * 1.6);
            roots.add(root([pts[1], new Vector3((pts[1].x + bx) / 2, top + 0.05, (pts[1].z + bz) / 2), new Vector3(bx - ex * 0.8, top + 0.01, bz - ey * 0.8)], 0.06, rand), wood, 0, 0, 0);
          }
          // Pilasters along the walls the camera sees, every third tile: the masonry reads as built, not as rock.
          if ((ex === 1 || ey === 1) && (tx * 3 + ty * 7) % 3 === 0) {
            const top = h(tx + 0.5, ty + 0.5);
            const tall = top - foot;
            if (tall > 0.9) {
              const [px, pz] = ex ? [tx + 1.1, ty + 0.5] : [tx + 0.5, ty + 1.1];
              b.add(bigBlocks(ex ? 0.22 : 0.34, tall + 0.1, ex ? 0.34 : 0.22), darkStone, px, foot + tall / 2, pz);
              b.add(bigBlocks(ex ? 0.34 : 0.48, 0.16, ex ? 0.48 : 0.34), stones[1], px, top + 0.04, pz);
            }
          }
          // Vines, on the faces the camera sees (the higher tile to the north or west).
          if ((ex === 1 || ey === 1) && r > 0.55) {
            const n = 1 + Math.floor(rand() * 2);
            for (let k = 0; k < n; k++) {
              const t = rand();
              const len = Math.min(lv * LEVEL_HEIGHT - foot, 0.6 + rand() * 1.6);
              const wdt = 0.3 + rand() * 0.5;
              const top = h(tx + 0.5, ty + 0.5);
              const off = chasm(tx + ex, ty + ey) ? 1.19 : 1.04; // in front of a basin's facing
              const vx = ex ? tx + off : tx + t;
              const vz = ey ? ty + off : ty + t;
              roots.add(new PlaneGeometry(wdt, len), leaves, vx, top - len / 2 + 0.05, vz, ex ? Math.PI / 2 : 0);
            }
          }
        }
      }
    }

    // --- broken columns and fallen blocks on the walls nobody walks (narrow level-2 ridges), columns at basins' corners
    const ridge = (x: number, y: number) => {
      if (level(x, y) !== 2 || ramp(x, y)) return false;
      let n = 0;
      for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (level(x + i, y + j) === 2) n++;
      return n < 22;
    };
    const column = (x: number, z: number, tall: number) => {
      const y = h(x, z);
      b.add(bigBlocks(0.62, 0.2, 0.62), darkStone, x, y + 0.1, z);
      b.add(new CylinderGeometry(0.2, 0.23, tall, 8), stones[Math.floor(rand() * 3)], x, y + 0.2 + tall / 2, z, 0, (rand() - 0.5) * 0.08, (rand() - 0.5) * 0.08);
      if (tall > 1.2) b.add(bigBlocks(0.55, 0.16, 0.55), stones[1], x, y + 0.28 + tall, z);
    };
    for (let ty = 0; ty < H; ty++) {
      for (let tx = 0; tx < W; tx++) {
        if (ridge(tx, ty)) {
          const r = rand();
          if (r < 0.16) column(tx + 0.5, ty + 0.5, 0.5 + rand() * 1.3);
          else if (r < 0.5) {
            // Coping blocks still on the wall, some knocked askew.
            const y = h(tx + 0.5, ty + 0.5);
            b.add(bigBlocks(0.9, 0.3, 0.55 + rand() * 0.3), stones[Math.floor(rand() * 3)], tx + 0.5, y + 0.15, ty + 0.5, (rand() - 0.5) * 0.4);
          }
        }
        // A basin's outer corner: a column on the rim.
        if (!chasm(tx, ty) && !ramp(tx, ty) && level(tx, ty) === 1) {
          const corner = [[1, 1], [-1, 1], [1, -1], [-1, -1]].find(([cx, cy]) => chasm(tx + cx, ty + cy) && !chasm(tx + cx, ty) && !chasm(tx, ty + cy));
          if (corner && rand() < 0.7) column(tx + 0.5 + corner[0] * 0.15, ty + 0.5 + corner[1] * 0.15, rand() < 0.5 ? 1.6 : 0.6 + rand() * 0.6);
        }
      }
    }
    // Fallen blocks scattered on the open ground, near walls mostly.
    for (let n = 0; n < W * H * 0.004; n++) {
      const x = 1 + rand() * (W - 2);
      const z = 1 + rand() * (H - 2);
      const t = tileAt(map, Math.floor(x), Math.floor(z));
      if (!t || t.ramp || chasm(Math.floor(x), Math.floor(z))) continue;
      const s = 0.25 + rand() * 0.3;
      b.add(bigBlocks(s * 1.6, s, s), stones[Math.floor(rand() * 3)], x, h(x, z) + s * 0.4, z, rand() * 6.28, (rand() - 0.5) * 0.3, (rand() - 0.5) * 0.3);
    }

    // --- the shrine in the middle: a stepped base, four pillars, a broken lintel, an altar
    const [mx, mz] = centre;
    if (level(Math.floor(mx), Math.floor(mz)) === 2) {
      const y = h(mx, mz);
      hiding.add(bigBlocks(4, 0.16, 4), darkStone, mx, y + 0.08, mz);
      hiding.add(bigBlocks(3.2, 0.16, 3.2), stones[0], mx, y + 0.24, mz);
      for (const [ox, oz] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) hiding.add(bigBlocks(0.5, 2.2, 0.5), stones[1], mx + ox, y + 1.42, mz + oz);
      hiding.add(bigBlocks(3.3, 0.35, 0.6), stones[2], mx, y + 2.68, mz - 1.3);
      hiding.add(bigBlocks(0.6, 0.35, 1.9), stones[0], mx - 1.3, y + 2.68, mz - 0.35, 0, 0, 0.12);
      hiding.add(bigBlocks(1.4, 0.3, 0.6), stones[2], mx + 1.9, y + 0.15, mz + 1.6, 0.6, 0, 0.1); // fallen
      hiding.add(bigBlocks(0.9, 0.6, 0.6), darkStone, mx, y + 0.62, mz);
      // Its walls between the pillars, fallen to different heights; the front left open.
      hiding.add(bigBlocks(2.1, 1.7, 0.35), stones[0], mx, y + 1.17, mz - 1.3);
      hiding.add(bigBlocks(0.35, 1.2, 1.2), stones[2], mx - 1.3, y + 0.92, mz - 0.35);
      hiding.add(bigBlocks(0.35, 0.6, 0.9), stones[1], mx + 1.3, y + 0.62, mz - 0.5);
      hiding.add(bigBlocks(0.8, 0.35, 0.4), stones[1], mx - 0.6, y + 2.2, mz - 1.3, 0.1, 0, -0.2);
      // Overgrown: a gnarled tree grown through its back corner, another at the island's edge, ivy down its walls,
      // broken columns and a fallen one round it, rubble.
      oldTree(mx + 1.5, mz - 1.5, 1.15, 1);
      oldTree(mx - 2.6, mz + 1.9, 0.75, 2);
      for (const [vx, vz, rot, wdt] of [[mx - 0.5, mz - 1.1, 0, 0.9], [mx + 0.6, mz - 1.1, 0, 0.6], [mx - 1.1, mz - 0.6, Math.PI / 2, 0.8], [mx + 1.5, mz - 0.3, Math.PI / 2, 0.7]] as const) {
        const len = 0.9 + rand() * 0.8;
        roots.add(new PlaneGeometry(wdt, len), leaves, vx, y + 1.95 - len / 2, vz, rot);
      }
      // No columns on its edges: a wall with a stone parapet along every lip of the plateau and of its island, as on the
      // Codex picture, open at the stairs' heads, a stretch fallen here and there.
      for (let ty = Math.floor(mz) - 10; ty <= mz + 10; ty++) {
        for (let tx = Math.floor(mx) - 10; tx <= mx + 10; tx++) {
          const lv = level(tx, ty);
          if (lv < 1 || ramp(tx, ty)) continue;
          for (const [ex, ey] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            if (level(tx + ex, ty + ey) >= lv || ramp(tx + ex, ty + ey)) continue;
            const r = rand();
            if (r < 0.07) continue;
            const tall = r < 0.2 ? 0.25 + rand() * 0.2 : 0.55;
            const [px, pz] = [tx + 0.5 + ex * 0.4, ty + 0.5 + ey * 0.4];
            const top = h(tx + 0.5, ty + 0.5);
            hiding.add(bigBlocks(ex ? 0.3 : 1.02, tall, ex ? 1.02 : 0.3), stones[(tx + ty) % 3], px, top + tall / 2, pz);
            if (tall > 0.5) hiding.add(bigBlocks(ex ? 0.42 : 1.06, 0.12, ex ? 1.06 : 0.42), darkStone, px, top + tall + 0.06, pz, 0, (rand() - 0.5) * 0.04);
            else hiding.add(bigBlocks(0.4, 0.2, 0.3), stones[1], px + ex * 0.9, h(px + ex * 0.9, pz + ey * 0.9) + 0.1, pz + ey * 0.9, rand() * 6, 0.3); // its fallen coping
          }
        }
      }
      for (let k = 0; k < 10; k++) {
        const [rx, rz] = [mx + (rand() - 0.5) * 5, mz + (rand() - 0.5) * 5];
        if (level(Math.floor(rx), Math.floor(rz)) !== 2 || (Math.abs(rx - mx) < 1.6 && Math.abs(rz - mz) < 1.6)) continue;
        const sz = 0.2 + rand() * 0.3;
        hiding.add(bigBlocks(sz * 1.5, sz, sz), stones[Math.floor(rand() * 3)], rx, h(rx, rz) + sz * 0.4, rz, rand() * 6, (rand() - 0.5) * 0.4, (rand() - 0.5) * 0.4);
      }
    }

    // Old roots spread from the shrine over its terrace and down its walls, as from a tree long gone.
    if (level(Math.floor(mx), Math.floor(mz)) === 2) {
      // From the shrine's corners: a few thick roots, forking as they go, over the terrace and its edge.
      for (let n = 0; n < 7; n++) {
        const a = (n / 7) * Math.PI * 2 + rand() * 0.6;
        const reach = 3 + rand() * 4.5;
        const path = (from: Vector3, angle: number, len: number) => {
          const pts = [from];
          for (let k = 1; k <= 5; k++) {
            const d = (len * k) / 5;
            const bend = angle + Math.sin(k * 1.9 + n * 3) * 0.25;
            const x = from.x + Math.cos(bend) * d;
            const z = from.z + Math.sin(bend) * d;
            pts.push(new Vector3(x, h(x, z) + 0.04, z));
          }
          return pts;
        };
        const start = new Vector3(mx + Math.cos(a) * 1.5, h(mx, mz) + 0.3, mz + Math.sin(a) * 1.5);
        const main = path(start, a, reach);
        roots.add(root(main, 0.2, rand), wood, 0, 0, 0);
        const fork = main[2];
        roots.add(root(path(fork, a + (rand() < 0.5 ? -0.7 : 0.7), reach * 0.5), 0.09, rand), wood, 0, 0, 0);
      }
    }
    this.root.add(roots.into(new Group()));

    /** The gateways' piers already standing: two gateways meeting at a corner share one. */
    const stood: [number, number][] = [];
    // --- great ruined gateways (the user, backlog 241 b; 07/12: the round arch B and the portico C of the board, at the
    // bases' ways out): two tall square piers either side of a stair down from a start, clear of it, and high above a
    // round arch broken on one side, or a lintel cracked in two, one half sagging; stones crumbled down, brambles up the
    // piers. Their own random draw and batch: the scenery made before them does not move.
    {
      const archRand = rng(8642);
      const gateways: { x: number; y: number; z: number; ry: number; round: boolean }[] = [];
      const arches = new Batch();
      /** The gateways' stones as drawn: shown only if their models (public/models/sanctuaire-arche-B/C.glb) fail to load. */
      const masonry = new Batch();
      /** Each stair's head: its middle, the way up, its half width, the level it leads to. */
      const heads: { x: number; z: number; dx: number; dy: number; half: number; top: number }[] = [];
      const done = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) {
        const d = map.ramp[i];
        if (!d || done[i]) continue;
        const run = [i];
        done[i] = 1;
        let [x0, x1, y0, y1] = [W, 0, H, 0];
        for (let k = 0; k < run.length; k++) {
          const [x, y] = [run[k] % W, Math.floor(run[k] / W)];
          [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
          for (const [ex, ey] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const j = (y + ey) * W + x + ex;
            if (x + ex >= 0 && x + ex < W && y + ey >= 0 && y + ey < H && !done[j] && map.ramp[j] === d) (done[j] = 1), run.push(j);
          }
        }
        const [dx, dy] = STEP[d];
        const x = dy ? (x0 + x1 + 1) / 2 : dx > 0 ? x1 + 1 : x0;
        const z = dx ? (y0 + y1 + 1) / 2 : dy > 0 ? y1 + 1 : y0;
        heads.push({ x, z, dx, dy, half: dy ? (x1 - x0 + 1) / 2 : (y1 - y0 + 1) / 2, top: level(Math.floor(x + dx * 0.5), Math.floor(z + dy * 0.5)) });
      }
      // Two a map (the user, 07/12: « pas systématique »): the portico (C) over a base's way out, over its stair running
      // along x where it has one (the nearest else); the round arch (B) over the passage nearest the map's middle away
      // from every base (08/12: at a base's way out it hid the base's buildings and units), so neither side has it.
      const starts = (map.sites ?? []).filter((st) => st.start);
      const first = Math.floor((starts.length / 2 - 1) / 2);
      const chosen: { head: (typeof heads)[number]; round: boolean }[] = [];
      for (const [n, site] of [starts[first], starts[first + starts.length / 2]].entries()) {
        if (!site) continue;
        const [sx, sz] = [site.hq[0] + 2.5, site.hq[1] + 2.5];
        const lv = level(Math.floor(sx), Math.floor(sz));
        const ways = heads.filter((p) => p.top === lv && Math.hypot(p.x - sx, p.z - sz) < 26).sort((p, q) => Math.hypot(p.x - sx, p.z - sz) - Math.hypot(q.x - sx, q.z - sz));
        const head = ways.find((p) => p.dx !== 0 && Math.hypot(p.x - sx, p.z - sz) < Math.hypot(ways[0].x - sx, ways[0].z - sz) + 1) ?? ways[0];
        if (head) chosen.push({ head, round: n === 0 });
      }
      const sites = map.sites ?? [];
      const away = heads.filter((p) => sites.every((st) => Math.hypot(p.x - st.hq[0] - 2.5, p.z - st.hq[1] - 2.5) > 18)).sort((p, q) => Math.hypot(p.x - W / 2, p.z - H / 2) - Math.hypot(q.x - W / 2, q.z - H / 2));
      const at = chosen.findIndex((c) => c.round);
      if (away[0] && at >= 0) chosen[at].head = away[0];
      // The portico (C) away from the fighting (the user, 08/12: « pile devant une zone où beaucoup de combats se
      // produisent », piste A): on the ground nobody walks nearest its base's way out, else on the side passage farthest
      // from the map's middle (the 1v1 has no such ground).
      const pc = chosen.findIndex((c) => !c.round);
      if (pc >= 0) {
        const from = chosen[pc].head;
        // ground nobody walks, with none walked behind it either (up the screen) nor at its foot: it can hide nobody
        const blind = (x: number, y: number) => {
          for (let j = y - 5; j <= y + 1; j++) for (let i = x - 5; i <= x + 1; i++) if (i < 0 || j < 0 || i >= W || j >= H || walked[j * W + i]) return false;
          return true;
        };
        const spots: (typeof heads)[number][] = [];
        for (let y = 8; y < H - 8; y++)
          for (let x = 8; x < W - 8; x++) {
            const lv = level(x, y);
            if (lv < 0 || chasm(x, y) || ramp(x, y) || !blind(x, y)) continue;
            if ([-3, -2, 2, 3].some((k) => level(x + k, y) !== lv || chasm(x + k, y) || ramp(x + k, y))) continue;
            spots.push({ x: x + 0.5, z: y - 0.1, dx: 0, dy: 1, half: 1, top: lv });
          }
        const pick = spots.sort((p, q) => Math.hypot(p.x - from.x, p.z - from.z) - Math.hypot(q.x - from.x, q.z - from.z))[0] ?? away[away.length - 1];
        if (pick) chosen[pc].head = pick;
      }
      for (const { head, round } of chosen) {
        const { dx, dy, half } = head;
        // across the stair (u) and onto the top ground (along)
        const [ux, uz] = [Math.abs(dy), Math.abs(dx)];
        let span = half + 1.7;
        const fits = ([px, pz]: readonly [number, number]) => level(Math.floor(px), Math.floor(pz)) === head.top && !chasm(Math.floor(px), Math.floor(pz)) && !ramp(Math.floor(px), Math.floor(pz));
        // just past the stair's head, or further on where a round top ground is too narrow there
        const pairAt = (along: number) => [-1, 1].map((s) => [head.x + dx * along + ux * span * s, head.z + dy * along + uz * span * s] as const);
        let along = [0.6, 1.6, 2.6].find((a) => pairAt(a).every(fits));
        // a passage hemmed in by a higher cliff (the six-player map's middle): the piers drawn in closer
        if (along === undefined && round) (span = half + 1), (along = [0.6, 1.6, 2.6].find((a) => pairAt(a).every(fits)));
        if (along === undefined) continue;
        const [cx, cz] = [head.x + dx * along, head.z + dy * along];
        const piers = pairAt(along);
        const ground = h(cx, cz);
        // the tallest god (Thor) walks under it whole: under the lintel, or under the arch springing lower
        const tall = round ? 4.3 : 6.2;
        const top = ground + tall;
        const ry = ux ? 0 : -Math.PI / 2; // the lintel's length along u
        gateways.push({ x: cx, y: ground, z: cz, ry, round });
        const thick = 0.95;
        for (const [n, [px, pz]] of piers.entries()) {
          if (stood.some(([sx, sz]) => Math.hypot(sx - px, sz - pz) < 1.2)) continue;
          stood.push([px, pz]);
          const foot = Math.min(...[-0.6, 0.6].flatMap((a) => [-0.6, 0.6].map((c) => h(px + a, pz + c)))) - 0.3;
          masonry.add(bigBlocks(1.3, ground + 0.45 - foot, 1.3), darkStone, px, (foot + ground + 0.45) / 2, pz);
          // the shaft in courses, each a little off the one below
          // the arch's fallen side: its pier broken lower, its cap gone
          const broken = round && n === 1;
          const ptop = broken ? top - 0.8 : top;
          for (let y = ground + 0.45, k = 0; y < ptop - 0.3; k++) {
            const ch = Math.min(1.05 + archRand() * 0.3, ptop - 0.3 - y);
            const slip = n === 1 && y + ch >= ptop - 0.35 ? 0.1 : (archRand() - 0.5) * 0.06; // the sagging side's top course pushed out
            masonry.add(bigBlocks(thick, ch, thick), stones[k % 3], px + ux * slip * (n ? 1 : -1), y + ch / 2, pz + uz * slip * (n ? 1 : -1));
            y += ch;
          }
          if (!broken) masonry.add(bigBlocks(1.2, 0.3, 1.2), darkStone, px, top - 0.15, pz);
          // brambles: three thorny stems winding up the pier, leaves on its faces, a thicket at its foot, none on the stair's side
          for (let v = 0; v < 3; v++) {
            const a0 = archRand() * Math.PI * 2;
            const up = tall * (0.35 + archRand() * 0.3);
            const pts = [];
            for (let k = 0; k <= 6; k++) {
              const a = a0 + k * 0.9 * (v % 2 ? 1 : -1);
              pts.push(new Vector3(px + Math.cos(a) * 0.58, ground + 0.1 + (up * k) / 6, pz + Math.sin(a) * 0.58));
            }
            arches.add(root(pts, 0.085, archRand), wood, 0, 0, 0);
          }
          const out = n ? 1 : -1;
          for (const [fx, fz] of [[ux * out, uz * out], [uz, ux], [-uz, -ux]] as const) {
            const len = 1 + archRand() * 1.4;
            arches.add(new PlaneGeometry(0.75, len), leaves, px + fx * 0.5, ground + 0.45 + len / 2 + archRand() * 0.6, pz + fz * 0.5, Math.atan2(fx, fz));
          }
          for (let k = 0; k < 6; k++) {
            const a = Math.atan2(uz * out, ux * out) + (archRand() - 0.5) * 2.6; // outward and sideways, away from the stair
            const r = 0.9 + archRand() * 0.9;
            const at = (f: number, lift: number) => new Vector3(px + Math.cos(a) * r * f, h(px + Math.cos(a) * r * f, pz + Math.sin(a) * r * f) + lift, pz + Math.sin(a) * r * f);
            arches.add(root([at(0.55, 0.05), at(0.75, 0.45 + archRand() * 0.3), at(1, 0.05)], 0.04, archRand), wood, 0, 0, 0);
            if (k % 2) arches.add(new PlaneGeometry(0.5, 0.45), leaves, at(0.8, 0).x, at(0.8, 0).y + 0.22, at(0.8, 0).z, a + Math.PI / 2);
          }
        }
        const end = span + 0.6;
        const at = (s: number) => [cx + ux * s, cz + uz * s] as const;
        if (round) {
          // the round arch (B): a ring of wedge stones from the piers' inner faces, its lowest stones on the broken
          // pier's side fallen, the last one left hanging askew
          const R = span - thick / 2;
          const ring = 0.62;
          const rm = R + ring / 2;
          const count = 13;
          for (let k = 0; k < count; k++) {
            const th = (Math.PI * (k + 0.5)) / count; // 0 over the broken pier (+u)
            if (k < 2) continue;
            const loose = k === 2;
            const [vx, vz] = at(Math.cos(th) * rm);
            const len = (Math.PI * rm) / count - 0.05;
            masonry.add(bigBlocks(len, ring, 1.0), stones[k % 3], vx, top + Math.sin(th) * rm - (loose ? 0.09 : 0), vz, ry, 0, th + Math.PI / 2 + (loose ? 0.12 : 0));
          }
          for (let k = 0; k < 4; k++) {
            const [fx, fz] = at(end + 0.3 + archRand() * 1.3);
            const side = (archRand() - 0.5) * 1.8;
            const [gx, gz] = [fx + uz * side, fz + ux * side];
            arches.add(bigBlocks(0.5, ring, 1.0), stones[k % 3], gx, h(gx, gz) + 0.25, gz, archRand() * 6, (archRand() - 0.5) * 0.6, (archRand() - 0.5) * 0.6);
          }
          continue;
        }
        // the lintel, cracked: one half still level on its pier, the other sagging from its own
        const crack = (archRand() - 0.5) * 1.2;
        const gap = 0.34;
        const deep = 0.65;
        const lenA = crack - gap / 2 + end;
        const [ax, az] = at(-end + lenA / 2);
        masonry.add(bigBlocks(lenA, deep, 1.0), stones[0], ax, top + deep / 2, az, ry);
        const lenB = end - crack - gap / 2;
        const sag = 0.14;
        const [bx, bz] = at(end - (lenB / 2) * Math.cos(sag));
        // rz tilts the block's length: its end nearer the crack goes down
        masonry.add(bigBlocks(lenB, deep, 1.0), stones[1], bx, top + deep / 2 - (lenB / 2) * Math.sin(sag), bz, ry, 0, sag);
        // stones loosened under the crack, about to go
        const [kx, kz] = at(crack + 0.25);
        masonry.add(bigBlocks(0.32, 0.26, 0.5), stones[2], kx, top - lenB * Math.sin(sag) - 0.12, kz, ry + 0.2, 0.25, 0.3);
        // and those already down, by the sagging pier's foot, outside it
        for (let k = 0; k < 3; k++) {
          const [fx, fz] = at(end + 0.4 + archRand() * 1.2);
          const side = (archRand() - 0.5) * 1.6;
          const [gx, gz] = [fx + uz * side, fz + ux * side];
          const sz = 0.35 + archRand() * 0.25;
          arches.add(bigBlocks(sz * 1.8, sz, sz * 1.2), stones[k % 3], gx, h(gx, gz) + sz * 0.3, gz, archRand() * 6, (archRand() - 0.5) * 0.5, (archRand() - 0.5) * 0.5);
        }
      }
      const gates = arches.into(new Group());
      const drawn = masonry.into(new Group());
      drawn.traverse((o) => o instanceof Mesh && Object.assign(o, { castShadow: true, receiveShadow: true }));
      gates.traverse((o) => o instanceof Mesh && Object.assign(o, { castShadow: true, receiveShadow: true }));
      this.root.add(gates);
      // The models (Rodin Low Poly from Codex views of the board's B and C, the user's yes of 07/12), over the stair's
      // head, centred on it; the stones as drawn if they fail to load.
      if (gateways.length) {
        const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
        const load = (k: 'B' | 'C') => loader.loadAsync(`${import.meta.env.BASE_URL}models/sanctuaire-arche-${k}.glb`).then((g) => g.scene);
        Promise.all([load('B'), load('C')]).then(([B, C]) => {
          for (const model of [B, C]) {
            model.traverse((o) => {
              if (!(o instanceof Mesh)) return;
              Object.assign(o, { castShadow: true, receiveShadow: true });
              o.userData.noPick = true;
              // its painted stone toned down to the sanctuary's teal-grey blocks
              const m = o.material as MeshStandardMaterial;
              m.color.setRGB(0.5, 0.58, 0.58);
              // Rodin's shaded material paints its stone as light (emissive): here it is the stone's colour, lit
              Object.assign(m, { map: m.map ?? m.emissiveMap, emissiveMap: null, roughness: 0.95, metalness: 0, envMapIntensity: 0.5 });
              m.emissive.setRGB(0, 0, 0);
              if (model === C) {
                // the portico's stone came out greener than the arch's (the user, 07/12: « un peu trop verdâtre »): its
                // colour mostly drained to grey, brought to the arch's and the blocks' teal-grey
                m.color.setRGB(0.47, 0.53, 0.53);
                m.onBeforeCompile = (sh) => {
                  sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
                  diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))), diffuseColor.rgb, 0.5);`);
                };
                m.customProgramCacheKey = () => 'arche-c';
              }
              fogMaterial(m, fog, map);
            });
          }
          for (const { x, y, z, ry, round } of gateways) {
            const one = (round ? B : C).clone();
            const box = new Box3().setFromObject(one);
            // tall enough that the tallest god (Thor) walks under the arch's crown or the lintel whole
            const s = (round ? 8.5 : 9.5) / (box.max.y - box.min.y);
            one.scale.setScalar(s);
            one.rotation.y = ry;
            const [mx, mz] = [((box.min.x + box.max.x) / 2) * s, ((box.min.z + box.max.z) / 2) * s];
            one.position.set(x - (mx * Math.cos(ry) + mz * Math.sin(ry)), y - box.min.y * s - 0.05, z - (-mx * Math.sin(ry) + mz * Math.cos(ry)));
            one.userData.noPick = true;
            // what a gateway hides shows through it as the units behind a building do (the user, 08/12: the arch, then
            // « derrière l'autre portail, les unités n'apparaissent pas en bleu »: the portico too)
            seenThrough(one);
            this.root.add(one);
          }
          this.measureSky();
        }).catch(() => {
          drawn.traverse((o) => o instanceof Mesh && fogMaterial(o.material as Material, fog, map));
          this.root.add(drawn);
        });
      }
    }

    // --- braziers: a stone pedestal, a bronze bowl of embers, the flame, its pool of light on the ground
    const flame = new Batch();
    const pools = new Batch();
    const grains: [number, number, number][] = [];
    // none under a gateway's pier: its model, wider than the stones drawn, swallowed it but for its glow (the user, 11/12)
    for (const [x, z, on] of fires.filter(([x, z]) => stood.every(([px, pz]) => Math.hypot(px - x, pz - z) >= 1.8))) {
      const y = on ?? h(x, z);
      b.add(bigBlocks(0.42, 0.34, 0.42), darkStone, x, y + 0.17, z);
      b.add(bigBlocks(0.3, 0.12, 0.3), stones[0], x, y + 0.4, z);
      b.add(new CylinderGeometry(0.24, 0.13, 0.2, 10), bronze, x, y + 0.56, z);
      b.add(new CylinderGeometry(0.19, 0.19, 0.03, 10), ember, x, y + 0.65, z);
      // each fire on its own beat (render/ownfire.ts)
      // One flame, its root a little down in the bowl, turned to the camera in its shader (render/ownfire.ts).
      flame.add(ofFire(new PlaneGeometry(FLAME_W, FLAME_H), x, z), this.flames, x, y + 0.56 + FLAME_H / 2, z);
      // its pool of light laid at the highest ground it reaches, a cliff below it aside: laid at the brazier's foot, on a
      // cliff's worn lip or in a dip of the paving, the flagstones round it stood over it and hid it (the user, 11/12)
      let top = y;
      if (on === undefined) {
        for (let r = 0.35; r <= 2.1; r += 0.35) {
          for (let k = 0; k < 16; k++) {
            const g = h(x + Math.cos((k / 8) * Math.PI) * r, z + Math.sin((k / 8) * Math.PI) * r);
            if (g - y < 0.5) top = Math.max(top, g);
          }
        }
      }
      pools.add(ofFire(new PlaneGeometry(4.2, 4.2), x, z), this.pools, x, top + 0.04, z, 0, -Math.PI / 2);
      grains.push([x, y + 0.7, z]);
    }
    this.root.add(flame.into(new Group()), pools.into(new Group()), fireGrains(grains, this.fireTime, isLite()));

    // Waterfalls: water spilling through a gap in a basin's parapet, from the walls the camera sees (the user, 07/12: as
    // the Fontaine du Nil's stream): a sheet curling over the coping and arcing out as it falls, wider and whiter, breaking
    // into threads; white water churning at its foot, rings of foam spreading, drops thrown up and falling back.
    const falls = new Batch();
    // their own draw, so the scenery made before them can change without moving them
    const fallRand = rng(1357);
    const dropRand = rng(2021);
    this.water = falling(new MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: DoubleSide, fog: false }), this.lifeTime);
    const churn = churning(new MeshBasicMaterial({ color: 0xcfe6e0, transparent: true, opacity: 0.7, depthWrite: false, fog: false }), this.lifeTime);
    const rings = alive(new MeshBasicMaterial({ color: 0xcfeee8, transparent: true, opacity: 0.45, depthWrite: false, fog: false }), this.lifeTime, 'ring');
    // Drops: small grains of water, lit as the water is, not glows (the user, 06/12).
    const drops = alive(new MeshBasicMaterial({ color: 0xc8e4df, transparent: true, opacity: 0.85, depthWrite: false, side: DoubleSide, fog: false }), this.lifeTime, 'drop');
    /** The gaps falls pour through: their land tile and way (x, y, ex, ey), kept out of the parapets. */
    const spouts = new Set<string>();
    for (let ty = 1; ty < H - 1; ty++) {
      for (let tx = 1; tx < W - 1; tx++) {
        // Its wall: this tile high ground, the chasm south or east of it (facing the camera).
        if (chasm(tx, ty) || ramp(tx, ty) || level(tx, ty) < 1) continue;
        for (const [ex, ey] of [[1, 0], [0, 1]]) {
          // mostly from the high walls, where the fall is long enough to read
          if (!chasm(tx + ex, ty + ey) || fallRand() > (level(tx, ty) >= 2 ? 0.14 : 0.03)) continue;
          spouts.add(`${tx},${ty},${ex},${ey}`);
          const lip = level(tx, ty) * LEVEL_HEIGHT + 0.1; // on the coping, in its gap
          const len = lip - waterY;
          const [ox, oz] = [ex ? tx + 1.2 : tx + 0.5, ey ? ty + 1.2 : ty + 0.5]; // the coping's outer edge, the gap's middle
          const reach = 0.25 + 0.1 * len;
          const sheet = new PlaneGeometry(1, 1, 6, 16);
          const pos = sheet.getAttribute('position');
          for (let i = 0; i < pos.count; i++) {
            const u = pos.getX(i) * 2;
            const t = 0.5 - pos.getY(i); // 0 at the lip
            const outward = reach * Math.sqrt(t) + 0.05 * (1 - u * u) * t + (t < 0.04 ? -0.15 * (1 - t / 0.04) : 0);
            const across = u * 0.34 * (1 + 0.35 * t);
            pos.setXYZ(i, ox + ex * outward + ey * across, lip - len * t, oz + ey * outward + ex * across);
          }
          sheet.computeVertexNormals();
          falls.add(ofLife(sheet, ox, lip, oz), this.water, 0, 0, 0);
          // the water running over the coping to the lip
          const run = new PlaneGeometry(0.66, 0.36).rotateX(-Math.PI / 2).rotateY(ex ? Math.PI / 2 : 0);
          falls.add(ofLife(run, ox, lip, oz), this.water, ox - ex * 0.18, lip + 0.005, oz - ey * 0.18);
          const [fx, fz] = [ox + ex * (reach + 0.05), oz + ey * (reach + 0.05)];
          falls.add(ofLife(new CircleGeometry(0.7, 24), fx, waterY, fz), churn, fx, waterY + 0.03, fz, 0, -Math.PI / 2);
          for (let n = 0; n < 2; n++) {
            falls.add(ofLife(new RingGeometry(0.3, 0.42, 28), fx, waterY + 0.04, fz, n * 0.5), rings, fx, waterY + 0.04 + n * 0.005, fz, 0, -Math.PI / 2);
          }
          // the main draw as the spray's puffs took it, so the scenery after them does not move
          for (let k = 0; k < 16; k++) {
            const [dx, dz] = [fx + (dropRand() - 0.5) * 0.5, fz + (dropRand() - 0.5) * 0.5];
            falls.add(ofLife(new PlaneGeometry(0.032, 0.05), dx, waterY + 0.05, dz, rand()), drops, dx, waterY + 0.05, dz, YAW);
          }
        }
      }
    }
    this.root.add(falls.into(new Group()));

    // The basins' banks (the user, 07/12: « des murets, pas des falaises », as in the reference pictures): the wall down
    // to the water faced with dressed blocks (the terrain draws it plumb, terrain.ts byBasin), a coping along the lip,
    // and on it a low parapet, broken here and there, some of its blocks fallen into the water. Their own draw and batch.
    {
      const wallRand = rng(13579);
      const banks = new Batch();
      for (let ty = 0; ty < H; ty++) {
        for (let tx = 0; tx < W; tx++) {
          if (chasm(tx, ty) || !tileAt(map, tx, ty)) continue;
          for (const [ex, ey] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            if (!chasm(tx + ex, ty + ey)) continue;
            const top = ramp(tx, ty) ? Math.min(h(tx + 0.5 + ex * 0.45, ty + 0.5 + ey * 0.45), level(tx, ty) * LEVEL_HEIGHT) : level(tx, ty) * LEVEL_HEIGHT;
            // the edge's middle, its way out over the water and along it
            const [mx, mz] = [tx + 0.5 + ex * 0.5, ty + 0.5 + ey * 0.5];
            const [ax, az] = [Math.abs(ey), Math.abs(ex)];
            // past a corner where the bank turns (the next tile along it is water too), the courses run on to meet
            const turns = (s: number) => chasm(tx + ax * s, ty + az * s) || !tileAt(map, tx + ax * s, ty + az * s);
            const [lo, hi] = [turns(-1) ? -0.5 - 0.2 : -0.5, turns(1) ? 0.5 + 0.2 : 0.5];
            const span = hi - lo;
            const mid = (lo + hi) / 2;
            const [cx, cz] = [mx + ax * mid, mz + az * mid];
            const ry = ax ? 0 : Math.PI / 2; // a block's length along the bank
            const tall = top - waterY + 0.25;
            banks.add(bigBlocks(span, tall, 0.16), stones[(tx + ty) % 3], cx + ex * 0.08, top - tall / 2, cz + ey * 0.08, ry);
            // the coping: slabs along the lip, a little off true
            for (const k of [0, 1]) {
              const at = lo + span * (k + 0.5) / 2;
              banks.add(bigBlocks(span / 2 - 0.02, 0.13, 0.42), stones[(k + tx) % 3], mx + ax * at, top + 0.06 + (wallRand() - 0.5) * 0.03, mz + az * at, ry + (wallRand() - 0.5) * 0.04);
            }
            if (spouts.has(`${tx},${ty},${ex},${ey}`) || ramp(tx, ty)) continue;
            // the parapet on the coping's outer half: whole, broken low, or gone (a block of it in the water)
            const r = wallRand();
            const [px, pz] = [cx + ex * 0.1, cz + ey * 0.1];
            if (r < 0.62) {
              banks.add(bigBlocks(span - 0.04, 0.34, 0.2), stones[(tx * 3 + ty) % 3], px, top + 0.29, pz, ry);
              if (wallRand() < 0.3) banks.add(bigBlocks(0.34, 0.1, 0.3), darkStone, px, top + 0.51, pz, ry); // a capping stone left
            } else if (r < 0.85) {
              const keep = 0.35 + wallRand() * 0.3;
              const side = wallRand() < 0.5 ? -1 : 1;
              const at = side * (span - span * keep) / 2;
              banks.add(bigBlocks(span * keep, 0.18 + wallRand() * 0.16, 0.2), stones[(tx + 2 * ty) % 3], px + ax * at, top + 0.2, pz + az * at, ry, 0, side * 0.05);
            } else {
              const at = (wallRand() - 0.5) * 0.6;
              const [fx, fz] = [mx + ex * (0.45 + wallRand() * 0.4) + ax * at, mz + ey * (0.45 + wallRand() * 0.4) + az * at];
              banks.add(bigBlocks(0.55, 0.3, 0.22), stones[(tx + ty) % 3], fx, waterY + 0.02, fz, ry + (wallRand() - 0.5) * 1.2, (wallRand() - 0.5) * 0.6, (wallRand() - 0.5) * 0.6);
            }
          }
        }
      }
      const built = banks.into(new Group());
      built.traverse((o) => o instanceof Mesh && Object.assign(o, { castShadow: true, receiveShadow: true }));
      this.root.add(built);
    }

    const built = b.into(new Group());
    built.traverse((o) => o instanceof Mesh && Object.assign(o, { castShadow: true, receiveShadow: true }));
    const tall = hiding.into(new Group());
    tall.traverse((o) => o instanceof Mesh && Object.assign(o, { castShadow: true, receiveShadow: true }));
    seenThrough(tall);
    this.root.add(tall);
    this.root.add(built);

    // --- the mist: a low veil over the ground, denser over the basins, drifting slowly
    const veil = (y: number, x0: number, z0: number, x1: number, z1: number, opacity: number, seed: number) => {
      const t = mistTexture(seed);
      t.repeat.set((x1 - x0) / 14, (z1 - z0) / 14);
      this.mists.push(t);
      const m = new MeshBasicMaterial({ map: t, color: 0x6f9e98, transparent: true, opacity, depthWrite: false, blending: NormalBlending, fog: false });
      const sheet = new Mesh(new PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), m);
      sheet.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
      sheet.renderOrder = 2;
      sheet.userData.noPick = true;
      this.root.add(sheet);
    };
    if (basins) {
      veil(waterY + 0.35, basins[0], basins[1], basins[2] + 1, basins[3] + 1, 0.22, 3);
      veil(waterY + 0.15, basins[0], basins[1], basins[2] + 1, basins[3] + 1, 0.18, 5);
    }
    // thin over the ground, for contrast (the user, 2026-12-06): the basins keep theirs
    veil(LEVEL_HEIGHT + 0.3, -6, -6, W + 6, H + 6, 0.09, 7);
    veil(LEVEL_HEIGHT * 2 + 0.25, -6, -6, W + 6, H + 6, 0.07, 11);

    this.root.traverse((o) => {
      if (o instanceof Mesh) fogMaterial(o.material as Material, fog, map);
    });

    if (pyramids.length) {
      new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${import.meta.env.BASE_URL}models/sanctuaire-pyramide.glb`).then((gltf) => {
        const model = gltf.scene;
        const box = new Box3().setFromObject(model);
        const size = box.getSize(new Vector3());
        model.traverse((o) => {
          if (!(o instanceof Mesh)) return;
          Object.assign(o, { castShadow: true, receiveShadow: true });
          o.userData.noPick = true;
          fogMaterial(o.material as Material, fog, map);
        });
        for (const [x, y, z, r] of pyramids) {
          const s = (r * 2 * 0.95) / Math.max(size.x, size.z);
          const one = model.clone();
          one.scale.setScalar(s);
          one.position.set(x - ((box.min.x + box.max.x) / 2) * s, y - box.min.y * s - 0.05, z - ((box.min.z + box.max.z) / 2) * s);
          one.userData.noPick = true;
          this.root.add(one);
        }
        this.measureSky();
      }).catch(() => {}); // no model, no pyramid: the rest of the scenery stands
    }
    this.measureSky();
  }

  /**
   * How high the scenery stands near a point (world height, -Infinity over open ground): the tallest stonework within
   * SKY_REACH tiles. Flyers rise over it (the user, 11/12: the Caserne volante flew through the giant arch and the tall ruins).
   */
  skyline(x: number, z: number): number {
    const [tx, tz] = [Math.floor(x), Math.floor(z)];
    return tx < 0 || tz < 0 || tx >= this.width || tz >= this.height ? -Infinity : this.sky[tz * this.width + tx];
  }

  /** The skyline from every solid piece standing (those casting a shadow: not the mist, the water or the flames). */
  private measureSky(): void {
    const [W, H] = [this.width, this.height];
    const top = new Float32Array(W * H).fill(-Infinity);
    const p = new Vector3();
    this.root.updateMatrixWorld(true);
    this.root.traverse((o) => {
      if (!(o instanceof Mesh) || !o.castShadow) return;
      const pos = o.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        const [tx, tz] = [Math.floor(p.x), Math.floor(p.z)];
        if (tx < 0 || tz < 0 || tx >= W || tz >= H) continue;
        const k = tz * W + tx;
        if (p.y > top[k]) top[k] = p.y;
      }
    });
    const sky = new Float32Array(W * H).fill(-Infinity);
    for (let tz = 0; tz < H; tz++)
      for (let tx = 0; tx < W; tx++) {
        const y = top[tz * W + tx];
        if (y === -Infinity) continue;
        for (let dz = -SKY_REACH; dz <= SKY_REACH; dz++)
          for (let dx = -SKY_REACH; dx <= SKY_REACH; dx++) {
            const [x, z] = [tx + dx, tz + dz];
            if (x < 0 || z < 0 || x >= W || z >= H || dx * dx + dz * dz > SKY_REACH * SKY_REACH) continue;
            if (y > sky[z * W + x]) sky[z * W + x] = y;
          }
      }
    this.sky = sky;
  }

  /** Flames flicker, light pools breathe, the mist drifts. */
  update(dt: number): void {
    this.time += dt;
    const t = this.time;
    this.fireTime.value = t; // the flames' flicker and rise, the pools' breath: each fire on its own beat, in the shader
    this.mists.forEach((m, i) => m.offset.set((t * 0.012 * (i + 1) * (i % 2 ? -1 : 1)) % 1, (t * 0.007 * (i % 3 ? 1 : -1.6)) % 1));
    if (this.ripples) this.ripples.offset.set((t * 0.021) % 1, (t * 0.013) % 1);
    this.lifeTime.value = t;
  }
}

/** Fern fronds rising from a point at the bottom middle and arching out (alpha in the picture). */
function fernTexture(): CanvasTexture {
  const [c, g] = canvas2d(256, 160);
  const r = rng(991);
  for (let n = 0; n < 9; n++) {
    const a = -Math.PI / 2 + (n / 8 - 0.5) * 2.6 + (r() - 0.5) * 0.2;
    const len = 95 + r() * 55;
    const bend = (n / 8 - 0.5) * 1.1;
    let [x, y] = [128, 158];
    const shade = 150 + Math.floor(r() * 80);
    for (let k = 0; k < 22; k++) {
      const t = k / 22;
      const ang = a + bend * t * t;
      const [nx, ny] = [x + (Math.cos(ang) * len) / 22, y + (Math.sin(ang) * len) / 22];
      g.strokeStyle = `rgb(${shade * 0.55},${shade},${shade * 0.45})`;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(nx, ny);
      g.stroke();
      // leaflets both sides, shorter towards the tip
      const l = 15 * (1 - t) + 3;
      for (const side of [-1, 1]) {
        const la = ang + side * 1.15;
        g.lineWidth = 3.2 * (1 - t) + 1.2;
        g.beginPath();
        g.moveTo(nx, ny);
        g.lineTo(nx + Math.cos(la) * l, ny + Math.sin(la) * l + 3);
        g.stroke();
      }
      [x, y] = [nx, ny];
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** A box whose faces show the block texture at a fixed size in world units (one course 0.46 high, a block ~0.95 long: the picture holds 4.5 courses of 3 blocks). */
function bigBlocks(w: number, hh: number, d: number): BoxGeometry {
  const g = new BoxGeometry(w, hh, d);
  const uv = g.getAttribute('uv');
  // faces in order +x, -x, +y, -y, +z, -z, four corners each: (u along, v up) in their own sizes
  const sizes: [number, number][] = [[d, hh], [d, hh], [w, d], [w, d], [w, hh], [w, hh]];
  for (let f = 0; f < 6; f++) for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, (uv.getX(i) * sizes[f][0]) / 2.85, (uv.getY(i) * sizes[f][1]) / 2.07);
  return g;
}

/** A hanging curtain of small leaves, thinning towards its bottom (alpha in the picture). */
function vineTexture(): CanvasTexture {
  const [c, g] = canvas2d(64, 128);
  const rand = rng(77);
  for (let i = 0; i < 260; i++) {
    const x = rand() * 64;
    const y = Math.pow(rand(), 1.6) * 124;
    const s = 3 + rand() * 4;
    const k = 0.55 + rand() * 0.6;
    g.fillStyle = `rgb(${Math.round(120 * k)},${Math.round(190 * k)},${Math.round(90 * k)})`;
    g.beginPath();
    g.ellipse(x, y, s, s * 0.6, rand() * 3, 0, Math.PI * 2);
    g.fill();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** The bed of a brazier: dark coals, glowing through their cracks, hottest in the middle under the flame. */
function coalTexture(): CanvasTexture {
  const [c, g] = canvas2d(64, 64);
  const img = g.createImageData(64, 64);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const d = Math.hypot(x / 32 - 1, y / 32 - 1);
      const crack = 1 - Math.min(1, Math.abs(fbm(x / 64, y / 64, 3, 6, 71) - 0.5) * 9); // 1 along the cracks between coals
      const glow = Math.min(1, crack * 0.8 + Math.max(0, 0.75 - d) * 0.9);
      img.data.set([40 + 215 * glow, 18 + 120 * glow * glow, 10 + 30 * glow * glow * glow, 255], (y * 64 + x) * 4);
    }
  }
  g.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** A root along `pts`: thick at its start, tapering to a point, its section knotted. */
/** A patch of ground for the zones: a ragged blotch, its grain by kind (0 earth, 1 grass, 2 sand, 3 rubble). */
function zoneTexture(kind: number): CanvasTexture {
  const [c, g] = canvas2d(128, 128);
  const img = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const d = Math.hypot(x - 64, y - 64) / 64;
      const a = Math.max(0, Math.min(1, (fbm(x / 128, y / 128, 3, 3, 151 + kind) + 0.35 - d * d * 1.1) * 1.6)) * Math.max(0, 1 - d);
      const grain = fbm(x / 128, y / 128, 2, kind === 1 ? 40 : kind === 3 ? 24 : 16, 157 + kind);
      const v = kind === 3 ? (grain > 0.62 ? 255 : grain < 0.4 ? 120 : 190) : 170 + grain * 85;
      const i = (y * 128 + x) * 4;
      img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v;
      img.data[i + 3] = a * (kind === 3 ? (grain > 0.5 ? 230 : 120) : 215);
    }
  }
  g.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** A round mosaic laid in the paving: rings of small tesserae, ochre, terracotta and old teal, worn and missing in places. */
function mosaicTexture(): CanvasTexture {
  const [c, g] = canvas2d(256, 256);
  const rand = rng(313);
  const colours = ['#b39a6a', '#9a5a3c', '#4f7f74', '#d8c9a0', '#6e6a58'];
  for (let r = 4; r < 124; r += 7) {
    const ring = Math.floor(r / 7);
    const n = Math.floor((2 * Math.PI * r) / 7);
    for (let i = 0; i < n; i++) {
      if (rand() < 0.12 + (r / 124) * 0.25) continue; // worn away, more at the rim
      const a = (i / n) * Math.PI * 2;
      const petal = Math.cos(a * 8) > 0.3 && ring > 3 && ring < 13;
      g.fillStyle = colours[ring % 4 === 0 ? 3 : petal ? 1 : ring % 3 === 0 ? 2 : ring > 14 ? 4 : 0];
      g.globalAlpha = 0.55 + rand() * 0.35;
      g.save();
      g.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
      g.rotate(a);
      g.fillRect(-2.6, -2.6, 5.2, 5.2);
      g.restore();
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Moss in the joints: soft green blotches, ragged at the edge. */
function mossTexture(): CanvasTexture {
  const [c, g] = canvas2d(128, 128);
  const img = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const d = Math.hypot(x - 64, y - 64) / 64;
      const n = fbm(x / 128, y / 128, 4, 6, 57);
      const a = Math.max(0, Math.min(1, (n - 0.35 - d * 0.55) * 3));
      const i = (y * 128 + x) * 4;
      img.data[i] = 200; img.data[i + 1] = 220; img.data[i + 2] = 170; img.data[i + 3] = a * 200;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function root(pts: Vector3[], radius: number, rand: () => number): TubeGeometry {
  const curve = new CatmullRomCurve3(pts);
  const seg = 6 * pts.length;
  const radial = 6;
  const g = new TubeGeometry(curve, seg, radius, radial);
  const p = g.getAttribute('position');
  const c = new Vector3();
  const v = new Vector3();
  for (let i = 0; i <= seg; i++) {
    curve.getPointAt(i / seg, c);
    const k = (1 - (i / seg) * 0.85) * (0.85 + rand() * 0.3);
    for (let j = 0; j <= radial; j++) {
      const n = i * (radial + 1) + j;
      v.fromBufferAttribute(p, n).sub(c).multiplyScalar(k);
      // Flattened a little where it lies on the ground.
      v.y *= 0.7;
      p.setXYZ(n, c.x + v.x, c.y + v.y, c.z + v.z);
    }
  }
  g.computeVertexNormals();
  return g;
}

/** A flat piece of water's uv in world units from (x, z), so the ripples run on across pieces without a seam. */
function worldUv<G extends PlaneGeometry | CircleGeometry>(g: G, w: number, d: number, x: number, z: number): G {
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, x + uv.getX(i) * w, -z - d + uv.getY(i) * d);
  return g;
}

/** Small ripples on still water: a tileable normal map from a fine noise. */
function rippleTexture(): CanvasTexture {
  const n = 128;
  const hgt = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) hgt[y * n + x] = fbm(x / n, y / n, 3, 6, 131);
  const at = (x: number, y: number) => hgt[((y + n) % n) * n + ((x + n) % n)];
  const [c, g] = canvas2d(n, n);
  const img = g.createImageData(n, n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 9;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 9;
      const l = Math.hypot(dx, dy, 1);
      img.data.set([(-dx / l) * 127 + 128, (dy / l) * 127 + 128, (1 / l) * 127 + 128, 255], (y * n + x) * 4);
    }
  }
  g.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** A lily pad's face (a disc's uv): green, darker at its heart, ribs from the middle, a paler worn rim, a few spots. */
function padTexture(): CanvasTexture {
  const n = 64;
  const [c, g] = canvas2d(n, n);
  const img = g.createImageData(n, n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const [dx, dy] = [(x + 0.5) / n - 0.5, (y + 0.5) / n - 0.5];
      const d = Math.hypot(dx, dy) * 2;
      const rib = Math.pow(Math.abs(Math.cos(Math.atan2(dy, dx) * 9)), 18) * (1 - d) * 0.5;
      const spot = fbm(x / n, y / n, 3, 5, 211);
      const k = (0.55 + d * 0.35 + spot * 0.25 - rib) * (d > 0.9 ? 1.25 : 1);
      img.data.set([Math.min(255, 70 * k + (d > 0.9 ? 30 : 0)), Math.min(255, 150 * k), Math.min(255, 70 * k), 255], (y * n + x) * 4);
    }
  }
  g.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Tileable wisps of mist (alpha only). */
function mistTexture(seed: number): CanvasTexture {
  const [c, g] = canvas2d(256, 256);
  const img = g.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const n = fbm(x / 256, y / 256, 5, 3, seed);
      const a = Math.max(0, Math.min(1, (n - 0.42) * 2.6));
      img.data.set([255, 255, 255, a * a * 255], (y * 256 + x) * 4);
    }
  }
  g.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** The sanctuary's air: a dim teal haze deepening with distance from the camera (render only). */
export const SANCTUARY_HAZE = new Color(0x15363c);
