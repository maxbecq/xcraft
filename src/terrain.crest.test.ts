import { afterEach, expect, it, vi } from 'vitest';
import type { BufferAttribute, Group, Material, Mesh } from 'three';
import { buildTerrain, setBiome, withBorder } from './terrain';
import { BIOMES } from './render/biome';
import { type GameMap, LEVEL_HEIGHT } from './map';
import { buildMap, MAPS } from './maps';
import { tornGround } from './render/volcan-holes';

afterEach(() => { vi.unstubAllGlobals(); setBiome(BIOMES.desert); });

/** A page's canvases, that draw nothing. */
function stubPage(): void {
  const ctx: object = new Proxy({}, { get: (_, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ctx) });
  const canvas = () => ({ width: 0, height: 0, getContext: () => ctx, addEventListener: () => {}, removeEventListener: () => {}, style: {} });
  vi.stubGlobal('document', { createElement: canvas, createElementNS: canvas }); // the walls' picture is loaded
}

let drawn: { map: GameMap; terrain: Group } | undefined;
/** Le Col on the volcano, drawn once for the tests that read it. */
function volcano() {
  if (drawn) return drawn;
  stubPage();
  setBiome(BIOMES.volcan);
  const map = buildMap(MAPS['le-col-remastered'], 2, 'volcan');
  return (drawn = { map, terrain: buildTerrain(map) });
}

/** The volcano's ground and walls in points, by the wall's own (`fuse` at its top: 1). */
function built() {
  const { map, terrain } = volcano();
  const [ground, walls] = terrain.children as Mesh[];
  // A ramp's sides aside: they keep their own line, under the ground's points.
  const byRamp = (x: number, z: number) => [-0.6, 0, 0.6].some((dx) => [-0.6, 0, 0.6].some((dz) => map.ramp[Math.floor(z + dz) * map.width + Math.floor(x + dx)]));
  const parts = [ground, walls].map((m) => ({ p: m.geometry.getAttribute('position') as BufferAttribute, f: m.geometry.getAttribute('fuse') as BufferAttribute }));
  return { ground: parts[0], walls: parts[1], byRamp };
}

it('the upper cliffs\' broken crest still meets the ground along it', () => {
  const { ground, walls, byRamp } = built();
  const at = new Set<string>();
  const key = (x: number, y: number, z: number) => `${Math.round(x * 50)},${Math.round(y * 50)},${Math.round(z * 50)}`;
  for (let i = 0; i < ground.p.count; i++) if (ground.p.getY(i) > 1.6 * LEVEL_HEIGHT) for (const dx of [-0.02, 0, 0.02]) for (const dy of [-0.02, 0, 0.02]) for (const dz of [-0.02, 0, 0.02]) at.add(key(ground.p.getX(i) + dx, ground.p.getY(i) + dy, ground.p.getZ(i) + dz));
  let [tops, off] = [0, 0];
  for (let i = 0; i < walls.p.count; i++) {
    if (walls.f.getX(i) !== 1 || walls.p.getY(i) < 1.6 * LEVEL_HEIGHT || byRamp(walls.p.getX(i), walls.p.getZ(i))) continue;
    tops++;
    if (!at.has(key(walls.p.getX(i), walls.p.getY(i), walls.p.getZ(i)))) off++;
  }
  expect(tops).toBeGreaterThan(500);
  expect(off).toBe(0);
});

it('the pieces the editor draws a map in share one picture of the broken crest', () => {
  const { map } = volcano();
  stubPage();
  setBiome(BIOMES.volcan);
  const pictures = new Set<unknown>();
  for (const area of [[0, 0, 16, 16], [16, 0, 32, 16]] as [number, number, number, number][])
    buildTerrain(map, undefined, { area, outskirts: false }).traverse((o) => {
      const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '', fragmentShader: '' };
      ((o as Mesh).material as Material | undefined)?.onBeforeCompile(shader as never, null as never);
      if (shader.uniforms.notchMap) pictures.add(shader.uniforms.notchMap.value);
    });
  expect(pictures.size).toBe(1); // (one each: a second of work a piece, Le Col opened in 47 s)
});

it('the river of lava is torn only where it falls sheer into its chasm, at the north fall and its twin', () => {
  let lava: Mesh | undefined;
  volcano().terrain.traverse((o) => { if ((o as Mesh).geometry?.getAttribute('spill')) lava = o as Mesh; });
  const p = lava!.geometry.getAttribute('position') as BufferAttribute, s = lava!.geometry.getAttribute('spill') as BufferAttribute;
  let [torn, high] = [0, 0];
  for (let i = 0; i < p.count; i++) {
    if (s.getX(i) >= 9) continue;
    torn++;
    high = Math.max(high, p.getY(i));
    const [x, z] = [p.getX(i), p.getZ(i)];
    expect(Math.min(Math.hypot(x - 30, z + 4), Math.hypot(x - 66, z - 100)), `${x},${z}`).toBeLessThan(6);
  }
  expect(torn).toBeGreaterThan(20);
  expect(high).toBeLessThan(LEVEL_HEIGHT + 0.5); // (no higher than its upper bed's lava)
});

it('another map played on the volcano wears the broken crest round its border\'s chasms alone', () => {
  setBiome(BIOMES.volcan);
  for (const [id, some] of [['ile-des-jumeaux', true], ['les-ponts', true], ['l-anneau-remastered', false]] as const) {
    const map = buildMap(MAPS[id], 2, 'volcan'), big = withBorder(map), w = map.border!.width;
    const crest = (big as { crest?: Uint8Array }).crest;
    expect(!!crest, id).toBe(some);
    crest?.forEach((v, i) => { if (v) expect(Math.min(i % big.width, Math.floor(i / big.width)) < w || Math.max(i % big.width, Math.floor(i / big.width)) >= map.width + w, `${id} ${i}`).toBe(true); });
  }
});

it("the volcano's ground is torn open round its resources on a map drawn with its border too, where the map alone has it", () => {
  const { map, terrain } = volcano();
  const torn = tornGround(map);
  expect(map.border).toBeTruthy();
  const [x, z] = map.fields!.find(([fx, fz, s]) => s > 1 && torn.holed(fx + s / 2, fz + s / 2))!;
  // The ground's points right over that well's middle: none, it is gone there; round it, in the map's own tiles, the plates and the rock under.
  const p = (terrain.children[0] as Mesh).geometry.getAttribute('position');
  let over = 0;
  for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i) - x - 1.5, p.getZ(i) - z - 1.5) < 0.9) over++;
  expect(over).toBe(0);
  const under = (terrain.children as Mesh[]).slice(2).some((m) => { const q = m.geometry?.getAttribute('position'); if (!q) return false; for (let i = 0; i < q.count; i++) if (Math.hypot(q.getX(i) - x - 1.5, q.getZ(i) - z - 1.5) < 0.5) return true; return false; });
  expect(under).toBe(true);
});
