import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdditiveBlending, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, ShaderMaterial } from 'three';

/** render/da.ts with its key on or off: it is read once, as the module loads. */
async function load(on: boolean) {
  vi.resetModules();
  vi.stubGlobal('location', { search: on ? '?da=1' : '?da=0' });
  return import('./da');
}
const camp = (m: { defines?: Record<string, unknown> }) => [m.defines?.DA_CAMP, m.defines?.DA_DIM];
const body = () => {
  const own = new MeshStandardMaterial({ name: 'meshy' }), team = new MeshStandardMaterial(), plain = new MeshStandardMaterial({ name: 'surface' });
  const halo = new MeshBasicMaterial({ blending: AdditiveBlending }), glow = new ShaderMaterial({ blending: AdditiveBlending, fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }' });
  return { g: new Group().add(...[own, team, plain, halo, glow].map((m) => new Mesh(undefined, m))), own, team, plain, halo, glow };
};
afterEach(() => vi.unstubAllGlobals());

describe('the trial\'s camps (render/da.ts)', () => {
  it('marks a camp\'s own materials, not those shared with the others, its halos dimmed once', async () => {
    const { daCamp } = await load(true);
    const b = body();
    daCamp(b.g, 'z');
    daCamp(b.g, 'z'); // each copy of a model shares its materials
    expect([b.own, b.team, b.plain, b.halo].map(camp)).toEqual([[1, undefined], [undefined, undefined], [undefined, undefined], [undefined, '']]);
    expect(b.glow.fragmentShader.match(/\*= 0\.7/g)).toHaveLength(1);
    const d = body();
    daCamp(d.g, 'dieux');
    expect(camp(d.own)).toEqual([2, undefined]);
    for (const other of ['humains', 'isdaris', undefined]) {
      const c = body();
      daCamp(c.g, other);
      expect([c.own, c.halo].map(camp), other).toEqual([[undefined, undefined], [undefined, undefined]]);
    }
  });

  it('without the key, nothing is touched', async () => {
    const { daCamp } = await load(false);
    const b = body(), was = b.glow.fragmentShader;
    daCamp(b.g, 'z');
    expect([b.own, b.halo].map(camp)).toEqual([[undefined, undefined], [undefined, undefined]]);
    expect(b.glow.fragmentShader).toBe(was);
  });

  it('draws its own four planets, any other as it is, and none without the key', async () => {
    const drawn = async (on: boolean) => {
      const { daBiome } = await load(on);
      await import('../terrain'); // (first: biome.ts and terrain.ts import each other)
      const { BIOMES } = await import('./biome');
      return Object.keys(BIOMES).filter((id) => daBiome(BIOMES[id]) !== BIOMES[id]);
    };
    expect((await drawn(true)).sort()).toEqual(['desert', 'glace', 'sanctuaire', 'volcan']);
    expect(await drawn(false)).toEqual([]);
  });

  it('a copy of a marked material keeps its mark', async () => {
    const { daCamp, daShaders } = await load(true);
    daShaders();
    const b = body();
    daCamp(b.g, 'z');
    expect(camp(b.own.clone())).toEqual([1, undefined]);
    expect(camp(b.halo.clone())).toEqual([undefined, '']);
  });

  it('the glow\'s dark spotlight is not worked out by three, its picture still read (backlog 765)', async () => {
    const { ShaderChunk } = await import('three');
    const { daShaders } = await load(true);
    daShaders('volcan');
    expect(ShaderChunk.lights_fragment_begin).not.toContain('( NUM_SPOT_LIGHTS > 0 )');
    expect(ShaderChunk.lights_fragment_begin).toContain('( NUM_DIR_LIGHTS > 0 )');
    expect(ShaderChunk.lights_fragment_end).toContain('spotLightMap[0]');
  });
});
