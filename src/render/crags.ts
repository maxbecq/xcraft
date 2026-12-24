import { ClampToEdgeWrapping, type Color, type MeshStandardMaterial, type Texture } from 'three';
import { PITCH } from '../camera';
import type { GameMap } from '../map';
import { picture } from './textures';

/**
 * The cliffs of the bottomless chasm round the natural bridges (Les Ponts; the user's pick 22/12, piste B): overhangs,
 * eroded buttresses, steps with scree. The view never turns and has no perspective, so the mock-up itself is laid on the
 * walls, as seen: a picture unrolled along the rim (`falaises-ponts`, tools/biomes/falaises.mjs), by how far from the
 * bridge a point stands across the view and how far below the rim. For the eye only: the walls stay where they are.
 */
export interface Crags {
  /** Which stretch of rim the wall's column at (x, z) hangs from and how much of the picture it wears (0 to 1), or null. */
  column: (x: number, z: number) => Column | null;
  /** Where a point hanging from that stretch lies in the picture (across: in turns of its row; down: tiles), and how much it wears of it there. */
  at: (c: Column, x: number, y: number, z: number) => [number, number, number];
  /** Whether the cliffs' rock is drawn behind a point over the chasm, as seen. */
  behind: (x: number, y: number, z: number) => boolean;
}
export interface Column { stretch: number; share: number; away: number }

/** The picture's two rows, a bridge's left side and its right: how deep each is (tiles). */
const DEEP = 6;
/** How far down the picture its rock goes, the dark under it (tiles). */
const DRAWN = 5.2;
/** Over and under each row's drawing, so none bleeds into the other. */
const MARGIN = 0.2;
/** How far along the rim each row's two drawings go, one after the other and round again: the middle bridge's, another's. */
const WIDE = [[9.6, 10.6], [9.2, 14.4]] as const;

const [SIN, COS] = [Math.sin(PITCH), Math.cos(PITCH)];
/** Across the view, and up it. */
export const across = (x: number, z: number) => (x - z) * Math.SQRT1_2;
export const up = (x: number, y: number, z: number) => y * COS - (x + z) * Math.SQRT1_2 * SIN;
const step = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** `lip`: where the rim's corner (x, z) is drawn. */
export function crags(map: GameMap, lip: (x: number, z: number) => [number, number, number] = (x, z) => [x, 0, z]): Crags {
  const { width: W, height: H } = map;
  // How much of the chasm there is round a grid corner, the nearer the more: the void lies up its slope.
  const kept = new Float32Array((W + 1) * (H + 1)).fill(-1);
  const voidAt = (px: number, pz: number): number => {
    const [cx, cz] = [Math.min(W, Math.max(0, px)), Math.min(H, Math.max(0, pz))];
    const i = cz * (W + 1) + cx;
    if (kept[i] >= 0) return kept[i];
    let [sum, all] = [0, 0];
    for (let z = Math.max(0, cz - 4); z < Math.min(H, cz + 4); z++)
      for (let x = Math.max(0, cx - 4); x < Math.min(W, cx + 4); x++) {
        const k = Math.exp(-((x + 0.5 - cx) ** 2 + (z + 0.5 - cz) ** 2) / 5);
        all += k;
        if (map.chasm?.[z * W + x] || map.arch?.[z * W + x]) sum += k;
      }
    return (kept[i] = sum / all);
  };
  const slope = (x: number, z: number): [number, number] => {
    const [ix, iz] = [Math.floor(x), Math.floor(z)];
    const [u, w] = [x - ix, z - iz];
    const at = (cx: number, cz: number) => [voidAt(cx + 1, cz) - voidAt(cx - 1, cz), voidAt(cx, cz + 1) - voidAt(cx, cz - 1)];
    const [a, b, c, d] = [at(ix, iz), at(ix + 1, iz), at(ix, iz + 1), at(ix + 1, iz + 1)];
    const [gx, gz] = [0, 1].map((k) => (a[k] * (1 - u) + b[k] * u) * (1 - w) + (c[k] * (1 - u) + d[k] * u) * w);
    const l = Math.hypot(gx, gz) || 1;
    return [gx / l, gz / l];
  };
  // The rim's places turned to the view, each with where it stands across it and how high up it its lip is.
  interface Place { tile: number; x: number; z: number; at: number; lip: [number, number][]; stretch: number; bridge: boolean }
  const rim: Place[] = [];
  const bridged = (x: number, z: number) => {
    for (let j = Math.floor(z - 1.6); j <= z + 1.6; j++) for (let i = Math.floor(x - 1.6); i <= x + 1.6; i++) if (i >= 0 && j >= 0 && i < W && j < H && map.arch?.[j * W + i] && Math.hypot(Math.max(0, i - x, x - i - 1), Math.max(0, j - z, z - j - 1)) < 1.2) return true;
    return false;
  };
  for (let z = 0; z < H; z++)
    for (let x = 0; x < W; x++) {
      const tile = z * W + x;
      if (map.chasm?.[tile] || map.arch?.[tile]) continue;
      for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const [nx, nz] = [x + dx, z + dz];
        if (nx < 0 || nz < 0 || nx >= W || nz >= H || !map.chasm?.[nz * W + nx] || map.arch?.[nz * W + nx]) continue;
        const [px, pz] = [x + 0.5 + dx / 2, z + 0.5 + dz / 2];
        const dir = slope(px, pz);
        if ((dir[0] + dir[1]) * Math.SQRT1_2 < 0.2) continue;
        const ends = [-0.5, 0.5].map((k): [number, number] => {
          const [a, b, c] = lip(px + (dx ? 0 : k), pz + (dx ? k : 0));
          return [across(a, c), up(a, b, c)];
        });
        rim.push({ tile, x: px, z: pz, at: across(px, pz), lip: ends, stretch: -1, bridge: bridged(px, pz) });
      }
    }
  // Its stretches in one piece, each a line: how high up the view the lip is, every STEP across it.
  const STEP = 0.25;
  interface Stretch { a: number; b: number; ways: number[]; rows: number[]; lip: number[] }
  const stretches: Stretch[] = [];
  const left = new Set(rim);
  for (const first of rim) {
    if (!left.delete(first)) continue;
    const s = [first];
    for (const p of s) for (const q of left) if (Math.hypot(p.x - q.x, p.z - q.z) < 1.6) left.delete(q), s.push(q);
    for (const p of s) p.stretch = stretches.length;
    s.sort((p, q) => p.at - q.at || p.tile - q.tile);
    const pts = s.flatMap((p) => p.lip).sort((p, q) => p[0] - q[0]);
    const [a, b] = [pts[0][0], pts[pts.length - 1][0]];
    // From a bridge on, as on the mock-up; between two, each its half.
    const [left0, right0] = [s.slice(0, 3).some((p) => p.bridge), s.slice(-3).some((p) => p.bridge)];
    const line = Array.from({ length: Math.ceil((b - a) / STEP) + 1 }, (_, k) => {
      const x = a + k * STEP;
      let [sum, all] = [0, 0];
      for (const p of pts) {
        const w = Math.exp(-(((p[0] - x) / 0.45) ** 2)) + 1e-9 / (1 + (p[0] - x) ** 2);
        (sum += w * p[1]), (all += w);
      }
      return sum / all;
    });
    const ways = right0 && !left0 ? [-1] : left0 && right0 ? [1, -1] : [1];
    const rows = ways.map((w) => (w > 0 ? s[0] : s[s.length - 1])).map((p) => (Math.hypot(p.x - W / 2, p.z - H / 2) < W * 0.2 ? 0 : 1));
    stretches.push({ a, b, ways, rows, lip: line });
  }
  const near = new Map<number, Place[]>();
  for (const p of rim)
    for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) {
      const k = (Math.floor(p.z) + j) * 4096 + Math.floor(p.x) + i;
      const at = near.get(k);
      if (at) at.push(p);
      else near.set(k, [p]);
    }
  /** How high up the view the rim is, across it at `t` along `s`. */
  const rimAt = (s: Stretch, t: number): number => {
    const f = Math.min(s.lip.length - 1.001, Math.max(0, (t - s.a) / STEP));
    const k = Math.floor(f);
    return s.lip[k] + ((s.lip[k + 1] ?? s.lip[k]) - s.lip[k]) * (f - k);
  };
  return {
    behind: (x, y, z) => {
      const t = across(x, z);
      return stretches.some((s) => {
        const depth = rimAt(s, t) - up(x, y, z);
        return t > s.a && t < s.b && depth > 0 && depth < DRAWN;
      });
    },
    column: (x, z) => {
      let [best, d] = [null as Place | null, Infinity];
      for (const p of near.get(Math.floor(z) * 4096 + Math.floor(x)) ?? []) {
        const e = Math.hypot(p.x - x, p.z - z);
        if (e < d) [best, d] = [p, e];
      }
      if (!best) return null;
      const s = stretches[best.stretch];
      const dir = slope(x, z);
      const edge = Math.min(x, z, W - x, H - z);
      return { stretch: best.stretch, share: step(0.2, 0.45, (dir[0] + dir[1]) * Math.SQRT1_2) * step(0, 1, edge) * step(0, 2, s.b - s.a - 2), away: d };
    },
    at: (c, x, y, z) => {
      const s = stretches[c.stretch];
      const t = across(x, z);
      const rimUp = rimAt(s, t);
      const half = (s.b - s.a) / s.ways.length;
      const end = s.ways.length > 1 && t - s.a >= half ? 1 : 0;
      const way = s.ways[end];
      const row = way > 0 ? 1 : 0;
      const wide = WIDE[row];
      // Past its end, on the bridge's flank, back the other way: the rock runs on.
      const own = way > 0 ? t - s.a : s.b - t;
      const off = Math.abs(own) + (s.rows[end] ? wide[0] : 0);
      const depth = rimUp - up(x, y, z);
      const seam = s.ways.length > 1 ? step(0.15, 0.7, Math.abs(t - s.a - half)) : 1; // where the two sides' drawings meet
      return [off / (wide[0] + wide[1]), row * DEEP + MARGIN + Math.min(DEEP - 2 * MARGIN, Math.max(0, depth)), c.share * seam * step(0.05, 0.35, depth) * step(-1.8, -0.8, Math.min(t - s.a, s.b - t))];
    },
  };
}

let pic: Texture | undefined;
/**
 * Lays the cliffs' picture on a wall (attribute `pic`: where in it, and how much of it), in its own light: its shadows are
 * drawn. A fourth number in it: how lit it is there (1 without). `rock`: another planet's rock, whose colour it takes. `foot`: on a bridge's foot, whose own rock shows where the
 * picture is dark. `lit`: a chasm with a floor (render/chasmfloor.ts), where the wall's own rock shows there too, not a flat dark. Chained after terrain.ts abyss(), whose dark it takes over.
 */
export function cragPicture(m: MeshStandardMaterial, rock: Color | null, foot = false, lit = false): void {
  pic ??= picture('falaises-ponts', true);
  pic.wrapT = ClampToEdgeWrapping;
  const prev = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `crags${foot ? '-foot' : ''}${lit ? '-lit' : ''}${rock ? '-tinted' : ''}${key()}`;
  m.onBeforeCompile = (shader, r) => {
    prev?.call(m, shader, r);
    shader.uniforms.cragMap = { value: pic };
    if (rock) shader.uniforms.cragRock = { value: rock.clone().multiplyScalar(1 / MEAN) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 pic;\nvarying vec4 vPic;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPic = pic;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vPic;\nuniform sampler2D cragMap;${rock ? '\nuniform vec3 cragRock;' : ''}\nfloat cragK = 0.0;\nfloat cragRocky = 0.0;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (vPic.z > 0.0) {
          vec3 c = texture2D(cragMap, vec2(vPic.x, 1.0 - vPic.y / ${(DEEP * 2).toFixed(1)})).rgb;
          float lum = dot(c, vec3(0.3, 0.59, 0.11));
          cragRocky = smoothstep(0.001, 0.012, lum);
          ${lit ? `cragRocky = smoothstep(0.004, 0.05, lum);
          // From under the brink's own beds down, along a broken line: its blocks stood through them in squares.
          cragRocky *= smoothstep(0.0, 0.5, -vAbyss.y - 0.75 - 0.35 * sin(vAbyss.x * 1.9 - vAbyss.z * 1.6) - 0.3 * sin(vAbyss.x * 4.3 + vAbyss.z * 5.1 + 1.0) + (lum - 0.15) * 1.5);
          ` : ''}cragK = vPic.z${lit ? ' * cragRocky' : foot ? ' * mix(cragRocky, 1.0, smoothstep(0.4, 0.9, vPic.z))' : ''};
          ${rock ? 'c = cragRock * lum;' : ''}
          c *= vPic.w;
          diffuseColor.rgb *= 1.0 - cragK;
          totalEmissiveRadiance = mix(totalEmissiveRadiance, c * ${LIT.toFixed(2)}, cragK);
          normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), cragK));
        }`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 1.0 - cragK;')
      .replace('vAbyss.y);', `vAbyss.y);\n          deep = mix(deep, 1.0 - cragRocky, cragK);`);
  };
}
/** How bright the picture is drawn: as the mock-up shows on the screen. */
const LIT = 1.1;
/** Its rock's mean brightness. */
const MEAN = 0.16;
