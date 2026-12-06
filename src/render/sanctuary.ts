import {
  AdditiveBlending, BoxGeometry, DodecahedronGeometry, Group, IcosahedronGeometry, CanvasTexture, CatmullRomCurve3, CircleGeometry, Color, CylinderGeometry, type DataTexture, DoubleSide, type Material, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, NormalBlending, Object3D, PlaneGeometry, RepeatWrapping, SRGBColorSpace, TubeGeometry, Vector3,
} from 'three';
import { type GameMap, LEVEL_HEIGHT, STEP, cutCorner, heightAt, tileAt } from '../map';
import { fogMaterial } from '../terrain';
import { Batch, glow, rng } from './biome';
import { fbm } from './textures';

/**
 * The ruined sanctuary's own scenery (Biome.sanctuary), all of it render only, never in the way: stairs laid over the
 * ramps, still black water in the chasms with lily pads and mist, braziers at the stairs' heads with their pools of
 * warm light, roots crawling over the walls, hanging vines, broken columns on the fallen walls, a small shrine in the
 * middle, and a low mist drifting over the whole ground.
 */
export class Sanctuary {
  readonly root = new Object3D();
  private readonly flames: MeshBasicMaterial;
  private readonly pools: MeshBasicMaterial;
  private readonly mists: CanvasTexture[] = [];
  private water: MeshBasicMaterial | null = null;
  private time = 0;

  constructor(map: GameMap, fog: DataTexture, floorY: number) {
    this.root.userData.noPick = true;
    const W = map.width;
    const H = map.height;
    const rand = rng(2468);
    const chasm = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && !!map.chasm?.[y * W + x];
    const level = (x: number, y: number) => tileAt(map, x, y)?.level ?? -1;
    const ramp = (x: number, y: number) => tileAt(map, x, y)?.ramp ?? null;
    const h = (x: number, z: number) => heightAt(map, x, z);

    const b = new Batch();
    const stones = [0x5e706a, 0x52635d, 0x667870].map((c) => new MeshStandardMaterial({ color: c, roughness: 0.95, map: blocks() }));
    const darkStone = new MeshStandardMaterial({ color: 0x46564f, roughness: 0.95, map: blocks() });
    const bronze = new MeshStandardMaterial({ color: 0x3a3226, roughness: 0.55, metalness: 0.6 });
    const ember = new MeshBasicMaterial({ color: 0xff7a1a });
    const wood = new MeshStandardMaterial({ color: 0x2f2a1f, roughness: 1, flatShading: true });
    const leaves = new MeshStandardMaterial({ color: 0x46703a, map: vineTexture(), alphaTest: 0.45, side: DoubleSide, roughness: 1 });
    const pad = new MeshStandardMaterial({ color: 0x1f3a1e, roughness: 0.8 });
    this.flames = new MeshBasicMaterial({ map: flameTexture(), color: 0xffb060, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false });
    this.pools = glow(0xff7a22, 0.4);
    this.pools.fog = false;

    // --- stairs over the ramps: two steps a tile, each a slab laid flat at the slope's height, a few fallen or chipped
    const fires: [number, number][] = [];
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
          const g = new BoxGeometry(dx ? 0.5 : across, top - bottom, dx ? across : 0.5);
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
    const wild: { tiles: [number, number][]; cx: number; cz: number; keep: number }[] = [];
    const off = (x: number, y: number) => x < 0 || y < 0 || x >= W || y >= H || walked[y * W + x] || chasm(x, y) || ramp(x, y);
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
        wild.push({ tiles, cx, cz, keep: far >= 5 ? Math.min(far - 0.5, 6) : far >= 3 ? 1.6 : 0 });
        if (far >= 5) temple(cx, cz, Math.min(far - 1.6, 5), fires);
        else if (far >= 3) {
          stump(cx - 0.6, cz - 0.4, far - 1);
          statue(cx + far * 0.25, cz + far * 0.3, 0.8);
        }
      }
    }

    // --- the wild high ground: thick with boulders, trees, bushes and the tops of half-buried ruins, round its temple
    const rockMat = new MeshStandardMaterial({ color: 0x4c554f, roughness: 1, flatShading: true });
    const crowns = [0x2e4a2c, 0x38542e, 0x283f28].map((c) => new MeshStandardMaterial({ color: c, roughness: 1, flatShading: true }));
    const shrub = new MeshStandardMaterial({ color: 0x33492e, roughness: 1, flatShading: true });
    const tree = (x: number, z: number, s: number) => {
      const y = h(x, z);
      b.add(new CylinderGeometry(0.09 * s, 0.17 * s, 1.5 * s, 6), wood, x, y + 0.75 * s, z, rand() * 6, (rand() - 0.5) * 0.2, (rand() - 0.5) * 0.2);
      const crown = crowns[Math.floor(rand() * 3)];
      for (let k = 0; k < 3; k++) {
        const r = (0.55 + rand() * 0.4) * s;
        b.add(new IcosahedronGeometry(r, 1), crown, x + (rand() - 0.5) * 0.7 * s, y + (1.45 + rand() * 0.6) * s, z + (rand() - 0.5) * 0.7 * s, rand() * 6, rand() * 6);
      }
    };
    const boulder = (x: number, z: number, s: number) => {
      const geo = new DodecahedronGeometry(s, 0);
      geo.scale(1, 0.55 + rand() * 0.4, 0.8 + rand() * 0.4);
      b.add(geo, rockMat, x, h(x, z) + s * 0.25, z, rand() * 6, rand() * 0.5, rand() * 0.5);
    };
    const bush = (x: number, z: number, s: number) => b.add(new IcosahedronGeometry(s, 0).scale(1, 0.6, 1), shrub, x, h(x, z) + s * 0.3, z, rand() * 6);
    for (const piece of wild) {
      for (const [x, y] of piece.tiles) {
        const [px, pz] = [x + 0.2 + rand() * 0.6, y + 0.2 + rand() * 0.6];
        if (Math.max(Math.abs(px - piece.cx), Math.abs(pz - piece.cz)) < piece.keep) continue;
        const r = rand();
        if (r < 0.16) tree(px, pz, 0.8 + rand() * 0.6);
        else if (r < 0.42) boulder(px, pz, 0.3 + rand() * 0.45);
        else if (r < 0.62) bush(px, pz, 0.25 + rand() * 0.25);
        else if (r < 0.7) {
          // The top of a ruin showing through: a leaning column drum, a corner of wall.
          const tall = 0.5 + rand() * 0.8;
          if (rand() < 0.5) b.add(new CylinderGeometry(0.22, 0.25, tall, 8), stones[Math.floor(rand() * 3)], px, h(px, pz) + tall * 0.35, pz, 0, (rand() - 0.5) * 0.5, (rand() - 0.5) * 0.5);
          else b.add(new BoxGeometry(0.9, tall, 0.3), darkStone, px, h(px, pz) + tall * 0.35, pz, rand() * 3, (rand() - 0.5) * 0.2, 0);
        }
      }
    }

    // --- along the ways: at every wall's foot (where no body walks: map.ts CLIFF_FOOT), stones, bushes and ferns; at the
    // map's edges trees and boulders; none near a base's headquarters
    const nearBase = (x: number, y: number) => (map.sites ?? []).some((st) => Math.abs(st.hq[0] + 2 - x) < 9 && Math.abs(st.hq[1] + 2 - y) < 9);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (chasm(x, y) || ramp(x, y) || nearBase(x, y)) continue;
        const lv = level(x, y);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (level(x + dx, y + dy) <= lv || ramp(x + dx, y + dy) || rand() > 0.55) continue;
          const along = (rand() - 0.5) * 0.8;
          const [px, pz] = [x + 0.5 + dx * 0.3 + dy * along, y + 0.5 + dy * 0.3 + dx * along];
          const r = rand();
          if (r < 0.45) boulder(px, pz, 0.15 + rand() * 0.22);
          else if (r < 0.8) bush(px, pz, 0.14 + rand() * 0.16);
          else b.add(new BoxGeometry(0.4, 0.22, 0.3), stones[Math.floor(rand() * 3)], px, h(px, pz) + 0.1, pz, rand() * 6, 0.3, 0.2);
        }
        if ((x < 2 || y < 2 || x >= W - 2 || y >= H - 2) && rand() < 0.3) {
          const [px, pz] = [x + rand(), y + rand()];
          if (rand() < 0.4) tree(px, pz, 0.7 + rand() * 0.5);
          else boulder(px, pz, 0.3 + rand() * 0.4);
        }
      }
    }

    // --- the ground by height over the paving: bare up top, moss and rubble on the shelves, earth and mud below, grass
    // by the water; the paving left bare round the bases
    const zone = (hex: number, kind: number) => new MeshStandardMaterial({ map: zoneTexture(kind), color: hex, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 - kind });
    const [earth, grass, sand, rubble] = [zone(0x5a4c38, 0), zone(0x46603a, 1), zone(0x7a7058, 2), zone(0x6c6c64, 3)];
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
        const mat = !walked[y * W + x] ? (n < 0.5 ? earth : grass)
          : wet && m > 0.45 ? grass
          : lv >= 2 ? (m > 0.7 ? rubble : null)
          : lv === 1 ? (n < 0.45 ? grass : m > 0.5 ? rubble : null)
          : n > 0.62 ? sand : m > 0.55 ? grass : earth;
        if (!mat) continue;
        const s = 4.5 + rand() * 2.5;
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
      cuts.forEach(([x, y], i) => {
        let nearRamp = false;
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (ramp(x + dx, y + dy)) nearRamp = true;
        if (nearRamp) return;
        const [cdx, cdz] = [[-1, -1], [1, -1], [1, 1], [-1, 1]][cutCorner(map, x, y)];
        const [px, pz] = [x + 0.5 - cdx * 0.22, y + 0.5 - cdz * 0.22];
        if (i % 3 === 0) statue(px, pz, 0.62);
        else if (i % 3 === 1) fires.push([px, pz]);
        else {
          const tall = 0.8 + rand() * 1.4;
          b.add(new CylinderGeometry(0.2, 0.24, tall, 8), stones[i % 3], px, h(px, pz) + tall / 2, pz);
          b.add(new BoxGeometry(0.6, 0.18, 0.6), darkStone, px, h(px, pz) + 0.09, pz);
        }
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

    /** A ruined temple: stepped terrace, a colonnade round it (columns broken or fallen), a roofless cella, a statue, two braziers. */
    function temple(cx: number, cz: number, r: number, fires: [number, number][]): void {
      const y = h(cx, cz);
      b.add(new BoxGeometry(2 * r + 0.6, 0.3, 2 * r + 0.6), darkStone, cx, y + 0.15, cz);
      b.add(new BoxGeometry(2 * r - 0.4, 0.3, 2 * r - 0.4), stones[0], cx, y + 0.45, cz);
      const top = y + 0.6;
      const ring = r - 0.6;
      for (let t = -ring; t <= ring + 0.01; t += 1.3) {
        for (const [px, pz] of [[cx + t, cz - ring], [cx + t, cz + ring], [cx - ring, cz + t], [cx + ring, cz + t]]) {
          const k = rand();
          if (k < 0.15) continue; // gone
          if (k < 0.27) {
            // Fallen: lying beside its base.
            b.add(new CylinderGeometry(0.2, 0.22, 1.8, 8), stones[1], px + 0.5, top + 0.2, pz + 0.4, rand() * 6.28, 0, Math.PI / 2);
            b.add(new BoxGeometry(0.55, 0.2, 0.55), darkStone, px, top + 0.1, pz);
            continue;
          }
          const tall = k < 0.5 ? 0.6 + rand() * 1.2 : 2.6;
          b.add(new BoxGeometry(0.55, 0.2, 0.55), darkStone, px, top + 0.1, pz);
          b.add(new CylinderGeometry(0.19, 0.22, tall, 8), stones[Math.floor(rand() * 3)], px, top + 0.2 + tall / 2, pz);
          if (tall > 2) b.add(new BoxGeometry(0.6, 0.2, 0.6), stones[2], px, top + 0.3 + tall, pz);
        }
      }
      // Architraves still resting on the back row.
      for (let t = -ring; t < ring - 1; t += 2.6) if (rand() < 0.6) b.add(new BoxGeometry(2.6, 0.3, 0.5), stones[1], cx + t + 1.3, top + 3.05, cz - ring);
      // The cella: thick walls, the front (towards the camera) open on a doorway, broken to uneven heights; half a roof.
      const c = r * 0.45;
      const wall = (w: number, hh: number, d: number, x: number, z: number) => b.add(new BoxGeometry(w, hh, d), stones[Math.floor(rand() * 3)], x, top + hh / 2, z);
      wall(2 * c, 2.8, 0.45, cx, cz - c);
      wall(0.45, 2.2 + rand() * 0.6, 2 * c, cx - c, cz);
      wall(0.45, 1.2 + rand() * 1.4, 2 * c, cx + c, cz);
      wall(c * 0.6, 2.4, 0.45, cx - c * 0.7, cz + c);
      wall(c * 0.6, 1.1, 0.45, cx + c * 0.7, cz + c);
      b.add(new BoxGeometry(2 * c + 0.6, 0.3, c + 0.4), darkStone, cx, top + 2.95, cz - c * 0.5, 0, 0.06, 0.05);
      b.add(new BoxGeometry(c, 0.3, c * 0.7), darkStone, cx + c * 0.6, top + 0.6, cz + c * 0.2, 0.5, 0.4, 0.2); // a slab of roof fallen in
      statue(cx, cz - c * 0.3, 1);
      fires.push([cx - c * 0.9, cz + r + 0.9], [cx + c * 0.9, cz + r + 0.9]);
    }

    /** A guardian statue, robed, a staff in hand; now and then headless, its head at its feet. */
    function statue(x: number, z: number, s: number): void {
      const y = h(x, z);
      const top = y + 0.6 * s;
      b.add(new BoxGeometry(1 * s, 0.6 * s, 1 * s), darkStone, x, y + 0.3 * s, z);
      b.add(new CylinderGeometry(0.28 * s, 0.42 * s, 1.7 * s, 8), patina, x, top + 0.85 * s, z);
      b.add(new BoxGeometry(0.8 * s, 0.25 * s, 0.4 * s), patina, x, top + 1.75 * s, z);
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
    const waterMat = new MeshStandardMaterial({ color: 0x0b2421, roughness: 0.08, metalness: 0.2, emissive: 0x041512, envMapIntensity: 1.6 });
    let basins: [number, number, number, number] | null = null;
    for (let ty = 0; ty < H; ty++) {
      for (let tx = 0; tx < W; tx++) {
        if (!chasm(tx, ty)) continue;
        water.add(new PlaneGeometry(1, 1), waterMat, tx + 0.5, waterY, ty + 0.5, 0, -Math.PI / 2);
        basins = basins ? [Math.min(basins[0], tx), Math.min(basins[1], ty), Math.max(basins[2], tx), Math.max(basins[3], ty)] : [tx, ty, tx, ty];
        const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ex, ey]) => !chasm(tx + ex, ty + ey));
        if (rand() < (edge ? 0.35 : 0.12)) {
          for (let n = 0; n < 1 + Math.floor(rand() * 3); n++) {
            const r = 0.12 + rand() * 0.16;
            const disc = new CircleGeometry(r, 10, 0.4, Math.PI * 2 - 0.4);
            b.add(disc, pad, tx + 0.2 + rand() * 0.6, waterY + 0.015, ty + 0.2 + rand() * 0.6, rand() * 6.28, -Math.PI / 2);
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
          if (tall > 2.5) b.add(new BoxGeometry(0.62, 0.2, 0.62), stones[2], x + 0.5, waterY + tall - 0.2, y + 0.5);
        }
        if (inner.length >= 20) {
          const [x, y] = pick();
          const s2 = 1.5;
          // Sunk to its waist, leaning.
          b.add(new CylinderGeometry(0.3 * s2, 0.42 * s2, 1.7 * s2, 8), patina, x + 0.5, waterY + 0.4, y + 0.5, 0, 0.12, -0.1);
          b.add(new BoxGeometry(0.8 * s2, 0.25 * s2, 0.4 * s2), patina, x + 0.6, waterY + 1.55, y + 0.45, 0.2, 0.12, -0.1);
          b.add(new CylinderGeometry(0.17 * s2, 0.2 * s2, 0.38 * s2, 7), patina, x + 0.65, waterY + 2.0, y + 0.4, 0, 0.12, -0.1);
        }
        for (let n = 0; n < Math.floor(inner.length / 18); n++) {
          const [x, y] = pick();
          const sz = 0.4 + rand() * 0.5;
          b.add(new BoxGeometry(sz * 1.5, sz, sz), stones[Math.floor(rand() * 3)], x + rand(), waterY - sz * 0.15, y + rand(), rand() * 6.28, (rand() - 0.5) * 0.5, (rand() - 0.5) * 0.5);
        }
      }
    }
    const waterGroup = water.into(new Group());
    this.root.add(waterGroup);

    // --- braziers: a stone pedestal, a bronze bowl of embers, the flame, its pool of light on the ground
    const flame = new Batch();
    const pools = new Batch();
    const centre = [W / 2, H / 2];
        for (const [x, z] of fires) {
      const y = h(x, z);
      b.add(new BoxGeometry(0.42, 0.34, 0.42), darkStone, x, y + 0.17, z);
      b.add(new BoxGeometry(0.3, 0.12, 0.3), stones[0], x, y + 0.4, z);
      b.add(new CylinderGeometry(0.24, 0.13, 0.2, 10), bronze, x, y + 0.56, z);
      b.add(new CylinderGeometry(0.19, 0.19, 0.03, 10), ember, x, y + 0.65, z);
      for (const a of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) flame.add(new PlaneGeometry(0.42, 0.7), this.flames, x, y + 0.98, z, a);
      pools.add(new PlaneGeometry(4.2, 4.2), this.pools, x, y + 0.04, z, 0, -Math.PI / 2);
      pools.add(new PlaneGeometry(1.4, 1.4), this.pools, x, y + 0.9, z, Math.PI / 4); // the halo round the flame
    }
    this.root.add(flame.into(new Group()), pools.into(new Group()));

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
          if (r < 0.08) {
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
              b.add(new BoxGeometry(ex ? 0.22 : 0.34, tall + 0.1, ex ? 0.34 : 0.22), darkStone, px, foot + tall / 2, pz);
              b.add(new BoxGeometry(ex ? 0.34 : 0.48, 0.16, ex ? 0.48 : 0.34), stones[1], px, top + 0.04, pz);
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
              const vx = ex ? tx + 1.04 : tx + t;
              const vz = ey ? ty + 1.04 : ty + t;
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
      b.add(new BoxGeometry(0.62, 0.2, 0.62), darkStone, x, y + 0.1, z);
      b.add(new CylinderGeometry(0.2, 0.23, tall, 8), stones[Math.floor(rand() * 3)], x, y + 0.2 + tall / 2, z, 0, (rand() - 0.5) * 0.08, (rand() - 0.5) * 0.08);
      if (tall > 1.2) b.add(new BoxGeometry(0.55, 0.16, 0.55), stones[1], x, y + 0.28 + tall, z);
    };
    for (let ty = 0; ty < H; ty++) {
      for (let tx = 0; tx < W; tx++) {
        if (ridge(tx, ty)) {
          const r = rand();
          if (r < 0.16) column(tx + 0.5, ty + 0.5, 0.5 + rand() * 1.3);
          else if (r < 0.5) {
            // Coping blocks still on the wall, some knocked askew.
            const y = h(tx + 0.5, ty + 0.5);
            b.add(new BoxGeometry(0.9, 0.3, 0.55 + rand() * 0.3), stones[Math.floor(rand() * 3)], tx + 0.5, y + 0.15, ty + 0.5, (rand() - 0.5) * 0.4);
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
    for (let n = 0; n < W * H * 0.012; n++) {
      const x = 1 + rand() * (W - 2);
      const z = 1 + rand() * (H - 2);
      const t = tileAt(map, Math.floor(x), Math.floor(z));
      if (!t || t.ramp || chasm(Math.floor(x), Math.floor(z))) continue;
      const s = 0.25 + rand() * 0.3;
      b.add(new BoxGeometry(s * 1.6, s, s), stones[Math.floor(rand() * 3)], x, h(x, z) + s * 0.4, z, rand() * 6.28, (rand() - 0.5) * 0.3, (rand() - 0.5) * 0.3);
    }

    // --- the shrine in the middle: a stepped base, four pillars, a broken lintel, an altar
    const [mx, mz] = centre;
    if (level(Math.floor(mx), Math.floor(mz)) === 2) {
      const y = h(mx, mz);
      b.add(new BoxGeometry(4, 0.16, 4), darkStone, mx, y + 0.08, mz);
      b.add(new BoxGeometry(3.2, 0.16, 3.2), stones[0], mx, y + 0.24, mz);
      for (const [ox, oz] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) b.add(new BoxGeometry(0.5, 2.2, 0.5), stones[1], mx + ox, y + 1.42, mz + oz);
      b.add(new BoxGeometry(3.3, 0.35, 0.6), stones[2], mx, y + 2.68, mz - 1.3);
      b.add(new BoxGeometry(0.6, 0.35, 1.9), stones[0], mx - 1.3, y + 2.68, mz - 0.35, 0, 0, 0.12);
      b.add(new BoxGeometry(1.4, 0.3, 0.6), stones[2], mx + 1.9, y + 0.15, mz + 1.6, 0.6, 0, 0.1); // fallen
      b.add(new BoxGeometry(0.9, 0.6, 0.6), darkStone, mx, y + 0.62, mz);
      // Its walls between the pillars, fallen to different heights; the front left open.
      b.add(new BoxGeometry(2.1, 1.7, 0.35), stones[0], mx, y + 1.17, mz - 1.3);
      b.add(new BoxGeometry(0.35, 1.2, 1.2), stones[2], mx - 1.3, y + 0.92, mz - 0.35);
      b.add(new BoxGeometry(0.35, 0.6, 0.9), stones[1], mx + 1.3, y + 0.62, mz - 0.5);
      b.add(new BoxGeometry(0.8, 0.35, 0.4), stones[1], mx - 0.6, y + 2.2, mz - 1.3, 0.1, 0, -0.2);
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

    // Waterfalls: water spilling from a gap in a basin's wall the camera sees, a foam pool at its foot.
    const falls = new Batch();
    this.water = new MeshBasicMaterial({ map: fallTexture(), color: 0x9fd8d0, transparent: true, opacity: 0.75, depthWrite: false, side: DoubleSide, fog: false });
    const foam = glow(0xbfeee6, 0.5);
    foam.fog = false;
    for (let ty = 1; ty < H - 1; ty++) {
      for (let tx = 1; tx < W - 1; tx++) {
        // Its wall: this tile high ground, the chasm south or east of it (facing the camera).
        if (chasm(tx, ty) || ramp(tx, ty) || level(tx, ty) < 1) continue;
        for (const [ex, ey] of [[1, 0], [0, 1]]) {
          if (!chasm(tx + ex, ty + ey) || rand() > 0.025) continue;
          const top = h(tx + 0.5, ty + 0.5);
          const len = top - waterY;
          const [x, z] = [tx + 0.5 + ex * 0.56, ty + 0.5 + ey * 0.56];
          falls.add(new PlaneGeometry(0.9, len), this.water, x, waterY + len / 2, z, ex ? Math.PI / 2 : 0);
          falls.add(new PlaneGeometry(1.3, 1.3), foam, x + ex * 0.3, waterY + 0.03, z + ey * 0.3, 0, -Math.PI / 2);
        }
      }
    }
    this.root.add(falls.into(new Group()));

    const built = b.into(new Group());
    built.traverse((o) => o instanceof Mesh && Object.assign(o, { castShadow: true, receiveShadow: true }));
    this.root.add(built);

    // --- the mist: a low veil over the ground, denser over the basins, drifting slowly
    const veil = (y: number, x0: number, z0: number, x1: number, z1: number, opacity: number, seed: number) => {
      const t = mistTexture(seed);
      t.repeat.set((x1 - x0) / 14, (z1 - z0) / 14);
      this.mists.push(t);
      const m = new MeshBasicMaterial({ map: t, color: 0x7fb8ae, transparent: true, opacity, depthWrite: false, blending: NormalBlending, fog: false });
      const sheet = new Mesh(new PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), m);
      sheet.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
      sheet.renderOrder = 2;
      sheet.userData.noPick = true;
      this.root.add(sheet);
    };
    if (basins) veil(waterY + 0.35, basins[0], basins[1], basins[2] + 1, basins[3] + 1, 0.26, 3);
    veil(LEVEL_HEIGHT + 0.3, -6, -6, W + 6, H + 6, 0.2, 7);
    veil(LEVEL_HEIGHT * 2 + 0.25, -6, -6, W + 6, H + 6, 0.16, 11);

    this.root.traverse((o) => {
      if (o instanceof Mesh) fogMaterial(o.material as Material, fog, map);
    });
  }

  /** Flames flicker, light pools breathe, the mist drifts. */
  update(dt: number): void {
    this.time += dt;
    const t = this.time;
    const f = 0.85 + Math.sin(t * 9.3) * 0.06 + Math.sin(t * 23.7) * 0.05 + Math.sin(t * 3.1) * 0.04;
    this.flames.color.setRGB(1 * f, 0.7 * f, 0.38 * f, SRGBColorSpace);
    this.pools.opacity = 0.38 + (f - 0.85) * 0.6;
    this.mists.forEach((m, i) => m.offset.set((t * 0.012 * (i + 1)) % 1, (t * 0.007) % 1));
    this.flames.map!.offset.y = (-t * 0.9) % 1;
    if (this.water?.map) this.water.map.offset.y = (t * 1.4) % 1;
  }
}

const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
};

/** Dressed stone: courses of blocks with dark joints, worn and stained. */
let blockTex: CanvasTexture | null = null;
function blocks(): CanvasTexture {
  if (blockTex) return blockTex;
  const [c, g] = canvas(128, 128);
  const img = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const row = Math.floor(y / 32);
      const fx = ((x + (row % 2) * 24) % 48) / 48;
      const fy = (y % 32) / 32;
      const joint = Math.min(fx, 1 - fx) * 48 < 1.5 || Math.min(fy, 1 - fy) * 32 < 1.5;
      const n = fbm(x / 128, y / 128, 4, 8, 17);
      const v = (joint ? 0.45 : 0.85 + (n - 0.5) * 0.4) * 255;
      img.data.set([v, v, v, 255], (y * 128 + x) * 4);
    }
  }
  g.putImageData(img, 0, 0);
  blockTex = new CanvasTexture(c);
  blockTex.wrapS = blockTex.wrapT = RepeatWrapping;
  blockTex.colorSpace = SRGBColorSpace;
  return blockTex;
}

/** A hanging curtain of small leaves, thinning towards its bottom (alpha in the picture). */
function vineTexture(): CanvasTexture {
  const [c, g] = canvas(64, 128);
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

/** A soft licking flame, white-hot at its root (scrolled upwards in update). */
function flameTexture(): CanvasTexture {
  const [c, g] = canvas(64, 128);
  const img = g.createImageData(64, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 64; x++) {
      const u = x / 64 - 0.5;
      const v = y / 128; // 0 top, 1 bottom
      const width = 0.08 + 0.34 * Math.pow(v, 1.3);
      const n = fbm(x / 64, y / 128, 3, 4, 31);
      const k = Math.max(0, 1 - Math.abs(u) / width) * Math.min(1, v * 1.6) * (0.5 + n);
      const a = Math.min(1, k * 1.3);
      img.data.set([255, 200 + 55 * Math.min(1, k), 120 + 135 * Math.max(0, k - 0.6), a * 255], (y * 64 + x) * 4);
    }
  }
  g.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapT = RepeatWrapping;
  return t;
}

/** A root along `pts`: thick at its start, tapering to a point, its section knotted. */
/** A patch of ground for the zones: a ragged blotch, its grain by kind (0 earth, 1 grass, 2 sand, 3 rubble). */
function zoneTexture(kind: number): CanvasTexture {
  const [c, g] = canvas(128, 128);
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
  const [c, g] = canvas(256, 256);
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
  const [c, g] = canvas(128, 128);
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

/** Falling water: bright streaks running down (scrolled in update). */
function fallTexture(): CanvasTexture {
  const [c, g] = canvas(32, 128);
  const img = g.createImageData(32, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 32; x++) {
      const edge = Math.min(x, 31 - x) / 6;
      const streak = fbm(x / 32, 0, 3, 8, 91) * 0.7 + fbm(x / 32, y / 128, 2, 4, 93) * 0.3; // long streaks, tiling both ways
      const a = Math.min(1, edge) * (0.35 + Math.pow(streak, 2) * 1.4);
      img.data.set([220, 245, 240, Math.min(255, a * 255)], (y * 32 + x) * 4);
    }
  }
  g.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapT = RepeatWrapping;
  return t;
}

/** Tileable wisps of mist (alpha only). */
function mistTexture(seed: number): CanvasTexture {
  const [c, g] = canvas(256, 256);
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
export const SANCTUARY_HAZE = new Color(0x163430);
