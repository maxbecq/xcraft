import { BufferGeometry, Float32BufferAttribute, Group, type Color, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshStandardMaterial, MirroredRepeatWrapping, type Texture, Vector2 } from 'three';
import { PITCH } from '../camera';
import type { GameMap } from '../map';
import { lavaTime, overVoid } from '../terrain';
import { fbm, isLite, picture } from './textures';

/**
 * The scenery at the bottom of a chasm (Biome.chasm.below; the user, 24/12: « que les gouffres de ce biôme n'aillent pas
 * dans le vide »), as StarCraft II dresses its own: a land no unit reaches, darker than the ground, small and veiled. Here
 * a lake: its painted picture, needles of rock standing in it, and a worn pale edge along the bridges over it. The view has
 * no perspective: only the shade, the haze and the size of things tell how far down it lies. For the eye only.
 */

/** How far past the map's edges the floor goes on, where a chasm opens there: the fog blackens it four tiles out (tiles). */
const OUT = 6;
/** Tiles covered by one picture, across and up it. */
const SIZE = [19, 14.25];
/** The needles: how far from the shore (tiles). */
const CLEAR = 1.5;

const noise = (x: number, z: number, scale: number, seed: number) => fbm(((x + 64) / scale) / 1024, ((z + 64) / scale) / 1024, 3, 1024, seed);
const hash = (x: number, z: number, k: number) => {
  const h = Math.imul(x * 73856093 ^ z * 19349663 ^ k * 83492791, 0x2c1b3c6d);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

/** How far along x and z the ground that a point of the floor is seen at lies from it (tiles). */
const seenOver = (floor: number) => (-floor / Math.tan(PITCH)) * Math.SQRT1_2;

/** Whether the floor lies open under (x, z): the chasm, under its bridges, and out past the map's edge. */
const open = (map: GameMap, x: number, z: number) => {
  if (x < 0 || z < 0 || x >= map.width || z >= map.height) return overVoid(map, x, z);
  const i = z * map.width + x;
  return !!map.chasm?.[i] || !!map.arch?.[i];
};

/** How dark it is under a bridge at (x, z), 0 to 1: the further in from its open sides, the darker. The lake's and the walls' there: that dark is what tells it is open. */
export function bridgeShade(map: GameMap, x: number, z: number): number {
  if (!map.arch) return 0;
  let [roof, sky] = [9, 4];
  for (let j = Math.floor(z) - 4; j <= z + 4; j++)
    for (let i = Math.floor(x) - 4; i <= x + 4; i++) {
      if (i < 0 || j < 0 || i >= map.width || j >= map.height) continue;
      const k = j * map.width + i;
      const d = map.arch[k] || map.chasm?.[k] ? Math.hypot(Math.max(0, i - x, x - i - 1), Math.max(0, j - z, z - j - 1)) : 9;
      if (map.arch[k]) roof = Math.min(roof, d);
      else sky = Math.min(sky, d);
    }
  // Out from under it, its shadow a little way; under it, deeper and deeper.
  return roof > 0.6 ? 0.45 * Math.max(0, 1 - roof / 2.2) : 0.45 + 0.55 * Math.min(1, sky / 2.4);
}

/** The needles' feet on this map: [x, z, height, radius, turn]. */
export function needles(map: GameMap, thin: boolean): [number, number, number, number, number][] {
  const out: [number, number, number, number, number][] = [];
  for (let z = 0; z < map.height; z++)
    for (let x = 0; x < map.width; x++) {
      const i = z * map.width + x;
      if (!map.chasm?.[i]) continue;
      // In groups, water between them; never under a bridge or against a wall.
      const crowd = noise(x, z, 5, 71);
      if (crowd < 0.5 || hash(x, z, 1) > (thin ? 0.07 : 0.14)) continue;
      const [px, pz] = [x + hash(x, z, 2), z + hash(x, z, 3)];
      if ([-1, 0, 1].some((dz) => [-1, 0, 1].some((dx) => {
        const [tx, tz] = [Math.floor(px + dx * CLEAR), Math.floor(pz + dz * CLEAR)];
        return !open(map, tx, tz) || !!map.arch?.[tz * map.width + tx];
      }))) continue;
      const tall = hash(x, z, 4);
      out.push([px, pz, 0.9 + 2.9 * tall * tall, 0.2 + 0.16 * hash(x, z, 5) + 0.2 * tall, hash(x, z, 6) * 6.28]);
    }
  return out;
}

/** Slender broken rocks, one mesh: their colour painted down them, the light on their heads and the lake's at their feet. */
function needleMesh(places: [number, number, number, number, number][], floor: number, sink: (m: MeshStandardMaterial) => void): Mesh {
  const [pos, col, uv, index]: number[][] = [[], [], [], []];
  const [sides, rows] = [7, 6];
  for (const [x, z, h, r, turn] of places) {
    const first = pos.length / 3;
    const [lx, lz] = [Math.cos(turn) * 0.16 * h, Math.sin(turn) * 0.16 * h];
    for (let j = 0; j <= rows; j++) {
      const t = j / rows;
      for (let i = 0; i <= sides; i++) {
        const k = i % sides;
        const a = turn + (k / sides) * Math.PI * 2;
        // Wide at the foot, stepped as the cliffs' beds are, to a broken point.
        const w = r * (0.2 + 0.95 * (1 - t) ** 1.1 + 0.3 * Math.max(0, 0.2 - t) / 0.2) * (0.78 + 0.44 * hash(first + k, j, 7)) * (j % 2 ? 0.9 : 1.08);
        pos.push(x + lx * t * t + Math.cos(a) * w, floor - 0.15 + (h + 0.15) * (t - (j === rows ? 0.12 * hash(first + k, 1, 8) : 0)), z + lz * t * t + Math.sin(a) * w);
        const s = 0.2 + 0.34 * t;
        col.push(s * (0.72 + 0.28 * t), s * (0.95 - 0.1 * t), s * 1.05);
        uv.push((i / sides) * r * 1.6 + x * 0.37, (h * t) / 2.5 + z * 0.19);
        if (i < sides && j < rows) {
          const p = first + j * (sides + 1) + i;
          index.push(p, p + sides + 1, p + 1, p + 1, p + sides + 1, p + sides + 2);
        }
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  const mat = new MeshStandardMaterial({ map: picture('falaise-etrange', true, 1, 'webp'), vertexColors: true, flatShading: true, roughness: 0.95 });
  sink(mat);
  const m = new Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}

let lake: { name: string; map: Texture } | null = null;

/** The lake: its picture, mirrored from one to the next so no seam shows; hazy along the walls' feet, its glowing silt slowly breathing. */
function sheet(map: GameMap, [x0, z0, x1, z1]: number[], floor: number, name: string, haze: Color): Mesh | null {
  const [pos, shore, index]: number[][] = [[], [], []]; // shore: how far the walls are, how much of a bridge's shade
  const kept = new Map<number, number>();
  const far = (x: number, z: number) => {
    let d = 4;
    for (let j = z - 4; j < z + 4; j++) for (let i = x - 4; i < x + 4; i++) if (!open(map, i, j)) d = Math.min(d, Math.hypot(Math.max(0, i - x, x - i - 1), Math.max(0, j - z, z - j - 1)));
    return d;
  };
  const vertex = (x: number, z: number) => {
    const key = (z + OUT) * 4096 + x + OUT;
    let v = kept.get(key);
    if (v === undefined) {
      kept.set(key, (v = pos.length / 3));
      pos.push(x, floor, z);
      shore.push(far(x, z), bridgeShade(map, x, z));
    }
    return v;
  };
  // One tile under the walls too: they lean and wander past the tiles' edges.
  const near = (x: number, z: number) => [-1, 0, 1].some((j) => [-1, 0, 1].some((i) => open(map, x + i, z + j)));
  for (let z = z0 ? z0 : -OUT; z < (z1 === map.height ? z1 + OUT : z1); z++)
    for (let x = x0 ? x0 : -OUT; x < (x1 === map.width ? x1 + OUT : x1); x++) {
      if (!near(x, z)) continue;
      const [a, b, c, d] = [vertex(x, z), vertex(x, z + 1), vertex(x + 1, z + 1), vertex(x + 1, z)];
      index.push(a, b, c, a, c, d);
    }
  if (!index.length) return null;
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('shore', new Float32BufferAttribute(shore, 2));
  g.setIndex(index);
  if (lake?.name !== name) {
    lake = { name, map: picture(name, true, 1, 'webp') };
    lake.map.wrapS = lake.map.wrapT = MirroredRepeatWrapping;
  }
  // Its light painted in it: the sun's shadows, cast that far down, cut it in long teeth.
  const mat = new MeshBasicMaterial();
  const lite = isLite();
  const drawn = lake.map;
  mat.customProgramCacheKey = () => `chasm-floor${lite}`;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { floorMap: { value: drawn }, haze: { value: haze }, lavaTime, ends: { value: new Vector2(map.width, map.height) } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 shore;\nvarying vec4 vFloor;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFloor = vec4(position.xz, shore);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vFloor;\nuniform sampler2D floorMap;\nuniform vec3 haze;\nuniform float lavaTime;\nuniform vec2 ends;')
      .replace('#include <map_fragment>', `
        // Turned to the view, then a little more: the mirrored pictures' axes on no line of the screen.
        vec2 at = mat2(0.891, -0.454, 0.454, 0.891) * vFloor.xy;
        vec3 water = texture2D(floorMap, at / vec2(${SIZE[0].toFixed(2)}, ${SIZE[1].toFixed(2)})).rgb;
        float silt = smoothstep(0.02, 0.35, water.g - water.r * 1.6);
        // Its glow and its drowned slabs held back, or the eye went down there before the ground: lone glints left here and there.
        float glint = 0.5 + 0.5 * sin(at.x * 0.41 + 1.9 * sin(at.y * 0.23)) * sin(at.y * 0.37 + 1.3 * sin(at.x * 0.19 + 2.0));
        water = mix(water, haze * vec3(0.9, 1.25, 1.35) + 0.12 * water, mix(0.7, 0.4, smoothstep(0.6, 0.95, glint)));
        ${lite ? '' : 'water *= 1.0 + silt * 0.3 * sin(at.x * 0.7 + sin(at.y * 0.9) + lavaTime * 0.5);'}
        // Mist lying on it in broad soft banks, slowly drifting.
        float bank = 0.5 + 0.25 * sin(at.x * 0.33 + sin(at.y * 0.29) * 1.8 + lavaTime * 0.05) + 0.25 * sin(at.y * 0.47 + sin(at.x * 0.25) * 2.1 - lavaTime * 0.04);
        water = mix(water, haze * 2.2, 0.55 * smoothstep(0.45, 1.0, bank));
        float foot = 1.0 - smoothstep(0.0, 2.4, vFloor.z + 0.5 * sin(at.x * 2.1 + sin(at.y * 1.3) * 1.7));
        // A bridge's shade painted on it, whatever the quality: it tells how high the bridge stands.
        diffuseColor.rgb = mix(water, haze * 0.8, foot * 0.7) * 0.75 * (1.0 - 0.85 * vFloor.w);
        // Black where the ground over it, as seen, is past the map's near edges: so low, it came out from under them.
        vec2 past = vFloor.xy + ${seenOver(floor).toFixed(2)} - ends;
        diffuseColor.rgb *= 1.0 - smoothstep(-0.5, 2.5, max(past.x, past.y));`);
  };
  return new Mesh(g, mat);
}

/** Broken pale stones along the bridges' sides over the chasm, wider on the side facing the view: they tell a bridge from its banks. */
function bridgeEdges(map: GameMap, [x0, z0, x1, z1]: number[], lip: (x: number, z: number) => [number, number, number]): Mesh | null {
  if (!map.arch) return null;
  const [pos, uv, index]: number[][] = [[], [], []];
  for (let z = z0; z < z1; z++)
    for (let x = x0; x < x1; x++) {
      if (!map.arch[z * map.width + x] || map.chasm?.[z * map.width + x]) continue;
      for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        if (x + dx < 0 || z + dz < 0 || x + dx >= map.width || z + dz >= map.height || !map.chasm?.[(z + dz) * map.width + x + dx]) continue;
        const wide = dx + dz > 0 ? 0.95 : 0.55;
        const first = pos.length / 3;
        for (const k of [0, 1]) {
          const [cx, cz] = [x + (dx ? (dx + 1) / 2 : k), z + (dz ? (dz + 1) / 2 : k)];
          const [rim, inner] = [lip(cx, cz), lip(cx - dx, cz - dz)]; // the ground rises from its worn rim
          pos.push(rim[0] + dx * 0.05, rim[1] + 0.02, rim[2] + dz * 0.05, ...[0, 1, 2].map((i) => rim[i] + (inner[i] - rim[i]) * wide + (i === 1 ? 0.07 : 0)));
          uv.push(wide, 0, wide, 1);
        }
        index.push(...(dx > 0 || dz < 0 ? [0, 1, 2, 1, 3, 2] : [0, 2, 1, 1, 2, 3]).map((i) => first + i));
      }
    }
  if (!index.length) return null;
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  const mat = new MeshLambertMaterial({ map: picture('falaise-etrange', true, 1, 'webp'), color: 0xffffff, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
  mat.customProgramCacheKey = () => 'bridge-edge';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec4 vEdge;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEdge = vec4(position.xz, uv);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vEdge;\nvec2 eHash(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }')
      .replace('#include <map_fragment>', `
        // Uneven slabs, a dark joint round each, the smaller lost further in.
        vec2 p = vEdge.xy / 0.85 + 0.18 * sin(vEdge.yx * 4.3 + vEdge.xy * 2.1), cell = floor(p), own = vec2(0.0);
        float d1 = 9.0, d2 = 9.0;
        for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) {
          vec2 c = cell + vec2(i, j), h = eHash(c);
          float d = length(c + 0.15 + 0.7 * h - p);
          if (d < d1) { d2 = d1; d1 = d; own = h; } else d2 = min(d2, d);
        }
        float joint = smoothstep(0.03, 0.16, d2 - d1);
        // Each its own piece of the cliffs' slate, paler: worn.
        float grain = dot(texture2D(map, vEdge.xy / 3.1 + own * 7.0).rgb, vec3(0.3333));
        diffuseColor.rgb = vec3(0.13, 0.13, 0.175) * (0.45 + 2.6 * grain) * (0.7 + 0.5 * own.x) * (0.25 + 0.75 * joint);
        diffuseColor.a = 0.92 * (1.0 - smoothstep(0.0, 0.06, vEdge.w - 0.2 - 0.8 * own.y));`);
  };
  const m = new Mesh(g, mat);
  m.receiveShadow = true;
  return m;
}

/** The floor of the chasms over the tiles of `area`, `floor` high; `sink` fades a rock into the haze with depth, `lip`: where a rim's corner is drawn. */
export function chasmFloor(map: GameMap, area: number[], floor: number, name: string, haze: Color, sink: (m: MeshStandardMaterial) => void, lip: (x: number, z: number) => [number, number, number]): Group {
  const g = new Group();
  if (area[2] <= area[0]) return g; // the editor's band past the map's edges
  const places = needles(map, isLite()).filter(([x, z]) => x >= area[0] && x < area[2] && z >= area[1] && z < area[3] && Math.max(x - map.width, z - map.height) + seenOver(floor) < 1);
  for (const m of [sheet(map, area, floor, name, haze), places.length ? needleMesh(places, floor, sink) : null, bridgeEdges(map, area, lip)]) {
    if (!m) continue;
    m.userData.noPick = true;
    m.raycast = () => {};
    g.add(m);
  }
  return g;
}
