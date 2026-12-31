import { type Mesh, type MeshStandardMaterial, ShaderLib, UniformsUtils } from 'three';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { buildMap, MAPS } from '../maps';
import { buildTerrain, createFog, fogMaterial, landed, setBiome } from '../terrain';
import { BIOMES } from './biome';
import { setLite } from './textures';

/** What the graphics chips give a drawing, at the least (WebGL2's MAX_TEXTURE_IMAGE_UNITS). */
const LIMIT = 16;
/** Three's own on every lit ground: the sky's light and its table of reflections, and the sun's shadows but at the basse level. */
const own = (lite: boolean) => (lite ? 2 : 3);

/** The pictures a ground's shader reads, once its planet has written it: a picture declared and never read counts for none. */
function pictures(m: MeshStandardMaterial): string[] {
  const { uniforms, vertexShader, fragmentShader } = ShaderLib.standard;
  const shader = { uniforms: UniformsUtils.clone(uniforms), vertexShader, fragmentShader };
  m.onBeforeCompile(shader as unknown as Parameters<typeof m.onBeforeCompile>[0], undefined as never);
  const code = `${shader.vertexShader}\n${shader.fragmentShader}`.replace(/\/\/.*/g, '');
  const declared = new Set([...code.matchAll(/uniform sampler2D ([\w, ]+);/g)].flatMap((d) => d[1].split(',').map((n) => n.trim())));
  const body = code.replace(/uniform sampler2D [\w, ]+;/g, '');
  return [...['map', 'normalMap'].filter((k) => m[k as 'map']), ...(m.emissiveMap && /#include <emissivemap_fragment>|texture2D\(emissiveMap/.test(code) ? ['emissiveMap'] : []), ...[...declared].filter((n) => new RegExp(`\\b${n}\\b`).test(body))];
}

beforeAll(() => {
  const ctx: object = new Proxy({}, { get: (_, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ctx) });
  const canvas = () => ({ width: 0, height: 0, getContext: () => ctx, addEventListener: () => {}, removeEventListener: () => {}, style: {} });
  vi.stubGlobal('document', { createElement: canvas, createElementNS: canvas });
});
afterAll(() => { setLite(false); vi.unstubAllGlobals(); });

it.each(Object.keys(MAPS))('%s: its ground reads no more pictures than a graphics chip holds, at every quality', (id) => {
  const def = MAPS[id];
  setBiome(BIOMES[def.biome]);
  const map = landed(buildMap(def, Math.max(...def.players)));
  for (const lite of [false, true]) {
    setLite(lite);
    // A corner of it is enough: what the ground wears is the planet's and the map's, the same for every piece.
    const ground = (buildTerrain(map, undefined, { area: [0, 0, 2, 2], outskirts: false }).children[0] as Mesh).material as MeshStandardMaterial;
    fogMaterial(ground, createFog(map), map);
    const read = pictures(ground);
    if (def.biome !== 'villenuit') expect(read).toContain('fogMap');
    expect(read.length + own(lite), `${id}${lite ? ', basse' : ''}: ${read.join(' ')}`).toBeLessThanOrEqual(LIMIT);
  }
});
