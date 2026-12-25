import { BufferGeometry, Float32BufferAttribute, Mesh, MeshLambertMaterial } from 'three';
import type { GameMap } from '../map';
import { wallPicture } from '../terrain';

/** The natural bridges over a chasm that is land (terrain.ts landed): their shade under them, the stones along their sides. For the eye only. */

/** How dark it is under a bridge at (x, z), 0 to 1: the further in from its open sides, the darker. That dark is what tells it is open. */
export function bridgeShade(map: GameMap, x: number, z: number): number {
  if (!map.arch) return 0;
  let [roof, sky] = [9, 4];
  for (let j = Math.floor(z) - 4; j <= z + 4; j++)
    for (let i = Math.floor(x) - 4; i <= x + 4; i++) {
      if (i < 0 || j < 0 || i >= map.width || j >= map.height) continue;
      const k = j * map.width + i;
      const d = map.arch[k] || map.level[k] < 0 ? Math.hypot(Math.max(0, i - x, x - i - 1), Math.max(0, j - z, z - j - 1)) : 9;
      if (map.arch[k]) roof = Math.min(roof, d);
      else sky = Math.min(sky, d);
    }
  // Out from under it, its shadow a little way; under it, deeper and deeper.
  return roof > 0 ? 0.65 * Math.max(0, 1 - roof / 2.6) ** 1.3 : 0.65 + 0.35 * Math.min(1, sky / 2);
}

/** Broken pale stones along the bridges' sides over the low land, wider on the side facing the view: they tell a bridge from its banks. */
export function bridgeEdges(map: GameMap, [x0, z0, x1, z1]: number[], lip: (x: number, z: number) => [number, number, number]): Mesh | null {
  if (!map.arch) return null;
  const [pos, uv, index]: number[][] = [[], [], []];
  for (let z = z0; z < z1; z++)
    for (let x = x0; x < x1; x++) {
      if (!map.arch[z * map.width + x] ) continue;
      for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        if (x + dx < 0 || z + dz < 0 || x + dx >= map.width || z + dz >= map.height || (map.level[(z + dz) * map.width + x + dx] >= 0 && !map.chasm?.[(z + dz) * map.width + x + dx])) continue;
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
  const mat = new MeshLambertMaterial({ map: wallPicture('etrange'), color: 0xffffff, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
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
  m.userData.noPick = true;
  m.raycast = () => {};
  return m;
}
